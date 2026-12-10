# Grounded News

**AI and tech news from X and the web, refreshed every 10 minutes. Overlapping
coverage is merged into one story, and every summary line cites the sources it
came from. A program checks each line against those sources before it is shown.**

| | |
|---|---|
| Live site | https://grounded-news.vercel.app |
| Admin dashboard | https://grounded-news.vercel.app/admin (access link in the submission email) |
| API docs | https://grounded-news-api.vercel.app/docs |
| Spec | [docs/FRD.md](docs/FRD.md) |

Built for the Bayosthiti AI × IIT Madras 24-hour take-home.

## How it works

```
 every 10 min: cron-job.org -> GitHub Actions (plus GitHub's own schedule)
        │
        ▼
 backend/ingest  (Python worker)
   fetch   X (22 accounts, via FxTwitter, X embed feed as fallback) · RSS · Google News · Hacker News
   clean   canonical URLs, drop exact duplicates by URL and content hash
   embed   bge-small, 384-dim, runs locally in the job (no API cost)
   cluster join a live story if cosine >= 0.86 to its centroid AND >= 0.80 to its
           first article, within 48 h (tuned on 568 live articles)
   write   Groq gpt-oss-120b: headline + bullets, each citing numbered sources
   check   no LLM judge: citations exist; every number and name in a bullet appears
           in the source it cites; no filler. Fail -> exact errors sent back, 1 retry.
           Fail again -> show the source headline only.
        │
        ▼
 Supabase Postgres + pgvector  <──  backend/app (FastAPI on Vercel, Tokyo)
                                         ▲
                                         │  /api/* (same origin)
                                frontend (Next.js 16 on Vercel)
                                reader site · anonymous tracking · /admin
```

## What the admin dashboard tracks

- **Audience:** unique visitors (random browser ID, no cookies), sessions, new vs. returning, visitors over time, active now
- **Engagement:** median and mean time on site (counted only while the tab is visible), pages per session, bounce rate
- **Clicks:** story opens, open rate per story, outbound clicks per outlet, citation clicks, scroll depth, searches, topic filters
- **Acquisition:** referrers, countries, devices, browsers
- **Pipeline:** time since the last update, gaps between runs (the 15-minute promise), per-source health, articles merged per story, checker pass / repaired / fallback rates, model calls and tokens, recent runs
- **Live feed:** the last 50 reader events

## Repository layout

```
backend/
  app/            FastAPI: stories, analytics events, admin metrics
  ingest/         the pipeline above; sources/ has one module per source
  db/migrations/  SQL schema (run in order)
  scripts/        tune_threshold.py, try_summaries.py: experiments on live data, no writes
  tests/          checker, clustering, sources, summariser, API integration
frontend/         Next.js reader site and /admin
.github/workflows/ingest.yml
docs/FRD.md       requirements and design
```

## Run locally

```bash
cd backend
python -m venv .venv && .venv/Scripts/activate        # Windows; use bin/activate elsewhere
pip install -r requirements-ingest.txt
cp .env.example .env                                    # DATABASE_URL, GROQ_API_KEY, admin secrets
python -m ingest.run --dry-run                          # fetch + dedupe only, no writes
python -m ingest.run                                    # one full run
uvicorn app.main:app --reload                           # API on :8000
pytest                                                  # 43 tests; API tests need DATABASE_URL

cd ../frontend
npm install
API_URL=http://localhost:8000 npm run dev               # site on :3000
```
