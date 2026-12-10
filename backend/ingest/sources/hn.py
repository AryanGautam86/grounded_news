"""Hacker News AI stories via the Algolia search API (FR-I5)."""

import time
from datetime import UTC, datetime

import httpx

from ingest.normalize import clean_text
from ingest.sources.base import RawItem

URL = "https://hn.algolia.com/api/v1/search_by_date"


def parse(payload: dict, query: str) -> list[RawItem]:
    items: list[RawItem] = []
    for hit in payload.get("hits", []):
        title = clean_text(hit.get("title"))
        if not title:
            continue
        oid = hit["objectID"]
        discussion = f"https://news.ycombinator.com/item?id={oid}"
        items.append(
            RawItem(
                source_kind="hn",
                source_key=query,
                source_name="Hacker News",
                external_id=oid,
                url=hit.get("url") or discussion,
                title=title,
                body=clean_text(hit.get("story_text")) or title,
                author=hit.get("author"),
                published_at=datetime.fromtimestamp(hit["created_at_i"], tz=UTC),
                extra={"points": hit.get("points"), "comments": hit.get("num_comments"),
                       "discussion_url": discussion},
            )
        )
    return items


def fetch(client: httpx.Client, query: str, min_points: int, hours: int = 36) -> list[RawItem]:
    since = int(time.time()) - hours * 3600
    params = {"tags": "story", "query": query, "hitsPerPage": 50,
              "numericFilters": f"points>={min_points},created_at_i>{since}"}
    resp = client.get(URL, params=params, timeout=15)
    resp.raise_for_status()
    return parse(resp.json(), query)
