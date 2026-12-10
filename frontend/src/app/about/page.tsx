// How it works (FR-R7).
import Link from "next/link";

export const metadata = { title: "How it works · Grounded" };

const STEPS = [
  ["Collect, every 10 minutes", "Posts from 22 X accounts (AI labs, researchers, tech press), RSS feeds from The Verge, Ars Technica, WIRED and MIT Technology Review, Google News searches, and Hacker News."],
  ["Remove exact copies", "Tracking parameters are stripped from links, and items with the same link or the same opening text are kept once."],
  ["Group the same event", "Each item is turned into a meaning vector by a small model running inside the pipeline. Items within 48 hours that are close enough, and close to the story's first report, become one story. The threshold was tuned on real data: looser settings merged different events, stricter ones split one event in two."],
  ["Summarise from sources only", "For stories covered by two or more outlets, or by a post on X, a model writes a headline and short bullets. Each bullet must say which numbered sources it came from."],
  ["Check, mechanically", "A program, not another AI, verifies that each citation exists and that every name and number in a bullet appears in the source it cites. If not, the model is told exactly what failed and gets one retry. If it fails again, only the original headline is shown."],
] as const;

export default function About() {
  return (
    <article className="mx-auto max-w-2xl">
      <h1 className="headline text-4xl font-semibold">How Grounded works</h1>
      <p className="mt-4 text-lg leading-relaxed text-ink/85">
        A news summary is only useful if you can trust it. Grounded merges overlapping coverage into one
        story and summarises it, but every line links to the source it came from, and a summary that
        says something its sources do not is never published.
      </p>

      <ol className="mt-8 space-y-6">
        {STEPS.map(([title, body], i) => (
          <li key={title} className="flex gap-4">
            <span className="headline flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-ink text-paper">{i + 1}</span>
            <div>
              <h2 className="font-semibold">{title}</h2>
              <p className="mt-1 leading-relaxed text-ink/80">{body}</p>
            </div>
          </li>
        ))}
      </ol>

      <section className="mt-10 rounded-lg border border-line bg-card p-5 text-sm leading-relaxed text-ink/80">
        <h2 className="mb-2 font-semibold text-ink">What it does not do</h2>
        <ul className="list-disc space-y-1 pl-5">
          <li>It does not check that the sources are right, only that the summary matches them.</li>
          <li>A plain name at the very start of a sentence can slip past the name check; this is a known gap with a test in the code.</li>
          <li>Google News provides headlines only, so stories built mainly from it get shorter summaries.</li>
        </ul>
      </section>

      <section className="mt-6 text-sm leading-relaxed text-muted">
        <h2 className="mb-1 font-semibold text-ink">Privacy</h2>
        No accounts and no cookies. To count readers, the site keeps a random ID in your browser and records
        page views, clicks and time spent with the tab open. No names, emails or IP addresses are stored.
      </section>

      <p className="mt-8 text-sm">
        <Link href="/" className="underline">← Back to the news</Link> ·{" "}
        <a href="https://github.com/AryanGautam86/grounded_news" className="underline">Source code</a>
      </p>
    </article>
  );
}
