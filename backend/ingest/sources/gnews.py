"""Google News RSS search results (FR-I4).

Each item names its real publisher in <source>, and its title ends with
" - Publisher". The link is a news.google.com redirect; resolving it needs an
extra request per item, so we keep it and show the publisher name instead.
"""

from urllib.parse import quote_plus

import feedparser
import httpx

from ingest.sources.base import RawItem
from ingest.sources.rss import parse as parse_rss

URL = "https://news.google.com/rss/search?q={q}+when:1d&hl=en-US&gl=US&ceid=US:en"


def feed_url(query: str) -> str:
    return URL.format(q=quote_plus(query))


def parse(xml: str | bytes, query: str) -> list[RawItem]:
    feed = feedparser.parse(xml)
    publishers = {e.get("link"): (e.get("source") or {}).get("title") for e in feed.entries}
    items = parse_rss(xml, query, f"Google News: {query}", kind="gnews")
    for item in items:
        publisher = publishers.get(item.url)
        if publisher:
            item.author = publisher
            suffix = f" - {publisher}"
            if item.title.endswith(suffix):
                item.title = item.title[: -len(suffix)]
        item.body = item.title  # Google's description just repeats title + publisher
        item.extra["publisher"] = publisher
    return items


def fetch(client: httpx.Client, query: str) -> list[RawItem]:
    resp = client.get(feed_url(query), timeout=15, follow_redirects=True,
                      headers={"User-Agent": "Mozilla/5.0"})
    resp.raise_for_status()
    return parse(resp.content, query)
