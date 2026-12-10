"""Admin dashboard data, password protected (FR-A1..A12).

Login with the password, or with the reviewer share key, returns a signed token
(valid 7 days) that the dashboard sends as `Authorization: Bearer <token>`.
A header token avoids third-party-cookie problems between the site and the API.
Every metric is returned with its time range and sample size (FR-A12).
"""

import hmac

from fastapi import APIRouter, Depends, Header, HTTPException
from itsdangerous import BadSignature, SignatureExpired, TimestampSigner
from pydantic import BaseModel

from app.config import get_settings
from app.db import connect

router = APIRouter(tags=["admin"])

RANGES = {"24h": ("24 hours", "hour"), "7d": ("7 days", "day"), "30d": ("30 days", "day")}
TOKEN_MAX_AGE = 7 * 24 * 3600


def _signer() -> TimestampSigner:
    return TimestampSigner(get_settings().session_secret, salt="admin")


class Login(BaseModel):
    password: str | None = None
    key: str | None = None


@router.post("/login")
def login(body: Login) -> dict:
    s = get_settings()
    ok = (body.password and hmac.compare_digest(body.password, s.admin_password)) or \
         (body.key and s.admin_share_key and hmac.compare_digest(body.key, s.admin_share_key))
    if not ok:
        raise HTTPException(401, "wrong password or key")
    return {"token": _signer().sign("admin").decode(), "expires_in": TOKEN_MAX_AGE}


def require_admin(authorization: str = Header("")) -> None:
    token = authorization.removeprefix("Bearer ").strip()
    try:
        _signer().unsign(token, max_age=TOKEN_MAX_AGE)
    except (BadSignature, SignatureExpired) as exc:
        raise HTTPException(401, "login required") from exc


def _range(range_: str) -> tuple[str, str]:
    if range_ not in RANGES:
        raise HTTPException(422, f"range must be one of {list(RANGES)}")
    return RANGES[range_]


@router.get("/overview", dependencies=[Depends(require_admin)])
def overview(range: str = "24h") -> dict:
    interval, bucket = _range(range)
    p = {"iv": interval, "bucket": bucket}
    with connect() as conn:
        q = lambda sql: conn.execute(sql, p).fetchall()        # noqa: E731
        one = lambda sql: conn.execute(sql, p).fetchone()      # noqa: E731

        users = one("""
            with s as (select * from sessions where started_at > now() - %(iv)s::interval)
            select count(distinct visitor_id) as visitors, count(*) as sessions,
                   count(distinct visitor_id) filter (where visitor_id not in
                     (select visitor_id from sessions where started_at <= now() - %(iv)s::interval)) as new_visitors,
                   coalesce(sum(page_views), 0) as page_views
            from s""")
        users["returning_visitors"] = users["visitors"] - users["new_visitors"]

        engagement = one("""
            select count(*) as sessions,
                   coalesce(percentile_cont(0.5) within group (order by active_ms), 0)::bigint as median_active_ms,
                   coalesce(avg(active_ms), 0)::bigint as mean_active_ms,
                   coalesce(avg(page_views), 0)::numeric(6,2) as pages_per_session,
                   coalesce(avg(case when page_views <= 1 and active_ms < 10000 then 1.0 else 0 end), 0)::numeric(5,3)
                     as bounce_rate
            from sessions where started_at > now() - %(iv)s::interval""")

        live = one("select count(*) as active_now from sessions where last_seen_at > now() - interval '5 minutes'")

        series = q("""
            select date_trunc(%(bucket)s, started_at) as t, count(distinct visitor_id) as visitors,
                   count(*) as sessions, coalesce(sum(active_ms), 0) as active_ms
            from sessions where started_at > now() - %(iv)s::interval group by 1 order by 1""")

        top_stories = q("""
            select e.story_id, s.headline,
                   count(*) filter (where e.type = 'story_open') as opens,
                   count(*) filter (where e.type = 'story_impression') as impressions,
                   count(*) filter (where e.type = 'source_click') as source_clicks,
                   count(*) filter (where e.type = 'citation_click') as citation_clicks
            from events e join stories s on s.id = e.story_id
            where e.created_at > now() - %(iv)s::interval and e.story_id is not null
            group by 1, 2 order by opens desc, source_clicks desc limit 15""")
        for r in top_stories:
            r["ctr"] = round(r["opens"] / r["impressions"], 3) if r["impressions"] else None

        clicks = one("""
            select count(*) filter (where type = 'story_open') as story_opens,
                   count(*) filter (where type = 'source_click') as source_clicks,
                   count(*) filter (where type = 'citation_click') as citation_clicks,
                   count(*) filter (where type = 'story_impression') as impressions
            from events where created_at > now() - %(iv)s::interval""")

        top_outlets = q("""
            select meta->>'outlet' as outlet, count(*) as clicks from events
            where type = 'source_click' and created_at > now() - %(iv)s::interval
            group by 1 order by 2 desc limit 10""")

        scroll = q("""
            select (meta->>'depth')::int as depth, count(distinct session_id) as sessions from events
            where type = 'scroll_depth' and created_at > now() - %(iv)s::interval
            group by 1 order by 1""")
        searches = q("""
            select lower(meta->>'q') as query, count(*) as n from events
            where type = 'search' and created_at > now() - %(iv)s::interval and meta->>'q' <> ''
            group by 1 order by 2 desc limit 10""")
        filters = q("""
            select meta->>'topic' as topic, count(*) as n from events
            where type = 'filter' and created_at > now() - %(iv)s::interval
            group by 1 order by 2 desc""")
        pages = q("""
            select path, count(*) as views from events
            where type = 'page_view' and created_at > now() - %(iv)s::interval
            group by 1 order by 2 desc limit 10""")

        def breakdown(col: str) -> list[dict]:
            return q(f"""select coalesce(nullif({col}, ''), 'unknown') as name, count(*) as sessions
                         from sessions where started_at > now() - %(iv)s::interval
                         group by 1 order by 2 desc limit 10""")

        referrers = q("""
            select coalesce(nullif(split_part(split_part(referrer, '://', 2), '/', 1), ''), 'direct') as name,
                   count(*) as sessions
            from sessions where started_at > now() - %(iv)s::interval group by 1 order by 2 desc limit 10""")
        devices, browsers, countries = breakdown("device"), breakdown("browser"), breakdown("country")

    return {
        "range": range, "users": users, "engagement": engagement, "live": live, "series": series,
        "clicks": clicks, "top_stories": top_stories, "top_outlets": top_outlets, "scroll_depth": scroll,
        "searches": searches, "filters": filters, "pages": pages, "referrers": referrers,
        "devices": devices, "browsers": browsers, "countries": countries,
    }


