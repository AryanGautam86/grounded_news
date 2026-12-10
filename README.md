# Grounded News

**AI and tech news from X and the web, updated every 10 minutes. Overlapping coverage
is merged into one story, every summary line cites the sources it came from, and a
program checks each line against those sources before it is published.**

### Live links

| | |
|---|---|
| 🌐 **Website** | **https://grounded-news.vercel.app** (no sign-in) |
| 📊 **Admin dashboard** | https://grounded-news.vercel.app/admin (access link and password in the submission email) |
| ⚙️ **API docs** | https://grounded-news-api.vercel.app/docs |
| 🔁 **Ingestion runs** | https://github.com/AryanGautam86/grounded_news/actions (one every 10 minutes) |
| 📄 **Submission note** | [docs/NOTE.md](docs/NOTE.md) |
| 📐 **Requirements and design** | [docs/FRD.md](docs/FRD.md) |

Built for the **Bayosthiti AI × IIT Madras** 24-hour take-home by Aryan Gautam (BE23B025).

---

## What it does

1. **Collects news every 10 minutes** from 22 X accounts (AI labs, researchers, tech press), RSS feeds (The Verge, Ars Technica, WIRED, MIT Technology Review), Google News searches and Hacker News: about 700–800 items per run.
2. **Removes duplicates** at two levels: exact copies (same cleaned link or same text) and *the same event in different words*, matched by meaning with text embeddings.
3. **Summarises each event**: an LLM writes a headline and 2–4 bullets, and every bullet must cite the numbered sources it used.
4. **Checks every summary before it is shown.** Plain code, not another LLM, confirms that each citation exists and that every **name** and **number** in a bullet appears in the source it cites. On failure the model gets the exact errors and one retry; if it fails again, only the original headline is shown.
5. **Shows it on a clean reader site**: ranked stories with clickable citation numbers, source lists, X posts, topic filters, search, and a "How this summary was checked" panel with the checker's real messages.
6. **Tracks usage anonymously** and shows it on an **admin dashboard**, together with pipeline health.

### Why "grounded"

A summary is only useful if you can trust it. An LLM will sometimes state a name or number its sources never said. This site never publishes such a line: it is caught, fixed, or hidden.

---

## Results so far (first day, live data)

| | |
|---|---|
| Update frequency | Every **10 minutes** (brief: 15 minutes or less), automatic |
| Collected | ~800 articles in 24 h from 37 sources, X included (11/11 accounts in the last run) |
| Deduplicated | ~800 articles → ~570 stories; the largest story merges **24 outlets** |
| Summaries checked | 88: **72%** passed first time, **25%** passed after one targeted fix, **3%** shown as headline only |
| Tests | 43 automated tests passing |

---

## How it works

```
 every 10 min: cron-job.org ──▶ GitHub Actions workflow (.github/workflows/ingest.yml)
                                       │
                                       ▼
 backend/ingest   (Python worker)
   1 fetch     X via FxTwitter API (X embed feed as fallback) · RSS · Google News · Hacker News
   2 clean     canonical URLs, drop exact duplicates by URL and content hash, ignore items > 48 h old
   3 embed     BAAI/bge-small-en-v1.5, 384-dim, runs inside the job (no API cost)
   4 cluster   join a live story if cosine ≥ 0.86 to its centroid AND ≥ 0.80 to its first article
   5 summarise Groq (openai/gpt-oss-120b): JSON headline + bullets with citations
   6 check     schema · citations exist · numbers and names found in cited sources · no filler
   7 repair    exact failures sent back, 1 retry, else fallback to the source headline
   8 store     Supabase Postgres + pgvector; every run is logged in ingest_runs
                                       │
                                       ▼
 backend/app  (FastAPI on Vercel, Tokyo) ◀── /api/* ── frontend (Next.js 16 on Vercel)
                                                      reader site · tracking · /admin
```

### Key design decisions

