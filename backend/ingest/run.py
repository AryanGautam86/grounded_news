"""Entry point for one ingest run: python -m ingest.run [--trigger ...] [--dry-run]

fetch all sources -> normalise -> exact dedupe -> (embed -> cluster -> summarise
-> check -> store, added in step 3) -> record ingest_runs (docs/FRD.md section 5.1).

--dry-run fetches and normalises only, prints a per-source report, touches no database.
"""

import argparse
import time
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta

from ingest.fetch_all import SourceResult, fetch_all
from ingest.normalize import canonical_url, clean_text, content_hash
from ingest.sources.base import RawItem

MAX_AGE = timedelta(hours=48)  # older items can't join a live story anyway (FR-D2)


@dataclass
class Article:
    raw: RawItem
    canonical_url: str
    content_hash: str


def normalise_and_dedupe(results: list[SourceResult]) -> list[Article]:
    """Clean every item and drop exact duplicates by canonical URL and content hash."""
    cutoff = datetime.now(UTC) - MAX_AGE
    seen_urls: set[str] = set()
    seen_hashes: set[str] = set()
    out: list[Article] = []
    for result in results:
        for item in result.items:
            if item.published_at < cutoff:
                continue
            item.title = clean_text(item.title)
            item.body = clean_text(item.body)
            url = canonical_url(item.url)
            digest = content_hash(item.title, item.body)
            if url in seen_urls or digest in seen_hashes:
                continue
            seen_urls.add(url)
            seen_hashes.add(digest)
            out.append(Article(item, url, digest))
    return out


def report(results: list[SourceResult], articles: list[Article], seconds: float) -> None:
    for r in sorted(results, key=lambda r: (r.kind, r.key)):
        status = f"ERROR {r.error}" if r.error else f"{len(r.items):3d} items"
        print(f"  [{r.kind:5}] {r.name[:34]:34} {status}")
    fetched = sum(len(r.items) for r in results)
    failed = sum(1 for r in results if r.error)
    print(f"\n{len(results)} sources ({failed} failed), {fetched} items fetched, "
          f"{len(articles)} unique in the last 48 h, {seconds:.1f}s")


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--trigger", default="manual")
    parser.add_argument("--dry-run", action="store_true")
    args = parser.parse_args()

    started = time.monotonic()
    results = fetch_all()
    articles = normalise_and_dedupe(results)
    report(results, articles, time.monotonic() - started)

    if args.dry_run:
        return
    # TODO(step 3): embed -> cluster -> summarise -> check -> store
    raise SystemExit("storage not wired yet; use --dry-run")


if __name__ == "__main__":
    main()
