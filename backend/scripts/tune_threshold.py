"""Tune cluster.SIM_THRESHOLD on live data: python -m scripts.tune_threshold

Fetches current articles (no X, to save its rate limit), embeds them, clusters
at several thresholds and prints the multi-source clusters for each, so wrong
merges and missed merges can be judged by eye. Writes no data.
"""

import sys
from datetime import UTC, datetime

from ingest import cluster
from ingest.embed import article_text, embed
from ingest.fetch_all import SourceResult
from ingest.fetch_all import fetch_all as _fetch_all
from ingest.run import normalise_and_dedupe
from ingest.sources import catalog


def main() -> None:
    thresholds = [float(t) for t in sys.argv[1:]] or [0.84, 0.86, 0.88]
    catalog.X_PER_RUN = 0
    results: list[SourceResult] = _fetch_all()
    articles = normalise_and_dedupe(results)
    print(f"{len(articles)} articles")
    vecs = embed([article_text(a.raw.title, a.raw.body) for a in articles])

    for t in thresholds:
        cluster.SIM_THRESHOLD = t
        stories: list[cluster.StoryState] = []
        incoming = [cluster.Incoming(i, vecs[i], a.raw.published_at, a.raw.title)
                    for i, a in enumerate(articles)]
        assigned = cluster.assign(stories, incoming)
        groups: dict[int, list[int]] = {}
        for key, story in assigned.items():
            groups.setdefault(id(story), []).append(key)
        multi = sorted((g for g in groups.values() if len(g) > 1), key=len, reverse=True)
        print(f"\n=== threshold {t}: {len(stories)} stories, {len(multi)} with 2+ articles, "
              f"merge rate {len(articles) / max(len(stories), 1):.2f} articles/story ===")
        for g in multi[:10]:
            print(f"  [{len(g)}]")
            for k in g[:4]:
                a = articles[k].raw
                print(f"      {a.source_kind:5} {a.title[:95]}")


if __name__ == "__main__":
    sys.stdout.reconfigure(encoding="utf-8")
    print(datetime.now(UTC).isoformat())
    main()
