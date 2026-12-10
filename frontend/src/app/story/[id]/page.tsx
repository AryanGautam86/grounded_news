// Story page (FR-R4, R5, S7): cited bullets, numbered sources, all coverage,
// and the checker's record for this summary.
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";

import StatusBadge from "@/components/StatusBadge";
import TimeAgo from "@/components/TimeAgo";
import { CitationLink, SourceLink } from "@/components/TrackedLink";
import { getStory, type Article, type StoryDetail } from "@/lib/api";

export default function StoryPage({ params }: PageProps<"/story/[id]">) {
  return (
    <Suspense fallback={<div className="h-96 animate-pulse rounded-lg bg-line/40" />}>
      <Story params={params} />
    </Suspense>
  );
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

  return (
    <article className="mx-auto max-w-3xl">
      <Link href="/" className="text-sm text-muted hover:text-ink">← All stories</Link>

      <header className="mt-4">
        {story.topic && story.topic !== "Other" && (
          <div className="mb-2 text-xs font-semibold uppercase tracking-wider text-accent">{story.topic}</div>
        )}
        <h1 className="headline text-3xl font-semibold leading-tight md:text-4xl">{story.headline}</h1>
        <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1.5 text-sm text-muted">
          <StatusBadge status={story.status} />
          <span>{story.source_count} {story.source_count === 1 ? "outlet" : "outlets"}</span>
          <span aria-hidden>·</span>
          <span>First seen <TimeAgo iso={story.first_seen_at} /></span>
          <span aria-hidden>·</span>
          <span>Latest <TimeAgo iso={story.last_published_at} /></span>
        </div>
      </header>

      {story.bullets.length > 0 ? (
        <ul className="mt-6 space-y-3 text-lg leading-relaxed">
          {story.bullets.map((b, i) => (
            <li key={i} className="flex gap-3">
              <span className="mt-[0.7em] h-1.5 w-1.5 shrink-0 rounded-full bg-accent" aria-hidden />
              <span>
                {b.text}{" "}
                <span className="whitespace-nowrap">
                  {b.citations.map((n) => <CitationLink key={n} storyId={story.id} n={n} />)}
                </span>
              </span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="mt-6 rounded-md bg-[var(--idle-bg)] p-4 text-sm text-muted">
          {story.status === "unverified"
            ? "The generated summary did not pass the source check, so it is not shown. Read the coverage below."
            : "Only one outlet has covered this so far. It will be summarised when more coverage arrives."}
        </p>
      )}

      <CheckPanel story={story} />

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
          <ul className="rounded-lg border border-line bg-card px-4">
            {others.map((a) => (
              <li key={a.id} className="flex items-baseline gap-3 border-b border-line py-2.5 text-sm last:border-0">
                <span className="w-28 shrink-0 truncate font-medium">{a.outlet}</span>
                <SourceLink storyId={story.id} href={a.url} outlet={a.outlet}
                            className="min-w-0 flex-1 hover:underline">
                  {a.title}
                </SourceLink>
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
  return (
    <li id={`source-${n}`} className="scroll-mt-24 rounded-lg border border-line bg-card p-4 target:border-[var(--cite)] target:ring-2 target:ring-[var(--cite-bg)]">
      <div className="flex items-start gap-3">
        <span className="mt-0.5 inline-flex h-6 min-w-6 items-center justify-center rounded bg-[var(--cite-bg)] px-1.5 font-mono text-xs font-semibold text-[var(--cite)]">
          {n}
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-x-2 text-xs text-muted">
            <span className="font-semibold text-ink">{a.outlet}</span>
            {isX && <span className="rounded bg-[var(--x)] px-1 font-mono text-[0.6rem] font-bold text-white">𝕏</span>}
            <TimeAgo iso={a.published_at} />
          </div>
          {isX ? (
            <blockquote className="mt-1.5 border-l-2 border-line pl-3 text-[0.95rem] leading-relaxed whitespace-pre-line">
              {a.excerpt || a.title}
            </blockquote>
          ) : (
            <p className="mt-1 font-medium leading-snug">{a.title}</p>
          )}
          <SourceLink storyId={storyId} href={a.url} outlet={a.outlet} citation={n}
                      className="mt-2 inline-block text-sm text-[var(--cite)] hover:underline">
            {isX ? "View post on X" : `Read at ${a.outlet}`} ↗
          </SourceLink>
        </div>
      </div>
    </li>
  );
}

function CheckPanel({ story }: { story: StoryDetail["story"] }) {
  const report = story.check_report;
  if (!report || (story.bullets.length === 0 && story.status !== "unverified")) return null;
  const failed = report.attempts.filter((a) => !a.ok);
  return (
    <details className="mt-6 rounded-lg border border-line bg-card p-4 text-sm">
      <summary className="cursor-pointer font-medium">How this summary was checked</summary>
      <div className="mt-3 space-y-2 text-muted">
        <p>
          The summary was written by an AI model from the numbered sources only. Before publishing, a
          program (not another AI) checked that every bullet cites a real source, and that every name and
          number in a bullet appears in the source it cites.
        </p>
        {story.status === "verified" && <p className="text-[var(--ok)]">Passed on the first attempt.</p>}
        {failed.length > 0 && (
          <div>
            <p className={story.status === "repaired" ? "text-[var(--warn)]" : ""}>
              {story.status === "repaired"
                ? "The first draft failed these checks. The model was given exactly these messages, and the corrected version passed:"
                : "Problems found:"}
            </p>
            <ul className="mt-1 list-disc space-y-0.5 pl-5 font-mono text-xs">
              {failed.flatMap((a, i) =>
                a.failures?.length
                  ? a.failures.map((f, j) => <li key={`${i}-${j}`}>{f.where}: {f.message}</li>)
                  : [<li key={i}>{a.error ?? "model unavailable"}</li>])}
            </ul>
          </div>
        )}
        <p className="text-xs">{report.calls} model call{report.calls === 1 ? "" : "s"} · {report.tokens} tokens · {(report.ms / 1000).toFixed(1)} s</p>
      </div>
    </details>
  );
}