- **Deterministic checker instead of an LLM judge:** free, instant, repeatable and unit-tested (real mistakes it must catch, and correct sentences it must not flag). Its limit: it checks words, not meaning.
- **Clustering tuned on live data:** at 0.80 similarity unrelated stories merged; at 0.88 one story split in two. A growing cluster's centroid also drifted toward generic topics, so each article must also be close to the story's first article.
- **Summarise only stories with 2+ outlets or an X post**, to stay within Groq's free 8K tokens/minute (~700 tokens per summary, paced). Single-outlet items are listed with a direct link.
- **X without the paid API:** X's embed feed allows ~30 requests per 15 min per IP and was already exhausted on GitHub's shared runners, so FxTwitter's open API is primary and the embed feed is the fallback. Accounts rotate, 11 per run.
- **Privacy-first analytics:** first-party only; a random browser ID, no cookies, no IP addresses, no third-party trackers.

---

## Admin dashboard

| Area | Metrics |
|---|---|
| **Audience** | unique visitors, sessions, new vs. returning, visitors over time, active now |
| **Engagement** | median and mean time on site (visible-tab time only, via 15 s heartbeats), pages per session, bounce rate |
| **Clicks** | story opens and open rate per story, outbound clicks per outlet, citation clicks, scroll depth, searches, topic filters |
| **Acquisition** | referrers, countries, devices, browsers |
| **Pipeline** | time since last update, gaps between runs (the 15-minute promise), per-source health, articles merged per story, checker pass / repaired / fallback split, model calls and tokens, recent runs |
| **Live feed** | the last 50 reader events |

Every metric shows its time range (24 h / 7 d / 30 d) and sample size.

---

## Where it runs (all free tiers)

| Part | Platform |
|---|---|
| Ingestion worker | GitHub Actions, started every 10 minutes by cron-job.org |
| API | Vercel (Python, Tokyo region `hnd1`) |
| Website | Vercel (Next.js) |
| Database | Supabase Postgres + pgvector (Tokyo) |
| Summaries | Groq API, `openai/gpt-oss-120b` |

**Stack:** Python 3.12, FastAPI, psycopg 3, fastembed, feedparser, httpx, pytest · Next.js 16, React 19, TypeScript, Tailwind CSS 4.

---

## Repository layout

```
backend/
  app/              FastAPI: /api/stories, /api/status, /api/events, /api/admin/*
  ingest/
    sources/        x_fx.py, x_syndication.py, rss.py, gnews.py, hn.py, catalog.py (the source list)
    fetch_all.py    parallel fetching; one failing source never stops a run
    normalize.py    canonical URLs, clean text, content hashes
    embed.py        local embeddings
    cluster.py      story assignment and ranking
    summarize.py    LLM call, repair loop, fallback
    checker.py      grounding checks
    store.py        database reads and writes
    run.py          one full run (python -m ingest.run)
  db/migrations/    SQL schema, applied in order
  scripts/          tune_threshold.py, try_summaries.py: experiments on live data, no writes
  tests/            checker, clustering, sources, summariser, API integration (43 tests)
frontend/
  src/app/          home, story/[id], about, admin, api/events
  src/components/   story cards, citation links, tracker, admin charts
  src/lib/          API client, anonymous tracking
.github/workflows/ingest.yml
docs/               FRD.md (requirements), NOTE.md (submission note)
```

---

## Run it locally

```bash
# Backend
cd backend
python -m venv .venv && .venv/Scripts/activate        # Windows (macOS/Linux: source .venv/bin/activate)
pip install -r requirements-ingest.txt
cp .env.example .env                                    # DATABASE_URL, GROQ_API_KEY, admin secrets
# apply db/migrations/*.sql to your Postgres (Supabase SQL editor) in order
python -m ingest.run --dry-run                          # fetch + dedupe only, writes nothing
python -m ingest.run                                    # one full run
uvicorn app.main:app --reload                           # API on http://localhost:8000
pytest                                                  # 43 tests; API tests need DATABASE_URL

# Frontend
cd ../frontend
npm install
API_URL=http://localhost:8000 npm run dev               # site on http://localhost:3000
```

**Deploy:** `npx vercel deploy --prod` in `backend/` (API) and in `frontend/` (site). The worker deploys itself: every run checks out `main`.

---

## Known limitations

- The checker verifies **names and numbers, not meaning**; a sentence could still distort its source.
- It has no word-form matching ("Australian" vs. "Australia's" was flagged), and a plain name opening a sentence can slip past (documented by a test).
- X posts rarely merge with press coverage: most are announcements the press hasn't picked up yet.
- Google News provides headlines only, so some summaries are short.
- FxTwitter is a community service; if it fails, X falls back to the rate-limited embed feed.
