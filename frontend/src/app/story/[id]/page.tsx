// Story page (FR-R4, R5, S7): cited bullets with source previews, the checker's
// record, numbered sources (X posts as post cards), and all other coverage.
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";

import { isXOutlet, Monogram, OutletStack, xHandle } from "@/components/Outlets";
import StatusBadge from "@/components/StatusBadge";
import { TopicLabel } from "@/components/StoryCard";
import TimeAgo from "@/components/TimeAgo";
import { CitationLink, SourceLink } from "@/components/TrackedLink";
import { getStory, type Article, type StoryDetail } from "@/lib/api";

export default function StoryPage({ params }: PageProps<"/story/[id]">) {
  return (
    <Suspense fallback={<StorySkeleton />}>
      <Story params={params} />
    </Suspense>
  );
}

function spanLabel(articles: Article[]) {
  if (articles.length < 2) return null;
  const times = articles.map((a) => new Date(a.published_at).getTime());
  const hours = (Math.max(...times) - Math.min(...times)) / 3_600_000;
  if (hours < 1) return "within an hour";
  if (hours < 48) return `over ${Math.round(hours)} hours`;
  return `over ${Math.round(hours / 24)} days`;
}

async function Story({ params }: { params: PageProps<"/story/[id]">["params"] }) {
  const { id } = await params;
  const data = await getStory(id);
  if (!data) notFound();
  const { story, citations, articles } = data;

  const cited = Object.entries(citations)
    .filter((e): e is [string, Article] => e[1] !== null)
    .map(([n, a]) => ({ n: Number(n), a }));
  const citedIds = new Set(cited.map((c) => c.a.id));
  const others = articles.filter((a) => !citedIds.has(a.id));
  const outlets = [...new Set(articles.map((a) => a.outlet))];
  const span = spanLabel(articles);

  return (
    <article className="mx-auto max-w-3xl">
      <Link href="/" className="text-sm text-muted hover:text-ink">← All stories</Link>

      <header className="mt-5">
        <div className="mb-3 flex flex-wrap items-center gap-3">
          <TopicLabel topic={story.topic} />
          <StatusBadge status={story.status} />
          {story.has_x && <span className="rounded-full bg-[var(--x)] px-2 py-0.5 text-[0.7rem] font-bold text-[var(--card)]">Includes X</span>}
        </div>
        <h1 className="headline text-[2rem] font-semibold leading-[1.15] md:text-[2.6rem]">{story.headline}</h1>
        <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-2 border-y border-line py-3 text-sm text-muted">
          <OutletStack outlets={outlets} total={story.source_count} max={6} size={24} />
          {span && <span>Reported {span}</span>}
          <span>Latest <TimeAgo iso={story.last_published_at} /></span>
        </div>
      </header>

      {story.bullets.length > 0 ? (
        <ul className="mt-6 space-y-4 text-[1.12rem] leading-relaxed">
          {story.bullets.map((b, i) => (
            <li key={i} className="flex gap-3">
              <span className="mt-[0.72em] h-1.5 w-1.5 shrink-0 rounded-full bg-accent" aria-hidden />
              <span>
                {b.text}{" "}
                <span className="whitespace-nowrap">
                  {b.citations.map((n) => {
                    const a = citations[String(n)];
                    return <CitationLink key={n} storyId={story.id} n={n}
                                         preview={a ? { outlet: a.outlet, title: a.title } : undefined} />;
                  })}
                </span>
              </span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="mt-6 rounded-xl bg-[var(--idle-bg)] p-4 text-sm text-muted">
          {story.status === "unverified"
            ? "The generated summary did not pass the source check, so it is not shown. Read the coverage below."
            : "Only one outlet has covered this so far. It will be summarised when more coverage arrives."}
        </p>
      )}

      <CheckPanel story={story} citedCount={cited.length} />

      {cited.length > 0 && (
        <section className="mt-10">
          <h2 className="mb-3 text-sm font-semibold uppercase tracking-wider text-muted">Sources cited above</h2>
          <ol className="space-y-3">
            {cited.map(({ n, a }) => <SourceItem key={a.id} storyId={story.id} a={a} n={n} />)}
          </ol>
        </section>
      )}

      {others.length > 0 && (
        <section className="mt-10">
          <h2 className="mb-3 text-sm font-semibold uppercase tracking-wider text-muted">
            {cited.length ? "Also covering this story" : "Coverage"} ({others.length})
          </h2>
          <ul className="rounded-xl border border-line bg-card px-4">
            {others.map((a) => (
              <li key={a.id} className="flex items-center gap-3 border-b border-line py-2.5 text-sm last:border-0">
                <Monogram name={a.outlet} size={24} />
                <span className="min-w-0 flex-1">
                  <SourceLink storyId={story.id} href={a.url} outlet={a.outlet}
                              className="line-clamp-2 decoration-1 underline-offset-2 hover:underline">
                    {a.title}
                  </SourceLink>
                  <span className="text-xs text-muted">{isXOutlet(a.outlet) ? `${xHandle(a.outlet)} on X` : a.outlet}</span>
                </span>
                <span className="shrink-0 text-xs text-muted"><TimeAgo iso={a.published_at} /></span>
              </li>
            ))}
          </ul>
        </section>
      )}
    </article>
  );
}

function SourceItem({ storyId, a, n }: { storyId: string; a: Article; n: number }) {
  const isX = a.kind === "x";
  const badge = (
    <span className="inline-flex h-6 min-w-6 shrink-0 items-center justify-center rounded-md bg-[var(--cite-bg)] px-1.5 font-mono text-xs font-semibold text-[var(--cite)]">
      {n}
    </span>
  );

  if (isX) {
    const handle = xHandle(a.outlet);
    return (
      <li id={`source-${n}`} className="scroll-mt-24 rounded-xl border border-line bg-card p-4 target:border-[var(--cite)] target:ring-2 target:ring-[var(--cite-bg)]">
        <div className="flex items-start gap-3">
          {badge}
          <Monogram name={a.outlet} size={36} />
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-baseline gap-x-2 text-sm">
              <span className="font-semibold">{handle}</span>
              <span className="text-xs text-muted">on X · <TimeAgo iso={a.published_at} /></span>
            </div>
            <p className="mt-1.5 whitespace-pre-line text-[0.97rem] leading-relaxed">{a.excerpt || a.title}</p>
            <SourceLink storyId={storyId} href={a.url} outlet={a.outlet} citation={n}
                        className="mt-2 inline-flex items-center gap-1 text-sm font-medium text-[var(--cite)] hover:underline">
              View post on X ↗
            </SourceLink>
          </div>
        </div>
      </li>
    );
  }

  return (
    <li id={`source-${n}`} className="scroll-mt-24 rounded-xl border border-line bg-card p-4 target:border-[var(--cite)] target:ring-2 target:ring-[var(--cite-bg)]">
      <div className="flex items-start gap-3">
        {badge}
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2 text-xs text-muted">
            <Monogram name={a.outlet} size={18} />
            <span className="font-semibold text-ink">{a.outlet}</span>
            <span>· <TimeAgo iso={a.published_at} /></span>
          </div>
          <p className="mt-1.5 font-medium leading-snug">{a.title}</p>
          <SourceLink storyId={storyId} href={a.url} outlet={a.outlet} citation={n}
                      className="mt-2 inline-flex items-center gap-1 text-sm font-medium text-[var(--cite)] hover:underline">
            Read at {a.outlet} ↗
          </SourceLink>
        </div>
      </div>
    </li>
  );
}

function CheckPanel({ story, citedCount }: { story: StoryDetail["story"]; citedCount: number }) {
  const report = story.check_report;
  if (!report || (story.bullets.length === 0 && story.status !== "unverified")) return null;
  const failed = report.attempts.filter((a) => !a.ok);
  const passed = story.status === "verified" || story.status === "repaired";
  const tone = story.status === "verified"
    ? "border-[var(--ok)]/30 bg-[var(--ok-bg)]"
    : story.status === "repaired" ? "border-[var(--warn)]/30 bg-[var(--warn-bg)]" : "border-line bg-[var(--idle-bg)]";

  return (
    <section className={`mt-7 rounded-xl border p-4 ${tone}`}>
      <div className="flex items-start gap-3">
        <span className={`mt-0.5 inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-sm font-bold text-[var(--card)] ${
          story.status === "verified" ? "bg-[var(--ok)]" : story.status === "repaired" ? "bg-[var(--warn)]" : "bg-[var(--idle)]"}`}
              aria-hidden>
          {passed ? "✓" : "!"}
        </span>
        <div className="min-w-0 text-sm">
          <p className="font-semibold text-ink">
            {story.status === "verified" && "Source-checked on the first try"}
            {story.status === "repaired" && "Source-checked after one fix"}
            {story.status === "unverified" && "Summary withheld: it failed the source check"}
          </p>
          <p className="mt-0.5 text-ink/75">
            {passed
              ? `Every name and number in these ${story.bullets.length} ${story.bullets.length === 1 ? "line" : "lines"} appears in the source it cites (${citedCount} cited ${citedCount === 1 ? "source" : "sources"}). Checked by a program, not another AI.`
              : "The AI's draft failed the source check twice, so it is not shown. Read the coverage below."}
          </p>
          <details className="mt-2">
            <summary className="cursor-pointer text-xs font-medium text-ink/70 hover:text-ink">How this was checked</summary>
            <div className="mt-2 space-y-2 text-xs text-ink/70">
              <p>
                The summary was written by an AI model from the numbered sources only. A program then checked that
                every line cites a real source, and that each name and number in a line appears in the source it cites.
              </p>
              {failed.length > 0 && (
                <div>
                  <p>{story.status === "repaired"
                    ? "The first draft failed these checks. The model was given exactly these messages, and the corrected version passed:"
                    : "Problems found:"}</p>
                  <ul className="mt-1 list-disc space-y-0.5 pl-5 font-mono">
                    {failed.flatMap((a, i) =>
                      a.failures?.length
                        ? a.failures.map((f, j) => <li key={`${i}-${j}`}>{f.where}: {f.message}</li>)
                        : [<li key={i}>{a.error ?? "model unavailable"}</li>])}
                  </ul>
                </div>
              )}
              <p>{report.calls} model call{report.calls === 1 ? "" : "s"} · {report.tokens} tokens · {(report.ms / 1000).toFixed(1)} s</p>
            </div>
          </details>
        </div>
      </div>
    </section>
  );
}

function StorySkeleton() {
  return (
    <div className="mx-auto max-w-3xl animate-pulse">
      <div className="h-4 w-24 rounded bg-line/60" />
      <div className="mt-6 h-24 rounded bg-line/60" />
      <div className="mt-4 h-10 rounded bg-line/40" />
      <div className="mt-6 space-y-3">{[0, 1, 2].map((i) => <div key={i} className="h-6 rounded bg-line/40" />)}</div>
      <div className="mt-8 h-24 rounded-xl bg-line/40" />
    </div>
  );
}
