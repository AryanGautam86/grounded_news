"""Postgres reads and writes for the ingest worker (FR-I6, I8, D2, D4, D5)."""

import uuid

import numpy as np
import psycopg
from pgvector.psycopg import register_vector
from psycopg.rows import dict_row
from psycopg.types.json import Jsonb

from ingest import cluster
from ingest.fetch_all import SourceResult
from ingest.outlets import outlet_of
from ingest.summarize import SourceDoc, SummaryResult


def connect(url: str) -> psycopg.Connection:
    conn = psycopg.connect(url, prepare_threshold=None, autocommit=True, row_factory=dict_row)
    register_vector(conn)
    return conn


# --- runs ------------------------------------------------------------------

def start_run(conn, trigger: str) -> int:
    return conn.execute("insert into ingest_runs (trigger) values (%s) returning id", (trigger,)).fetchone()["id"]


def finish_run(conn, run_id: int, status: str, stats: dict, errors: list, per_source: dict) -> None:
    cols = ["fetched", "new_articles", "new_stories", "updated_stories", "llm_calls", "llm_tokens",
            "llm_ms", "check_pass", "check_repaired", "check_fallback"]
    sets = ", ".join(f"{c} = %({c})s" for c in cols)
    conn.execute(
        f"update ingest_runs set finished_at = now(), status = %(status)s, errors = %(errors)s, "
        f"per_source = %(per_source)s, {sets} where id = %(id)s",
        {**{c: stats.get(c, 0) for c in cols}, "status": status, "errors": Jsonb(errors),
         "per_source": Jsonb(per_source), "id": run_id},
    )


# --- sources -----------------------------------------------------------------

def sync_sources(conn, results: list[SourceResult]) -> dict[tuple[str, str], int]:
    ids = {}
    for r in results:
        ok = r.error is None
        row = conn.execute(
            """insert into sources (kind, handle_or_url, name, last_success_at, last_error, last_error_at, last_item_count)
               values (%s, %s, %s, case when %s then now() end, %s, case when %s then null else now() end, %s)
               on conflict (kind, handle_or_url) do update set
                 name = excluded.name,
                 last_success_at = coalesce(excluded.last_success_at, sources.last_success_at),
                 last_error      = case when %s then sources.last_error else excluded.last_error end,
                 last_error_at   = case when %s then sources.last_error_at else now() end,
                 last_item_count = case when %s then excluded.last_item_count else sources.last_item_count end
               returning id""",
            (r.kind, r.key, r.name, ok, r.error, ok, len(r.items), ok, ok, ok),
        ).fetchone()
        ids[(r.kind, r.key)] = row["id"]
    return ids


# --- articles ----------------------------------------------------------------

def filter_new(conn, articles: list) -> list:
    """Drop articles already stored (same canonical URL or same content hash)."""
    if not articles:
        return []
    urls = [a.canonical_url for a in articles]
    hashes = [a.content_hash for a in articles]
    rows = conn.execute(
        "select canonical_url, content_hash from articles where canonical_url = any(%s) or content_hash = any(%s)",
        (urls, hashes),
    ).fetchall()
    seen_urls = {r["canonical_url"] for r in rows}
    seen_hashes = {r["content_hash"] for r in rows}
    return [a for a in articles if a.canonical_url not in seen_urls and a.content_hash not in seen_hashes]


# --- stories -----------------------------------------------------------------

def load_live_stories(conn) -> list[cluster.StoryState]:
    """Stories whose newest article is inside the clustering window."""
    # binary=True: vectors arrive as raw floats, not text to parse (23 s -> ~1 s)
    rows = conn.execute(
        """select s.id, s.centroid, s.seed, count(a.id) as n, max(a.published_at) as last_pub
           from stories s join articles a on a.story_id = s.id
           group by s.id
           having max(a.published_at) > now() - %s""",
        (cluster.WINDOW,), binary=True,
    ).fetchall()
    if not rows:
        return []
    ids = [r["id"] for r in rows]
    titles: dict = {}
    for r in conn.execute("select story_id, title from articles where story_id = any(%s)", (ids,)).fetchall():
        titles.setdefault(r["story_id"], []).append(cluster.title_words(r["title"]))

    stories = []
    for r in rows:
        centroid = np.asarray(r["centroid"], dtype=np.float32)
        seed = np.asarray(r["seed"] if r["seed"] is not None else centroid, dtype=np.float32)
        stories.append(cluster.StoryState(str(r["id"]), centroid, seed, r["n"], r["last_pub"],
                                          titles.get(r["id"], [])))
    return stories


