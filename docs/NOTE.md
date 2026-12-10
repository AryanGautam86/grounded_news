# Grounded News: submission note

**Aryan Gautam · BE23B025 · Bayosthiti AI × IIT Madras take-home**
Site: https://grounded-news.vercel.app · Repo: https://github.com/AryanGautam86/grounded_news · Admin: link in email

## What I built
An AI and tech news site where **every summary line cites the sources it came from, and a program checks it against them before it is shown.** Every 10 minutes a job pulls posts from 22 X accounts plus RSS (The Verge, Ars Technica, WIRED, MIT Tech Review), Google News and Hacker News. It removes exact copies, groups articles about the same event using embeddings, and writes a headline and cited bullets with an LLM. A checker (code, not another LLM) confirms that every citation exists and that every name and number in a bullet appears in the source it cites. On failure the model gets the exact error and one retry; if it fails again, only the original headline is shown. The admin dashboard covers visitors, sessions, visible-tab time on site, story opens and open rate, outbound clicks per outlet, citation clicks, scroll depth, searches, referrers and countries. It also shows pipeline health: time since the last update, gaps between runs, per-source status, articles merged per story, and checker pass/repair/fallback rates.

**So far (first 5 runs):** 777 articles → 550 stories (the largest merges 24 outlets). Of 88 checked summaries, 72% passed first time, 25% were fixed after a check (mostly names not in the cited source, and over-long headlines), and 3% fell back to the headline.

## Key decisions and trade-offs
- **Trust over coverage.** A missing summary is better than a wrong one, so a failed check hides the text rather than flagging it. The checker is deterministic, so it is cheap, fast and testable. Its limit is that it checks words, not meaning.
- **Clustering tuned on real data, not guessed.** At 0.80 similarity a 27-article cluster mixed unrelated stories. A growing cluster's average also drifted until it pulled in loosely related "AI chip stocks" pieces. The fix was to require each article to stay close to the story's *first* article as well. I chose 0.86: 0.88 split the Nvidia-smuggling story in two, and a split is a safer error than a wrong merge.
- **Only multi-source or X stories are summarised.** That keeps within Groq's free 8K tokens/min (about 700 tokens per summary). Single-outlet items are listed with a direct link.
- **Free, boring infrastructure.** Supabase Postgres with pgvector; FastAPI and Next.js on Vercel; ingestion on GitHub Actions with local embeddings (no API cost). Analytics are first-party: no cookies, no third-party trackers, no IP storage.

## How I used AI tools
I built this with Claude Code. It wrote most of the code from a requirements document we wrote first (`docs/FRD.md`). Every step was verified against live data before being committed, and the commit history shows each finding. Tests caught real bugs: the checker accepted "$10 billion" because the source said "1000", and a dashboard query ran after its database connection had closed. Profiling found a 3-minute save step, cut by batching and binary vectors. I set up the accounts, secrets and deploys, and judged the merges and summaries by reading them.

## What broke or is still rough
- **X:** X's embed feed allows about 30 requests per 15 minutes per IP, and GitHub's shared runners arrive with that budget already spent (429 on the first request). I switched to FxTwitter's open API with the embed feed as a fallback. It works (11/11 accounts last run) but depends on a community service.
- **GitHub's cron never fired** on the new repo, so a cron-job.org job starts the workflow every 10 minutes.
- **Checker false alarm:** "Australian" was rejected because the source says "Australia's". It has no word-form matching. A plain name opening a sentence ("Google joined…") can slip past; this is documented as a test.
- **X posts rarely merge with press coverage:** only 8 of 112 X stories also have other outlets, because most posts are announcements the press hasn't picked up yet.
- **Google News gives headlines only**, so some summaries are thin; the model also sometimes cites all 8 sources for one fact.
- **Analytics** are only as large as real traffic; every metric states its range and sample size.
