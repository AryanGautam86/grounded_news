"""One ingest run: python -m ingest.run [--trigger ...] [--dry-run] [--max-summaries N]

fetch all sources -> normalise -> exact dedupe -> skip already stored -> embed ->
cluster into live stories -> store -> rescore -> summarise changed stories ->
check -> repair / fallback -> record the run in ingest_runs (docs/FRD.md 5.1).

--dry-run fetches and normalises only, prints a per-source report, writes nothing.
"""

import argparse
import os
import sys
import time
import traceback
from collections import deque
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta

import dotenv_loader  # noqa: F401  (loads backend/.env locally; CI uses real env vars)
from ingest.fetch_all import SourceResult, fetch_all
from ingest.normalize import canonical_url, clean_text, content_hash
from ingest.sources.base import RawItem

MAX_AGE = timedelta(hours=48)   # older items can't join a live story anyway (FR-D2)
TOKENS_PER_MINUTE = 6500        # Groq free tier allows 8000/min; keep headroom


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


class TokenPacer:
    """Sleep before a call if the last minute already used the token budget."""

    def __init__(self, per_minute: int):
        self.per_minute = per_minute
        self.log: deque[tuple[float, int]] = deque()

    def wait(self) -> None:
        while True:
            now = time.monotonic()
            while self.log and now - self.log[0][0] > 60:
                self.log.popleft()
            if sum(t for _, t in self.log) < self.per_minute:
                return
            time.sleep(max(1.0, 60 - (now - self.log[0][0])))

    def used(self, tokens: int) -> None:
        self.log.append((time.monotonic(), tokens))


def report(results: list[SourceResult], articles: list[Article], seconds: float) -> None:
    for r in sorted(results, key=lambda r: (r.kind, r.key)):
        status = f"ERROR {r.error}" if r.error else f"{len(r.items):3d} items"
        print(f"  [{r.kind:5}] {r.name[:34]:34} {status}")
    fetched = sum(len(r.items) for r in results)
    failed = sum(1 for r in results if r.error)
    print(f"\n{len(results)} sources ({failed} failed), {fetched} items fetched, "
          f"{len(articles)} unique in the last 48 h, {seconds:.1f}s")


def run(trigger: str, max_summaries: int) -> None:
    from ingest import cluster, store
    from ingest.embed import article_text, embed
    from ingest.summarize import GroqClient, summarize

    conn = store.connect(os.environ["DATABASE_URL"])
    run_id = store.start_run(conn, trigger)
    stats = {k: 0 for k in ("fetched", "new_articles", "new_stories", "updated_stories", "llm_calls",
                            "llm_tokens", "llm_ms", "check_pass", "check_repaired", "check_fallback")}
    errors: list[dict] = []
    per_source: dict[str, dict] = {}
    try:
        t0 = time.monotonic()
        results = fetch_all()
        for r in results:
            per_source[f"{r.kind}:{r.key}"] = {"items": len(r.items), "error": r.error}
            if r.error:
                errors.append({"source": f"{r.kind}:{r.key}", "error": r.error})
        stats["fetched"] = sum(len(r.items) for r in results)
        source_ids = store.sync_sources(conn, results)

        articles = store.filter_new(conn, normalise_and_dedupe(results))
        print(f"fetched {stats['fetched']} items, {len(articles)} new ({time.monotonic() - t0:.1f}s)")

        if articles:
            vecs = embed([article_text(a.raw.title, a.raw.body) for a in articles])
            live = store.load_live_stories(conn)
            incoming = [cluster.Incoming(i, vecs[i], a.raw.published_at, a.raw.title)
                        for i, a in enumerate(articles)]
            assigned = cluster.assign(live, incoming)
            new_stories, inserted, changed = store.save_articles(conn, articles, vecs, assigned, source_ids)
            stats.update(new_articles=inserted, new_stories=new_stories,
                         updated_stories=len(changed) - new_stories)
            print(f"stored {inserted} articles: {new_stories} new stories, "
                  f"{len(changed) - new_stories} existing stories grew ({time.monotonic() - t0:.1f}s)")
        store.refresh_scores(conn)

        todo = store.stories_to_summarize(conn, max_summaries)
        if todo:
            client, pacer = GroqClient(), TokenPacer(TOKENS_PER_MINUTE)
            for sid in todo:
                article_ids, docs = store.story_sources(conn, sid)
                if not docs:
                    continue
                pacer.wait()
                res = summarize(docs, client)
                pacer.used(max(res.tokens, 800))
                stats["llm_calls"] += res.calls
                stats["llm_tokens"] += res.tokens
                stats["llm_ms"] += res.ms
                if res.rate_limited:
                    errors.append({"source": "groq", "error": "rate limited; remaining stories wait for next run"})
                    break
                store.save_summary(conn, sid, article_ids, res)
                key = {"verified": "check_pass", "repaired": "check_repaired"}.get(res.status, "check_fallback")
                stats[key] += 1
            print(f"summaries: {stats['check_pass']} verified, {stats['check_repaired']} repaired, "
                  f"{stats['check_fallback']} fallback, {stats['llm_tokens']} tokens")

        status = "partial" if errors else "ok"
        store.finish_run(conn, run_id, status, stats, errors, per_source)
        print(f"run {run_id} {status} in {time.monotonic() - t0:.1f}s")
    except Exception as exc:
        errors.append({"source": "pipeline", "error": f"{type(exc).__name__}: {exc}"[:500]})
        store.finish_run(conn, run_id, "failed", stats, errors, per_source)
        traceback.print_exc()
        raise SystemExit(1) from exc
    finally:
        conn.close()


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--trigger", default="manual")
    parser.add_argument("--dry-run", action="store_true")
    parser.add_argument("--max-summaries", type=int, default=15)
    args = parser.parse_args()
    sys.stdout.reconfigure(encoding="utf-8")

    if args.dry_run:
        started = time.monotonic()
        results = fetch_all()
        report(results, normalise_and_dedupe(results), time.monotonic() - started)
        return
    run(args.trigger, args.max_summaries)


if __name__ == "__main__":
    main()
