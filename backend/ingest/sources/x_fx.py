"""X posts via FxTwitter's public API (FxEmbed, open source): primary X source.

GET https://api.fxtwitter.com/2/profile/{handle}/statuses returns the account's
recent posts as JSON. Why not X's own embed feed (x_syndication.py)? It allows
~30 requests per 15 min per IP, and GitHub Actions' shared IPs arrive with that
budget already spent: the first production run got HTTP 429 on its first request.
The embed feed stays as the fallback.
"""

from datetime import UTC, datetime

import httpx

from ingest.sources.base import RawItem

URL = "https://api.fxtwitter.com/2/profile/{handle}/statuses"
_HEADERS = {"User-Agent": "GroundedNews/0.1 (news aggregator; github.com/AryanGautam86/grounded_news)"}


def parse(payload: dict, handle: str, name: str) -> list[RawItem]:
    if payload.get("code") != 200:
        raise ValueError(f"fxtwitter: {payload.get('message', 'bad response')}")
    items: list[RawItem] = []
    for post in payload.get("results") or []:
        if post.get("type") != "status" or post.get("reposted_by"):
            continue  # skip plain reposts: they are someone else's post
        text = (post.get("raw_text") or {}).get("text") if isinstance(post.get("raw_text"), dict) else None
        text = text or post.get("text") or ""
        if not text.strip():
            continue
        author = (post.get("author") or {}).get("screen_name") or handle
        items.append(
            RawItem(
                source_kind="x",
                source_key=handle,
                source_name=name,
                external_id=str(post["id"]),
                url=post.get("url") or f"https://x.com/{author}/status/{post['id']}",
                title=text.split("\n")[0][:200],
                body=text,
                author=f"@{author}",
                published_at=datetime.fromtimestamp(post["created_timestamp"], tz=UTC),
                extra={"likes": post.get("likes"), "reposts": post.get("reposts"),
                       "views": post.get("views"), "via": "fxtwitter"},
            )
        )
    return items


def fetch(client: httpx.Client, handle: str, name: str) -> list[RawItem]:
    resp = client.get(URL.format(handle=handle), headers=_HEADERS, timeout=15)
    resp.raise_for_status()
    return parse(resp.json(), handle, name)
