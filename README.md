# Grounded News

AI and tech news from X and the web, refreshed every 10 minutes. Duplicate coverage
is merged into one story, and every summary sentence cites its sources and is
checked against them before it is shown.

Built for the Bayosthiti AI × IIT Madras 24-hour take-home. Full spec: [docs/FRD.md](docs/FRD.md).

## Layout

```
backend/
  app/            FastAPI API (Vercel Python function): stories, events, admin
  ingest/         Worker run by GitHub Actions every 10 min
    sources/      X embed feed, RSS, Google News, Hacker News
    normalize.py  canonical URLs, hashes      embed.py    local embeddings
    cluster.py    dedupe into stories         summarize.py Groq summaries
    checker.py    grounding checks            store.py    Postgres writes
  db/migrations/  SQL schema for Supabase
  tests/
frontend/         Next.js reader site + /admin dashboard
.github/workflows/ingest.yml   the 10-minute schedule
docs/             FRD and submission note
```

## Run locally

```bash
# backend
cd backend
python -m venv .venv && .venv/Scripts/activate      # Windows
pip install -r requirements-ingest.txt
cp .env.example .env                                  # fill in DATABASE_URL, GROQ_API_KEY
python -m ingest.run                                  # one ingest run
uvicorn app.main:app --reload                         # API on :8000
pytest

# frontend
cd frontend
npm install && cp .env.example .env.local
npm run dev                                           # site on :3000
```
