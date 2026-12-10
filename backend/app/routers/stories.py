"""Reader endpoints: story list, story detail, pipeline status (FR-R1..R6)."""

from fastapi import APIRouter, HTTPException, Query, Response

from app.db import connect

router = APIRouter(tags=["stories"])

TOPICS = ["Models", "Research", "Policy", "Business", "Hardware", "Products", "Safety", "Other"]
CACHE = "public, s-maxage=60, stale-while-revalidate=300"   # CDN keeps it 60 s; news moves every 10 min


@router.get("/stories")
def list_stories(
    response: Response,
    topic: str | None = None,
    q: str | None = Query(None, max_length=100),
    limit: int = Query(30, ge=1, le=100),
    offset: int = Query(0, ge=0),
) -> dict:
    where = ["s.last_published_at > now() - interval '48 hours'"]
    params: dict = {"limit": limit, "offset": offset}
    if topic in TOPICS:
        where.append("s.topic = %(topic)s")
        params["topic"] = topic
    if q:
        where.append("(s.headline ilike %(q)s or s.bullets::text ilike %(q)s)")
        params["q"] = f"%{q.strip()}%"

    with connect() as conn:
        rows = conn.execute(
            f"""select s.id, s.headline, s.bullets, s.topic, s.status, s.source_count, s.has_x,
                       s.first_seen_at, s.last_published_at, s.summarized_at, s.score,
                       o.outlets, lead.url as lead_url, lead.outlet as lead_outlet
                from stories s
                cross join lateral (
                  select array_agg(outlet order by published_at) as outlets from (
                    select distinct on (outlet) outlet, published_at from articles
                    where story_id = s.id order by outlet, published_at) x
                ) o
                cross join lateral (
                  select url, outlet from articles where story_id = s.id order by published_at limit 1
                ) lead
                where {' and '.join(where)}
                order by s.score desc
                limit %(limit)s offset %(offset)s""",
            params,
        ).fetchall()
    response.headers["Cache-Control"] = CACHE
    return {"stories": rows, "topics": TOPICS}


@router.get("/stories/{story_id}")
def get_story(story_id: str, response: Response) -> dict:
    with connect() as conn:
        try:
            story = conn.execute(
                """select id, headline, bullets, topic, status, source_count, has_x, first_seen_at,
                          last_published_at, summarized_at, check_report, cited_article_ids
                   from stories where id = %s""", (story_id,)).fetchone()
        except Exception:  # invalid uuid
            story = None
        if not story:
            raise HTTPException(404, "story not found")
        articles = conn.execute(
            """select a.id, a.outlet, a.title, a.url, a.author, a.published_at, src.kind,
                      left(a.body, 400) as excerpt
               from articles a join sources src on src.id = a.source_id
               where a.story_id = %s order by a.published_at""", (story_id,)).fetchall()

    by_id = {a["id"]: a for a in articles}
    # citation [n] -> the article shown to the model as source n
    citations = {str(i): by_id.get(aid) for i, aid in enumerate(story.pop("cited_article_ids") or [], start=1)}
    response.headers["Cache-Control"] = CACHE
    return {"story": story, "citations": citations, "articles": articles}


@router.get("/status")
def status(response: Response) -> dict:
    with connect() as conn:
        last = conn.execute(
            """select id, status, started_at, finished_at, new_articles, new_stories, updated_stories
               from ingest_runs where status in ('ok', 'partial') order by finished_at desc limit 1""").fetchone()
        counts = conn.execute(
            """select (select count(*) from stories where last_published_at > now() - interval '48 hours') as live_stories,
                      (select count(*) from articles where fetched_at > now() - interval '24 hours') as articles_24h,
                      (select count(*) from ingest_runs where started_at > now() - interval '1 hour') as runs_last_hour,
                      (select count(*) from sources where last_success_at > now() - interval '1 hour') as sources_ok,
                      (select count(*) from sources) as sources_total""").fetchone()
    response.headers["Cache-Control"] = "public, s-maxage=30"
    return {"last_run": last, **counts}
