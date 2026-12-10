import httpx

from ingest import fetch_all
from ingest.sources import catalog


def test_rotation_covers_every_account_and_batches_differ():
    n = len(catalog.X_ACCOUNTS)
    seen = set()
    for slot in range(n):  # enough 10-minute slots to wrap around
        batch = fetch_all.x_accounts_for_this_run(now=slot * 600)
        assert len(batch) == catalog.X_PER_RUN
        seen.update(h for h, _ in batch)
    assert seen == {h for h, _ in catalog.X_ACCOUNTS}
    assert fetch_all.x_accounts_for_this_run(0) != fetch_all.x_accounts_for_this_run(600)


def test_fx_first_then_embed_fallback_and_embed_not_retried_after_429():
    calls = []

    def handler(request: httpx.Request) -> httpx.Response:
        calls.append(request.url.host)
        return httpx.Response(429)

    client = httpx.Client(transport=httpx.MockTransport(handler))
    results = fetch_all.fetch_x(client, [("a", "A"), ("b", "B"), ("c", "C")], pause=0)

    # a: fx x2 (one retry) then embed (429) | b: fx x2 | c: fx x2
    fx = "api.fxtwitter.com"
    assert calls == [fx, fx, "syndication.twitter.com", fx, fx, fx, fx]
    assert results[0].error == "fxtwitter HTTP 429; embed feed HTTP 429"
    assert all("embed feed skipped" in r.error for r in results[1:])


def test_fx_success_skips_embed_feed():
    calls = []

    def handler(request: httpx.Request) -> httpx.Response:
        calls.append(request.url.host)
        return httpx.Response(200, json={"code": 200, "results": [
            {"type": "status", "id": "9", "text": "Hello world", "created_timestamp": 1796850100,
             "url": "https://x.com/OpenAI/status/9", "author": {"screen_name": "OpenAI"}},
            {"type": "status", "id": "8", "text": "a repost", "created_timestamp": 1796850000,
             "reposted_by": {"screen_name": "OpenAI"}, "author": {"screen_name": "someone"}}]})

    client = httpx.Client(transport=httpx.MockTransport(handler))
    [result] = fetch_all.fetch_x(client, [("OpenAI", "OpenAI")], pause=0)
    assert calls == ["api.fxtwitter.com"]
    assert [i.external_id for i in result.items] == ["9"]          # repost skipped
    assert result.items[0].author == "@OpenAI" and result.items[0].published_at.year == 2026
