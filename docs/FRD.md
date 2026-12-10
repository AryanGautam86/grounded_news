# Functional Requirements Document: Grounded News

**Project:** 24-hour take-home challenge (Bayosthiti AI × IIT Madras)
**Author:** Aryan Gautam
**Deadline:** Dec 11, 2026, 12:30 PM IST (24 h after the assessment email)
**Status:** v1.0, approved to build

---

## 1. Purpose

Build a live news website that pulls AI and tech news from X and other sources every 15 minutes or less. It merges duplicate coverage into one story, writes a summary that links back to every original source, and records how people use the site on an admin dashboard.

**Product idea: summaries you can check.** Every sentence in a summary cites the source articles it came from. A mechanical checker (no LLM judge) confirms that each citation exists and that the names and numbers in the sentence appear in the cited source. A summary that fails is corrected once, and if it fails again it is replaced by the plain headline. The site never shows a claim that its sources don't support.

## 2. Scope

| In scope | Out of scope |
|---|---|
| Topic: AI and technology news (English) | General or world news, other languages |
| Sources: X (public embed feed), RSS, Google News, Hacker News | Paid X API, paywalled article text |
| Anonymous readers (no account) | Reader accounts, comments, personalisation |
| One admin, password protected | Multiple admin roles |
| Desktop and mobile web | Native apps |

## 3. Users

| User | Goal |
|---|---|
| **Reader** | See what's happening in AI right now in a couple of minutes, trust the summary, open the original source |
| **Operator (admin)** | See whether the site is used and working: users, clicks, time on site, ingestion health, summary quality |
| **Reviewer (Bayosthiti AI)** | Open the site with no setup, check that the news is fresh, check the dashboard, read the code |

## 4. Core requirements, mapped to the brief

| Brief requirement | Covered by |
|---|---|
| 1. Live website, no account | FR-R1 to FR-R8, NFR-1 |
| 2. Ingest from X and other sources every 15 min or less | FR-I1 to FR-I8 |
| 3. Deduplicate and summarise, with source links | FR-D1 to FR-D5, FR-S1 to FR-S7 |
| 4. Admin dashboard: users, clicks, time on site, more | FR-A1 to FR-A12 |

## 5. Functional requirements

### 5.1 Ingestion (backend worker)

| ID | Requirement |
|---|---|
| FR-I1 | A scheduled job runs the ingest pipeline **every 10 minutes**, a margin under the 15-minute limit. A second, external trigger (cron-job.org → GitHub `workflow_dispatch`) covers the case where the GitHub schedule runs late. |
| FR-I2 | **X source:** for each account in a curated list (AI labs, researchers, tech press, ~25 accounts), fetch recent posts from X's public embed feed (`syndication.twitter.com`). Store the post text, author, time and URL. Skip retweets that add no text. |
| FR-I3 | **RSS sources:** The Verge, Ars Technica, Wired, MIT Technology Review and VentureBeat AI. |
| FR-I4 | **Google News RSS:** search queries such as "artificial intelligence", "OpenAI", "Anthropic" and "Nvidia AI". |
| FR-I5 | **Hacker News:** stories about AI with ≥ 50 points, via the Algolia API. |
| FR-I6 | Each source runs on its own, with a timeout. One failing source never stops the run. Each source records its last success, last error and item count. |
| FR-I7 | Each article is normalised: tracking parameters removed from the URL, HTML stripped, whitespace trimmed, time converted to UTC. Exact duplicates are dropped by canonical URL and by a hash of the content. |
| FR-I8 | Each run writes an `ingest_runs` record: trigger, start and end time, items fetched, new articles, new or updated stories, errors, LLM calls and tokens, checker pass and fail counts. |

### 5.2 Deduplication (clustering)

| ID | Requirement |
|---|---|
| FR-D1 | Each new article gets a 384-dimension embedding of its title and the start of its text (local `bge-small` model, no API cost). |
| FR-D2 | An article joins an existing story if it is within **48 hours** of the story's latest article and its cosine similarity to the story centroid is ≥ **0.82** (tuned on real data). Otherwise it starts a new story. |
| FR-D3 | A second check on title word overlap catches near-identical headlines whose similarity falls just under the threshold. |
| FR-D4 | When a story gains new sources, its summary is regenerated. Only stories that changed are sent to the LLM. |
| FR-D5 | Story rank = number of distinct sources (weighted) × recency decay (half-life about 12 h). |

### 5.3 Summarisation and the checker

