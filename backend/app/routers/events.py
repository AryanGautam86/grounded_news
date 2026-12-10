"""Analytics collection: POST /api/events (FR-T1..T5).

The browser sends batches with navigator.sendBeacon, which posts text/plain (no
CORS preflight), so the body is parsed by hand. No names, emails or IPs are
stored: an anonymous visitor UUID, a session UUID, and a country from Vercel's
geo header.
"""

import json
import time
import uuid
from collections import defaultdict, deque
from typing import Literal

from fastapi import APIRouter, HTTPException, Request
from psycopg.types.json import Jsonb
from pydantic import BaseModel, Field, ValidationError

from app.db import connect

router = APIRouter(tags=["events"])

EventType = Literal["page_view", "story_impression", "story_open", "source_click",
                    "citation_click", "search", "filter", "scroll_depth", "heartbeat"]


class Event(BaseModel):
    type: EventType
    path: str | None = Field(None, max_length=300)
    story_id: uuid.UUID | None = None
    target_url: str | None = Field(None, max_length=1000)
    meta: dict = Field(default_factory=dict)


class Context(BaseModel):
    referrer: str | None = Field(None, max_length=500)
    landing_path: str | None = Field(None, max_length=300)
    device: str | None = Field(None, max_length=20)
    browser: str | None = Field(None, max_length=40)


class Batch(BaseModel):
    visitor_id: uuid.UUID
    session_id: uuid.UUID
    context: Context = Field(default_factory=Context)
    events: list[Event] = Field(max_length=50)


# Per-instance rate limit: 120 batches per minute per visitor. Serverless
# instances don't share memory, so this is a speed bump, not a guarantee.
_recent: dict[str, deque] = defaultdict(deque)


def _allow(key: str, limit: int = 120) -> bool:
    now = time.monotonic()
    q = _recent[key]
    while q and now - q[0] > 60:
        q.popleft()
    if len(q) >= limit:
        return False
    q.append(now)
    return True


@router.post("/events", status_code=202)
async def collect_events(request: Request) -> dict:
    raw = await request.body()
    if len(raw) > 64_000:
        raise HTTPException(413, "batch too large")
    try:
        batch = Batch.model_validate(json.loads(raw or b"{}"))
    except (ValidationError, json.JSONDecodeError) as exc:
        raise HTTPException(422, "invalid batch") from exc
    if not _allow(str(batch.visitor_id)):
        raise HTTPException(429, "slow down")

    # The site's /api/events handler forwards the visitor's country; a direct call
    # falls back to Vercel's own geo header.
    country = (request.headers.get("x-client-country") or request.headers.get("x-vercel-ip-country") or None)
    country = country[:8] if country else None
    vid, sid = str(batch.visitor_id), str(batch.session_id)
    # Heartbeats carry the active (visible-tab) milliseconds since the last one.
    active_ms = sum(min(int(e.meta.get("ms", 0) or 0), 60_000) for e in batch.events if e.type == "heartbeat")
    page_views = sum(1 for e in batch.events if e.type == "page_view")
    ctx = batch.context

    with connect() as conn:
        conn.execute(
            """insert into sessions (id, visitor_id, landing_path, referrer, device, browser, country,
                                     active_ms, page_views)
               values (%s, %s, %s, %s, %s, %s, %s, %s, %s)
               on conflict (id) do update set last_seen_at = now(),
                 active_ms = sessions.active_ms + excluded.active_ms,
                 page_views = sessions.page_views + excluded.page_views""",
            (sid, vid, ctx.landing_path, ctx.referrer, ctx.device, ctx.browser, country, active_ms, page_views))
        stored = [e for e in batch.events if e.type != "heartbeat" or e.meta.get("ms")]
        if stored:
            with conn.cursor() as cur:
                cur.executemany(
                    """insert into events (session_id, visitor_id, type, path, story_id, target_url, meta)
                       values (%s, %s, %s, %s, %s, %s, %s)""",
                    [(sid, vid, e.type, e.path, str(e.story_id) if e.story_id else None,
                      e.target_url, Jsonb(e.meta)) for e in stored])
    return {"accepted": len(stored)}