def save_articles(conn, articles: list, vecs: np.ndarray, assigned: dict[int, cluster.StoryState],
                  source_ids: dict[tuple[str, str], int]) -> tuple[int, int, set[str]]:
    """Create new stories, insert articles, update centroids. Returns (new_stories, inserted, changed ids)."""
    first_title: dict[int, str] = {}
    for k in sorted(assigned, key=lambda k: articles[k].raw.published_at, reverse=True):
        first_title[id(assigned[k])] = articles[k].raw.title     # earliest article wins
    new_rows = []
    for story in {id(s): s for s in assigned.values()}.values():
        if story.id is None:
            story.id = str(uuid.uuid4())
            new_rows.append((story.id, first_title[id(story)][:300], story.centroid, story.seed))
    with conn.cursor() as cur:
        cur.executemany(
            "insert into stories (id, headline, centroid, seed, status) values (%s, %s, %s, %s, 'pending')",
            new_rows)
    new_stories = len(new_rows)

    # One batched round trip (psycopg pipelines executemany); row-by-row took 3 min
    # for 569 articles against the Tokyo database.
    rows = []
    for k, story in assigned.items():
        a = articles[k].raw
        rows.append((source_ids[(a.source_kind, a.source_key)], a.external_id, a.url, articles[k].canonical_url,
                     a.title[:500], a.body[:4000], a.author, a.published_at, articles[k].content_hash, vecs[k],
                     story.id, outlet_of(a.source_kind, a.source_name, a.author)))
    with conn.cursor() as cur:
        cur.executemany(
            """insert into articles (source_id, external_id, url, canonical_url, title, body, author,
                                     published_at, content_hash, embedding, story_id, outlet)
               values (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s)
               on conflict do nothing""", rows)
        inserted = max(cur.rowcount, 0)
        # filter_new already removed stored articles, so every assigned story changed
        changed = {s.id for s in assigned.values()}
        cur.executemany("update stories set centroid = %s, updated_at = now() where id = %s",
                        [(s.centroid, s.id) for s in {id(s): s for s in assigned.values()}.values()])
    return new_stories, inserted, changed


def refresh_scores(conn) -> None:
    """Recompute coverage, X flag, recency and rank for every live story, in one statement.

    The formula mirrors cluster.score() (tested there): coverage x 12 h half-life.
    """
    conn.execute(
        """update stories s set source_count = t.outlets, has_x = t.has_x, last_published_at = t.last_pub,
                  score = (ln(1 + t.outlets) / ln(2) + case when t.has_x then %(x_bonus)s else 0 end)
                          * power(0.5, greatest(extract(epoch from now() - t.last_pub), 0) / 3600 / %(half_life)s)
           from (select a.story_id, count(distinct a.outlet) as outlets,
                        bool_or(src.kind = 'x') as has_x, max(a.published_at) as last_pub
                 from articles a join sources src on src.id = a.source_id
                 where a.story_id is not null
                 group by a.story_id
                 having max(a.published_at) > now() - interval '72 hours') t
           where t.story_id = s.id""",
        {"x_bonus": cluster.X_BONUS, "half_life": cluster.HALF_LIFE_HOURS})


def stories_to_summarize(conn, limit: int) -> list[str]:
    """Live stories worth an LLM call: 2+ outlets or an X post, and grown since the last summary."""
    rows = conn.execute(
        """select id from stories
           where last_published_at > now() - interval '48 hours'
             and (source_count >= 2 or has_x)
             and source_count > summarized_count
           order by score desc limit %s""", (limit,)).fetchall()
    return [str(r["id"]) for r in rows]


def story_sources(conn, story_id: str, limit: int = 8) -> tuple[list[int], list[SourceDoc]]:
    """One article per outlet, with the most text, earliest outlets first."""
    rows = conn.execute(
        """select * from (
             select distinct on (outlet) id, outlet, title, body, published_at
             from articles where story_id = %s
             order by outlet, length(coalesce(body, '')) desc
           ) t order by published_at limit %s""", (story_id, limit)).fetchall()
    return [r["id"] for r in rows], [SourceDoc(r["outlet"], r["title"], r["body"] or "") for r in rows]


def save_summary(conn, story_id: str, article_ids: list[int], result: SummaryResult) -> None:
    s = result.summary
    conn.execute(
        """update stories set headline = %s, bullets = %s, topic = %s, status = %s, check_report = %s,
                  cited_article_ids = %s, summarized_at = now(), summarized_count = source_count
           where id = %s""",
        (s.get("headline", "")[:300], Jsonb(s.get("bullets", [])), s.get("topic"), result.status,
         Jsonb({"attempts": result.reports, "calls": result.calls, "tokens": result.tokens, "ms": result.ms}),
         article_ids, story_id),
    )