| ID | Requirement |
|---|---|
| FR-S1 | For each new or changed story, the LLM (Groq) receives the numbered source articles and returns JSON: `headline`, 2–5 `bullets`, each with `citations: [source numbers]`, and a `topic` tag. |
| FR-S2 | **Checker (no LLM):** the JSON matches the schema; every bullet has at least one citation; every citation number exists in the story. |
| FR-S3 | **Checker, grounding:** every number in a bullet (amounts, percentages, dates) and every name (proper nouns) appears in at least one of the sources it cites. |
| FR-S4 | **Checker, style:** reject empty filler phrases ("in a groundbreaking move", "it remains to be seen") and headlines over 90 characters, so the text doesn't read like AI. |
| FR-S5 | **Repair:** if the check fails, send the model the exact failures (for example, `Bullet 2 says "$6.6B" but source [1] does not contain it`) and allow 1 retry. |
| FR-S6 | **Fallback:** if it still fails, show the story with the headline of its best-ranked source and the raw source list, marked `unverified`. Never publish a summary that failed the check. |
| FR-S7 | The checker result for each story is stored, and the reader can open it from "How was this checked?". |

### 5.4 Reader website (frontend)

| ID | Requirement |
|---|---|
| FR-R1 | **Home:** ranked story cards showing the headline, first bullet, source count and logos, topic tag and how long ago it was updated. |
| FR-R2 | A **"Last updated N min ago"** bar shows the time of the latest ingest run, so it's visible that ingestion is live. |
| FR-R3 | **Topic filter** (Models, Research, Policy, Business, Hardware, Products) and **search** over headlines. |
| FR-R4 | **Story page:** full bullets with clickable citations `[1]`; a source list with outlet, author or handle, time and an external link; a coverage timeline; and the checker status. |
| FR-R5 | X posts are shown as quoted posts with a link to x.com. |
| FR-R6 | New stories appear without a reload (refresh every 60 s, or a "N new stories" pill). |
| FR-R7 | **About / How it works** page: sources, the 15-minute pipeline, the checker, privacy. |
| FR-R8 | Responsive layout; usable at 360 px wide. |

### 5.5 Analytics tracking (frontend → backend)

| ID | Requirement |
|---|---|
| FR-T1 | **Anonymous visitor ID:** a random UUID kept in localStorage. **Session ID:** a new session after 30 min of inactivity. No names, emails or IP addresses are stored. |
| FR-T2 | Events: `page_view`, `story_open`, `source_click` (outbound link, with outlet), `citation_click`, `search`, `filter`, `scroll_depth` (25/50/75/100%), `heartbeat`. |
| FR-T3 | **Time on site:** a `heartbeat` every 15 s **only while the tab is visible**. Time on a page is the active time between heartbeats; a final `sendBeacon` is sent on `pagehide`. |
| FR-T4 | Session context: referrer, landing page, device type, browser, country (from the Vercel `x-vercel-ip-country` header). |
| FR-T5 | Events are sent in batches every 5 s or on page hide; one batch is at most 50 events. |

### 5.6 Admin dashboard

| ID | Requirement |
|---|---|
| FR-A1 | `/admin` is protected by a password (env var). A signed cookie lasts 7 days. A share link `/admin?key=…` is provided for reviewers. |
| FR-A2 | Time range selector: last 24 h, 7 d, 30 d. |
| FR-A3 | **Users:** unique visitors, sessions, new vs. returning, daily active users chart. |
| FR-A4 | **Engagement:** median and mean active time per session, pages per session, bounce rate (one page view and under 10 s). |
| FR-A5 | **Clicks:** most-opened stories, most-clicked sources and outlets, click rate per story (opens ÷ impressions), citation clicks. |
| FR-A6 | **Content reach:** scroll depth distribution, top searches, top topic filters. |
| FR-A7 | **Acquisition:** top referrers, devices, countries. |
| FR-A8 | **Live:** visitors active in the last 5 min. |
| FR-A9 | **Ingestion health:** last run time and status, runs per hour, items per source, per-source errors, time since each source last succeeded. |
| FR-A10 | **Pipeline quality:** duplicate merge rate (articles ÷ stories), checker pass rate on first try / after repair / fallback, LLM response time and tokens per run. |
| FR-A11 | **Recent events feed:** the last 50 events, to show that tracking works. |
| FR-A12 | Every number states its time range and sample size. |

## 6. Non-functional requirements

| ID | Requirement |
|---|---|
| NFR-1 | Public URL with no sign-in wall; first meaningful paint under 2.5 s on 4G. |
| NFR-2 | News is never older than 15 min after it is published on a source (that is, ingestion runs every 10 minutes or more often). |
| NFR-3 | All services run on free tiers: Vercel, Supabase, GitHub Actions, Groq. |
| NFR-4 | Secrets live only in env vars; `.env` is never committed. The analytics endpoint is rate-limited and validates each event. |
| NFR-5 | Privacy: no PII, no third-party trackers, no cookies on the reader site. |
| NFR-6 | Real, frequent commit history (one commit per working step). |
| NFR-7 | Tests: checker unit tests (real failure cases), clustering tests, and a smoke test of the ingest run. |

