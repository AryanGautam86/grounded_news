import json

from ingest.sources import x_syndication


def _page(entries):
    data = {"props": {"pageProps": {"timeline": {"entries": entries}}}}
    return f'<script id="__NEXT_DATA__" type="application/json">{json.dumps(data)}</script>'


def test_parse_skips_retweets_and_builds_x_urls():
    tweet = {"id_str": "1", "full_text": "New model out today\nDetails below",
             "created_at": "Wed Dec 09 21:01:40 +0000 2026", "user": {"screen_name": "OpenAI"}}
    rt = {**tweet, "id_str": "2", "full_text": "RT @someone: hi"}
    items = x_syndication.parse(_page([{"content": {"tweet": tweet}}, {"content": {"tweet": rt}}]), "OpenAI", "OpenAI")
    assert len(items) == 1
    assert items[0].url == "https://x.com/OpenAI/status/1"
    assert items[0].title == "New model out today"
    assert items[0].published_at.year == 2026
