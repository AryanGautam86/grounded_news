"""Fetch every source in parallel. One failing source never stops the run (FR-I6)."""

import time
from collections.abc import Callable
from concurrent.futures import ThreadPoolExecutor
from dataclasses import dataclass

import httpx

from ingest.sources import catalog, gnews, hn, rss, x_syndication
from ingest.sources.base import RawItem


@dataclass
class SourceResult:
    kind: str
    key: str
    name: str
    items: list[RawItem]
    error: str | None = None


def x_accounts_for_this_run(now: float | None = None) -> list[tuple[str, str]]:
    """Rotate through the X accounts, X_PER_RUN at a time.

    X's embed feed allows ~30 requests per window per IP, so asking for all accounts
    at once gets every request throttled. Each 10-minute slot takes the next batch.
    """
    accounts = catalog.X_ACCOUNTS
    per_run = min(catalog.X_PER_RUN, len(accounts))
    slot = int((now or time.time()) // 600)
    start = (slot * per_run) % len(accounts)
    return [accounts[(start + i) % len(accounts)] for i in range(per_run)]


def fetch_x(client: httpx.Client, accounts: list[tuple[str, str]],
            pause: float = 1.0) -> list[SourceResult]:
    """Fetch X accounts one at a time; stop asking X after the first 429."""
    results: list[SourceResult] = []
    throttled = False
    for i, (handle, name) in enumerate(accounts):
        if throttled:
            results.append(SourceResult("x", handle, name, [], "skipped: X rate limit hit earlier in this run"))
            continue
        if i:
            time.sleep(pause)
        try:
            results.append(SourceResult("x", handle, name, x_syndication.fetch(client, handle, name)))
        except httpx.HTTPStatusError as exc:
            throttled = exc.response.status_code == 429
            results.append(SourceResult("x", handle, name, [], f"HTTP {exc.response.status_code}"))
        except Exception as exc:  # noqa: BLE001
            results.append(SourceResult("x", handle, name, [], f"{type(exc).__name__}: {exc}"[:300]))
    return results


def _jobs(client: httpx.Client) -> list[tuple[str, str, str, Callable[[], list[RawItem]]]]:
    jobs = []
    for url, name in catalog.RSS_FEEDS:
        jobs.append(("rss", url, name, lambda u=url, n=name: rss.fetch(client, u, n)))
    for q in catalog.GOOGLE_NEWS_QUERIES:
        jobs.append(("gnews", q, f"Google News: {q}", lambda q=q: gnews.fetch(client, q)))
    for q in catalog.HN_QUERIES:
        jobs.append(("hn", q, "Hacker News", lambda q=q: hn.fetch(client, q, catalog.HN_MIN_POINTS)))
    return jobs


def fetch_all(max_workers: int = 12) -> list[SourceResult]:
    with httpx.Client() as client:
        jobs = _jobs(client)

        def run(job) -> SourceResult:
            kind, key, name, fn = job
            try:
                return SourceResult(kind, key, name, fn())
            except Exception as exc:  # noqa: BLE001 - record any failure, keep going
                return SourceResult(kind, key, name, [], f"{type(exc).__name__}: {exc}"[:300])

        with ThreadPoolExecutor(max_workers=max_workers) as pool:
            # X runs sequentially in its own thread, alongside the parallel feeds.
            x_future = pool.submit(fetch_x, client, x_accounts_for_this_run())
            others = list(pool.map(run, jobs))
            return x_future.result() + others
