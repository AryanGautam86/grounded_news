from datetime import UTC, datetime, timedelta

from ingest.fetch_all import SourceResult
from ingest.normalize import canonical_url, clean_text, content_hash
from ingest.run import normalise_and_dedupe
from ingest.sources import gnews, hn
from ingest.sources.base import RawItem


def test_canonical_url_strips_tracking_and_unifies_hosts():
    assert canonical_url("http://www.TheVerge.com/ai/123/?utm_source=x&id=7#top") == \
        "https://theverge.com/ai/123?id=7"
    assert canonical_url("https://twitter.com/OpenAI/status/1?s=20") == "https://x.com/OpenAI/status/1"


def test_clean_text_removes_tags_and_entities():
    assert clean_text("<p>GPT&nbsp;5 &amp; more</p>\n\n<b>now</b>") == "GPT 5 & more now"


def test_content_hash_ignores_case_and_punctuation():
    assert content_hash("OpenAI ships GPT!", "Body") == content_hash("openai ships gpt", "body")


GNEWS_XML = b"""<?xml version="1.0"?><rss><channel>
<item><title>Nvidia beats estimates - Reuters</title><link>https://news.google.com/rss/articles/abc</link>
<pubDate>Wed, 09 Dec 2026 10:00:00 GMT</pubDate><description>junk</description>
<source url="https://www.reuters.com">Reuters</source></item>
</channel></rss>"""


def test_gnews_strips_publisher_suffix_and_keeps_publisher():
    [item] = gnews.parse(GNEWS_XML, "Nvidia AI chips")
    assert item.title == "Nvidia beats estimates"
    assert item.author == "Reuters"
    assert item.source_kind == "gnews"


def test_hn_uses_discussion_link_when_story_has_no_url():
    payload = {"hits": [{"objectID": "42", "title": "Ask HN: LLM evals?", "url": None,
                         "author": "pg", "created_at_i": 1_765_000_000, "points": 120}]}
    [item] = hn.parse(payload, "LLM")
    assert item.url == "https://news.ycombinator.com/item?id=42"
    assert item.extra["points"] == 120


def _item(url: str, title: str, hours_old: float = 1) -> RawItem:
    return RawItem("rss", "k", "n", url, url, title, "body", None,
                   datetime.now(UTC) - timedelta(hours=hours_old))


def test_dedupe_drops_same_url_same_text_and_old_items():
    results = [SourceResult("rss", "k", "n", [
        _item("https://a.com/x?utm_source=1", "Story A"),
        _item("https://a.com/x", "Story A, different URL form"),   # same canonical URL
        _item("https://b.com/y", "Story A"),                       # same text
        _item("https://c.com/z", "Story C"),
        _item("https://d.com/old", "Old story", hours_old=72),    # too old
    ])]
    titles = [a.raw.title for a in normalise_and_dedupe(results)]
    assert titles == ["Story A", "Story C"]