@router.get("/pipeline", dependencies=[Depends(require_admin)])
def pipeline(range: str = "24h") -> dict:
    interval, bucket = _range(range)
    p = {"iv": interval, "bucket": bucket}
    with connect() as conn:
        q = lambda sql: conn.execute(sql, p).fetchall()        # noqa: E731
        one = lambda sql: conn.execute(sql, p).fetchone()      # noqa: E731

        totals = one("""
            select count(*) as runs,
                   count(*) filter (where status = 'ok') as ok,
                   count(*) filter (where status = 'partial') as partial,
                   count(*) filter (where status = 'failed') as failed,
                   coalesce(sum(fetched), 0) as fetched, coalesce(sum(new_articles), 0) as new_articles,
                   coalesce(sum(new_stories), 0) as new_stories, coalesce(sum(updated_stories), 0) as updated_stories,
                   coalesce(sum(llm_calls), 0) as llm_calls, coalesce(sum(llm_tokens), 0) as llm_tokens,
                   coalesce(sum(llm_ms), 0) as llm_ms,
                   coalesce(sum(check_pass), 0) as check_pass, coalesce(sum(check_repaired), 0) as check_repaired,
                   coalesce(sum(check_fallback), 0) as check_fallback,
                   coalesce(avg(extract(epoch from finished_at - started_at)), 0)::int as avg_duration_s
            from ingest_runs where started_at > now() - %(iv)s::interval""")

        # Freshness: gaps between consecutive successful runs (the 15-minute promise).
        gaps = one("""
            select coalesce(max(gap), 0)::int as max_gap_s,
                   coalesce(percentile_cont(0.5) within group (order by gap), 0)::int as median_gap_s,
                   count(*) filter (where gap > 900) as gaps_over_15m
            from (select extract(epoch from started_at - lag(started_at) over (order by started_at)) as gap
                  from ingest_runs where status in ('ok', 'partial')
                    and started_at > now() - %(iv)s::interval) g where gap is not null""")

        last = one("""select id, trigger, status, started_at, finished_at,
                             extract(epoch from now() - finished_at)::int as age_s
                      from ingest_runs where finished_at is not null order by finished_at desc limit 1""")

        runs = q("""select id, trigger, status, started_at,
                           extract(epoch from finished_at - started_at)::int as duration_s,
                           fetched, new_articles, new_stories, updated_stories, llm_calls, llm_tokens,
                           check_pass, check_repaired, check_fallback, jsonb_array_length(errors) as errors
                    from ingest_runs order by started_at desc limit 25""")

        series = q("""select date_trunc(%(bucket)s, started_at) as t, count(*) as runs,
                             sum(new_articles) as new_articles, sum(new_stories) as new_stories
                      from ingest_runs where started_at > now() - %(iv)s::interval group by 1 order by 1""")

        sources = q("""select kind, name, handle_or_url, last_success_at, last_error, last_error_at,
                              last_item_count,
                              extract(epoch from now() - last_success_at)::int as since_success_s
                       from sources order by kind, name""")

        dedupe = one("""select count(*) as articles, count(distinct story_id) as stories
                        from articles where fetched_at > now() - %(iv)s::interval""")
        dedupe["articles_per_story"] = round(dedupe["articles"] / dedupe["stories"], 2) if dedupe["stories"] else None

        status_mix = q("""select status, count(*) as n from stories
                          where last_published_at > now() - interval '48 hours' group by 1""")

    checked = totals["check_pass"] + totals["check_repaired"] + totals["check_fallback"]
    totals["checker"] = {
        "summaries": checked,
        "first_pass_rate": round(totals["check_pass"] / checked, 3) if checked else None,
        "repaired_rate": round(totals["check_repaired"] / checked, 3) if checked else None,
        "fallback_rate": round(totals["check_fallback"] / checked, 3) if checked else None,
    }
    totals["avg_llm_ms_per_call"] = int(totals["llm_ms"] / totals["llm_calls"]) if totals["llm_calls"] else None
    return {"range": range, "totals": totals, "freshness": gaps, "last_run": last, "runs": runs,
            "series": series, "sources": sources, "dedupe": dedupe, "story_status": status_mix}


@router.get("/events/recent", dependencies=[Depends(require_admin)])
def recent_events() -> dict:
    with connect() as conn:
        rows = conn.execute(
            """select e.created_at, e.type, e.path, e.target_url, e.meta, s.headline,
                      left(e.visitor_id::text, 8) as visitor, ses.country, ses.device
               from events e
               left join stories s on s.id = e.story_id
               left join sessions ses on ses.id = e.session_id
               where e.type <> 'heartbeat'
               order by e.created_at desc limit 50""").fetchall()
    return {"events": rows}
