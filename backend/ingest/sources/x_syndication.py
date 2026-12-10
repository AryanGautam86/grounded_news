"""X (Twitter) posts via the public embed feed used by X's own timeline widget.

GET https://syndication.twitter.com/srv/timeline-profile/screen-name/{handle}
returns an HTML page whose __NEXT_DATA__ JSON holds the account's recent posts.
No API key. Fragile by nature: failures are recorded per source (FR-I6).
"""

import json
import re
from datetime import datetime

import httpx

from ingest.sources.base import RawItem

URL = "https://syndication.twitter.com/srv/timeline-profile/screen-name/{handle}"
_NEXT_DATA = re.compile(r'<script id="__NEXT_DATA__" type="application/json">(.*?)</script>', re.S)
_HEADERS = {"User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36"}


def parse(html: str, handle: str, name: str) -> list[RawItem]:
    match = _NEXT_DATA.search(html)
    if not match:
        raise ValueError("no __NEXT_DATA__ in X embed page (format changed or blocked)")
    data = json.loads(match.group(1))
    entries = data["props"]["pageProps"]["timeline"]["entries"]

    items: list[RawItem] = []
    for entry in entries:
        tweet = entry.get("content", {}).get("tweet")
        if not tweet:
            continue
        text = tweet.get("full_text") or tweet.get("text") or ""
        if text.startswith("RT @"):
            continue  # plain retweets add nothing new
        tid = tweet["id_str"]
        user = tweet.get("user", {}).get("screen_name", handle)
        items.append(
            RawItem(
                source_kind="x",
                source_key=handle,
                source_name=name,
                external_id=tid,
                url=f"https://x.com/{user}/status/{tid}",
                title=text.split("\n")[0][:200],
                body=text,
                author=f"@{user}",
                published_at=datetime.strptime(tweet["created_at"], "%a %b %d %H:%M:%S %z %Y"),
                extra={"likes": tweet.get("favorite_count"), "reposts": tweet.get("retweet_count")},
            )
        )
    return items


def fetch(client: httpx.Client, handle: str, name: str) -> list[RawItem]:
    resp = client.get(URL.format(handle=handle), headers=_HEADERS, timeout=15)
    resp.raise_for_status()
    return parse(resp.text, handle, name)
