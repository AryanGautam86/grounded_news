-- Grounded News: initial schema (see docs/FRD.md section 8)
-- Run once in Supabase: SQL Editor -> paste -> Run.

create extension if not exists vector;
create extension if not exists pgcrypto;

-- Sources -------------------------------------------------------------------
create table if not exists sources (
  id               serial primary key,
  kind             text not null check (kind in ('x', 'rss', 'gnews', 'hn')),
  handle_or_url    text not null,
  name             text not null,
  enabled          boolean not null default true,
  last_success_at  timestamptz,
  last_error       text,
  last_error_at    timestamptz,
  last_item_count  int not null default 0,
  unique (kind, handle_or_url)
);

-- Stories (clusters of articles) -------------------------------------------
create table if not exists stories (
  id             uuid primary key default gen_random_uuid(),
  headline       text not null,
  bullets        jsonb not null default '[]',   -- [{text, citations:[int]}]
  topic          text,
  status         text not null default 'pending'
                 check (status in ('pending', 'verified', 'repaired', 'unverified')),
  check_report   jsonb,
  source_count   int not null default 0,
  centroid       vector(384),
  first_seen_at  timestamptz not null default now(),
  updated_at     timestamptz not null default now(),
  summarized_at  timestamptz,
  score          double precision not null default 0
);
create index if not exists stories_score_idx   on stories (score desc);
create index if not exists stories_updated_idx on stories (updated_at desc);

-- Articles (one item from one source) --------------------------------------
create table if not exists articles (
  id             bigserial primary key,
  source_id      int not null references sources(id),
  external_id    text,
  url            text not null,
  canonical_url  text not null unique,
  title          text not null,
  body           text,
  author         text,
  published_at   timestamptz not null,
  fetched_at     timestamptz not null default now(),
  content_hash   text not null unique,
  embedding      vector(384),
  story_id       uuid references stories(id) on delete set null
);
create index if not exists articles_story_idx     on articles (story_id);
create index if not exists articles_published_idx on articles (published_at desc);

-- Ingest runs (pipeline health) ---------------------------------------------
create table if not exists ingest_runs (
  id               bigserial primary key,
  trigger          text not null default 'schedule',
  started_at       timestamptz not null default now(),
  finished_at      timestamptz,
  status           text not null default 'running'
                   check (status in ('running', 'ok', 'partial', 'failed')),
  fetched          int not null default 0,
  new_articles     int not null default 0,
  new_stories      int not null default 0,
  updated_stories  int not null default 0,
  llm_calls        int not null default 0,
  llm_tokens       int not null default 0,
  llm_ms           int not null default 0,
  check_pass       int not null default 0,
  check_repaired   int not null default 0,
  check_fallback   int not null default 0,
  per_source       jsonb not null default '{}',
  errors           jsonb not null default '[]'
);
create index if not exists ingest_runs_started_idx on ingest_runs (started_at desc);

-- Analytics -------------------------------------------------------------------
create table if not exists sessions (
  id            uuid primary key,
  visitor_id    uuid not null,
  started_at    timestamptz not null default now(),
  last_seen_at  timestamptz not null default now(),
  active_ms     bigint not null default 0,
  page_views    int not null default 0,
  landing_path  text,
  referrer      text,
  device        text,
  browser       text,
  country       text
);
create index if not exists sessions_started_idx on sessions (started_at desc);
create index if not exists sessions_visitor_idx on sessions (visitor_id);

create table if not exists events (
  id          bigserial primary key,
  session_id  uuid not null,
  visitor_id  uuid not null,
  type        text not null check (type in (
                'page_view', 'story_impression', 'story_open', 'source_click',
                'citation_click', 'search', 'filter', 'scroll_depth', 'heartbeat')),
  path        text,
  story_id    uuid,
  target_url  text,
  meta        jsonb not null default '{}',
  created_at  timestamptz not null default now()
);
create index if not exists events_created_idx on events (created_at desc);
create index if not exists events_type_idx    on events (type, created_at desc);
create index if not exists events_story_idx   on events (story_id);

-- The browser never talks to Postgres directly; the API uses the service
-- connection. Enable RLS with no policies so the public anon key can read nothing.
alter table sources     enable row level security;
alter table stories     enable row level security;
alter table articles    enable row level security;
alter table ingest_runs enable row level security;
alter table sessions    enable row level security;
alter table events      enable row level security;
