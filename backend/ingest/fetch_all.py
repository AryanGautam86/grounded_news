"""Fetch every source in parallel. One failing source never stops the run (FR-I6)."""

import time
from collections.abc import Callable
from concurrent.futures import ThreadPoolExecutor
from dataclasses import dataclass

import httpx

from ingest.sources import catalog, gnews, hn, rss, x_fx, x_syndication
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
    slot = int((time.time() if now is None else now) // 600)   # not "now or ...": 0 is a valid time
    start = (slot * per_run) % len(accounts)
    return [accounts[(start + i) % len(accounts)] for i in range(per_run)]


def _err(exc: Exception) -> str:
    if isinstance(exc, httpx.HTTPStatusError):
        return f"HTTP {exc.response.status_code}"
    return f"{type(exc).__name__}: {exc}"[:200]


def fetch_x(client: httpx.Client, accounts: list[tuple[str, str]],
            pause: float = 0.5) -> list[SourceResult]:
    """Fetch X accounts one at a time: FxTwitter first, X's embed feed as fallback.

    After the embed feed returns 429 once, it is not asked again this run.
    """
    results: list[SourceResult] = []
    embed_throttled = False
    for i, (handle, name) in enumerate(accounts):
        if i:
            time.sleep(pause)
        fx_error = ""
        for attempt in range(2):  # FxTwitter sometimes answers 404/500 for a moment, then recovers
            try:
                results.append(SourceResult("x", handle, name, x_fx.fetch(client, handle, name)))
                break
            except Exception as exc:  # noqa: BLE001
                fx_error = _err(exc)
                if attempt == 0 and pause:
                    time.sleep(1.5)
        else:
            fx_error = fx_error or "failed"
        if results and results[-1].key == handle and results[-1].error is None:
            continue
        if embed_throttled:
            results.append(SourceResult("x", handle, name, [],
                                        f"fxtwitter {fx_error}; embed feed skipped (429 earlier this run)"))
            continue
        try:
            results.append(SourceResult("x", handle, name, x_syndication.fetch(client, handle, name)))
        except Exception as exc:  # noqa: BLE001
            embed_throttled = isinstance(exc, httpx.HTTPStatusError) and exc.response.status_code == 429
            results.append(SourceResult("x", handle, name, [], f"fxtwitter {fx_error}; embed feed {_err(exc)}"))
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