## 7. Architecture

```
            every 10 min (GitHub Actions cron  +  cron-job.org backup trigger)
                                   │
                                   ▼
   ┌──────────────────── backend/ingest (Python worker) ────────────────────┐
   │ fetch X · RSS · Google News · HN → normalise → exact dedupe → embed →  │
   │ cluster → Groq summary → checker → repair / fallback → upsert          │
   └────────────────────────────────┬───────────────────────────────────────┘
                                    ▼
                       Supabase Postgres (+ pgvector)
                                    ▲
   ┌────────────────────────────────┴───────────────────────────────────────┐
   │ backend/app: FastAPI on Vercel (Python)                                 │
   │  GET /api/stories · GET /api/stories/{id} · GET /api/status             │
   │  POST /api/events · GET /api/admin/* (password)                         │
   └────────────────────────────────┬───────────────────────────────────────┘
                                    ▼
                frontend: Next.js (TypeScript, Tailwind) on Vercel
                Reader pages + /admin dashboard + tracking script
```

**Why this design:** the long-running job (fetching, embedding, LLM calls) runs on GitHub Actions, which is free, has no time limit and leaves its logs in the repo's history. The API is small and stateless, so it fits serverless. The frontend never holds secrets.

## 8. Data model (Postgres)

| Table | Key columns |
|---|---|
| `sources` | id, kind (`x`/`rss`/`gnews`/`hn`), handle_or_url, name, enabled, last_success_at, last_error, last_item_count |
| `articles` | id, source_id, external_id, url, canonical_url (unique), title, body, author, published_at, fetched_at, content_hash (unique), embedding `vector(384)`, story_id |
| `stories` | id, headline, bullets jsonb, topic, status (`verified`/`repaired`/`unverified`), check_report jsonb, source_count, centroid `vector(384)`, first_seen_at, updated_at, score |
| `ingest_runs` | id, trigger, started_at, finished_at, fetched, new_articles, new_stories, updated_stories, llm_calls, llm_tokens, llm_ms, check_pass, check_repaired, check_fallback, errors jsonb |
| `sessions` | id, visitor_id, started_at, last_seen_at, active_ms, landing_path, referrer, device, browser, country |
| `events` | id, session_id, visitor_id, type, path, story_id, target_url, meta jsonb, created_at |

## 9. API

| Method and path | Purpose |
|---|---|
| `GET /api/stories?topic=&q=&limit=&cursor=` | Ranked story list |
| `GET /api/stories/{id}` | Story with bullets, sources and check report |
| `GET /api/status` | Last ingest run, used for the "updated N min ago" bar |
| `POST /api/events` | Batch of tracking events (validated, rate-limited) |
| `POST /api/admin/login` | Password → signed cookie |
| `GET /api/admin/overview?range=` | Users, engagement, clicks, acquisition |
| `GET /api/admin/pipeline?range=` | Ingestion health and quality |
| `GET /api/admin/events/recent` | Live events feed |

## 10. Acceptance criteria

1. Opening the site URL in a private window shows stories with no prompt or sign-in.
2. The "Last updated" bar never shows more than 15 min during the review window; `ingest_runs` shows a run about every 10 min.
3. At least one story on the home page combines ≥ 2 sources, including at least one from X.
4. Every bullet shown has a working citation; every source link opens the original.
5. Clicking a story and a source, then waiting 30 s, appears in the admin dashboard's recent events, with active time counted.
6. The admin dashboard shows users, clicks, time on site, ingestion health and checker rates for the selected range.
7. The repo is public, with real commit history, a README, and the one-page note.

## 11. Risks and mitigations

| Risk | Mitigation |
|---|---|
| X embed feed changes or rate-limits | Sources fail on their own (FR-I6); health shown on the dashboard; Google News queries also surface x.com posts; reported honestly in the note |
| GitHub cron runs late (common at busy times) | Runs every 10 min, plus an external cron-job.org trigger |
| Groq free-tier rate limits | Summarise only changed stories; cap per run; fall back to `unverified` instead of failing |
| Wrong merges (two different stories joined) | Conservative threshold + title check; tuned on real data; "why merged" visible to the operator |
| Little real traffic for the dashboard | Share with friends during testing; the dashboard states sample sizes |

## 12. Delivery plan

| Hours | Milestone |
|---|---|
| 0–1 | Repo, scaffold, Supabase schema, first deploy of both apps |
| 1–4 | Sources + ingest run + GitHub Actions schedule |
| 4–7 | Embeddings, clustering, summaries, checker + tests |
| 7–9 | Reader site |
| 9–12 | Tracking + admin dashboard |
| 12–17 | Sleep, while ingestion keeps collecting real data |
| 17–19 | Fixes, polish, mobile, invite test users |
| 19–20 | Note (≤ 1 page), final checks, submit |
