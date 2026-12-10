"""Summarise the top N live clusters with Groq and print checker results.
python -m scripts.try_summaries [N]      (no database writes)
"""

import json
import sys

from dotenv_loader import load_env  # noqa: F401  (loads backend/.env)
from ingest import cluster
from ingest.embed import article_text, embed
from ingest.fetch_all import fetch_all
from ingest.outlets import outlet_of
from ingest.run import normalise_and_dedupe
from ingest.sources import catalog
from ingest.summarize import GroqClient, SourceDoc, summarize


def main(n: int) -> None:
    catalog.X_PER_RUN = 0
    articles = normalise_and_dedupe(fetch_all())
    vecs = embed([article_text(a.raw.title, a.raw.body) for a in articles])
    stories: list[cluster.StoryState] = []
    assigned = cluster.assign(stories, [cluster.Incoming(i, vecs[i], a.raw.published_at, a.raw.title)
                                        for i, a in enumerate(articles)])
    groups: dict[int, list[int]] = {}
    for key, story in assigned.items():
        groups.setdefault(id(story), []).append(key)
    top = sorted(groups.values(), key=len, reverse=True)[:n]

    client = GroqClient()
    for g in top:
        docs, seen = [], set()
        for k in g:
            raw = articles[k].raw
            out = outlet_of(raw.source_kind, raw.source_name, raw.author)
            if out in seen:
                continue
            seen.add(out)
            docs.append(SourceDoc(out, raw.title, raw.body))
        r = summarize(docs, client)
        print(f"\n### {len(g)} articles, {len(docs)} outlets -> {r.status} "
              f"({r.calls} calls, {r.tokens} tokens, {r.ms} ms)")
        print(json.dumps(r.summary, indent=1, ensure_ascii=False))
        for rep in r.reports:
            if not rep.get("ok"):
                print("  CHECK:", rep.get("failures") or rep.get("error"))


if __name__ == "__main__":
    sys.stdout.reconfigure(encoding="utf-8")
    main(int(sys.argv[1]) if len(sys.argv) > 1 else 3)
