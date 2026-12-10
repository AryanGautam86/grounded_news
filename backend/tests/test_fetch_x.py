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


def test_stops_asking_x_after_first_429():
    calls = []

    def handler(request: httpx.Request) -> httpx.Response:
        calls.append(request.url.path)
        return httpx.Response(429)

    client = httpx.Client(transport=httpx.MockTransport(handler))
    accounts = [("a", "A"), ("b", "B"), ("c", "C")]
    results = fetch_all.fetch_x(client, accounts, pause=0)

    assert len(calls) == 1                      # only the first account was requested
    assert results[0].error == "HTTP 429"
    assert all("skipped" in r.error for r in results[1:])
