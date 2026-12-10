"""RSS/Atom feeds of tech outlets (FR-I3)."""

import calendar
from datetime import UTC, datetime

import feedparser
import httpx

from ingest.normalize import clean_text
from ingest.sources.base import RawItem

_HEADERS = {"User-Agent": "Mozilla/5.0 (compatible; GroundedNewsBot/0.1)"}


def _published(entry) -> datetime:
    parsed = entry.get("published_parsed") or entry.get("updated_parsed")
    if parsed:
        return datetime.fromtimestamp(calendar.timegm(parsed), tz=UTC)
    return datetime.now(UTC)


def parse(xml: str | bytes, feed_url: str, name: str, kind: str = "rss") -> list[RawItem]:
    feed = feedparser.parse(xml)
    items: list[RawItem] = []
    for e in feed.entries:
        link = e.get("link")
        title = clean_text(e.get("title"))
        if not link or not title:
            continue
        body = clean_text(e.get("summary") or (e.get("content") or [{}])[0].get("value"))
        items.append(
            RawItem(
                source_kind=kind,
                source_key=feed_url,
                source_name=name,
                external_id=e.get("id") or link,
                url=link,
                title=title,
                body=body[:2000],
                author=clean_text(e.get("author")) or None,
                published_at=_published(e),
            )
        )
    return items


def fetch(client: httpx.Client, feed_url: str, name: str) -> list[RawItem]:
    resp = client.get(feed_url, headers=_HEADERS, timeout=15, follow_redirects=True)
    resp.raise_for_status()
    return parse(resp.content, feed_url, name)
