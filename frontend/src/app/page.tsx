// Home: a front page. Intro band, lead story with the next three beside it, then
// a grid of stories with a "Latest from X" sidebar (a sideways strip on mobile).
// Stories covered by 2+ outlets, or by a post on X, are summarised and shown as
// cards; single-outlet items are listed briefly with a direct link.
import Link from "next/link";
import { Suspense } from "react";

import FeedControls from "@/components/FeedControls";
import IntroBand from "@/components/IntroBand";
import { BriefRow, StoryCard } from "@/components/StoryCard";
import { pickXStories, XSidebar, XStrip } from "@/components/XFeed";
import { getStatus, getStories, type PipelineStatus } from "@/lib/api";

export default function Home({ searchParams }: PageProps<"/">) {
  return (
    <Suspense fallback={<FeedSkeleton />}>
      <Feed searchParams={searchParams} />
    </Suspense>
  );
}

async function Feed({ searchParams }: { searchParams: PageProps<"/">["searchParams"] }) {
  const sp = await searchParams;
  const topic = typeof sp.topic === "string" ? sp.topic : undefined;
  const q = typeof sp.q === "string" ? sp.q.slice(0, 100) : undefined;
  const filtered = Boolean(topic || q);

  let data;
  try {
    data = await getStories(topic, q);
  } catch {
    return <p className="text-muted">The news service is not responding right now. Please try again in a minute.</p>;
  }
  let status: PipelineStatus | null = null;
  try {
    status = await getStatus();
  } catch {
    status = null;
  }

  const summarised = data.stories.filter((s) => s.bullets.length > 0);
  const briefs = data.stories.filter((s) => s.bullets.length === 0).slice(0, 20);
  const xStories = filtered ? [] : pickXStories(data.stories, 8);
  const [lead, ...rest] = summarised;
  const side = rest.slice(0, 3);
  const grid = rest.slice(3, 40);

  return (
    <>
      {!filtered && <IntroBand status={status} />}

      <Suspense fallback={<div className="mb-6 h-9" />}>
        <FeedControls topics={data.topics} />
      </Suspense>

      {filtered && (
        <p className="mb-4 text-sm text-muted">
          {summarised.length + briefs.length} results{q ? ` for “${q}”` : ""}{topic ? ` in ${topic}` : ""} ·{" "}
          <Link href="/" className="underline hover:text-ink">clear</Link>
        </p>
      )}

      {!lead ? (
        <p className="rounded-xl border border-line bg-card p-6 text-muted">
          No summarised stories match. Try another topic or search.
        </p>
      ) : (
        <>
          {/* Front: lead story + the next three */}
          <div className="grid gap-4 lg:grid-cols-[minmax(0,1.7fr)_minmax(0,1fr)]">
            <StoryCard story={lead} size="lead" />
            {side.length > 0 && (
              <div className="grid gap-4 sm:grid-cols-3 lg:grid-cols-1">
                {side.map((s) => <StoryCard key={s.id} story={s} size="side" />)}
              </div>
            )}
          </div>

          <div className="lg:hidden"><XStrip stories={xStories} /></div>

          {/* Main grid + X sidebar */}
          <div className="mt-8 grid gap-8 lg:grid-cols-[minmax(0,1fr)_300px]">
            <div>
              {grid.length > 0 && (
                <>
                  <SectionTitle>More stories</SectionTitle>
                  <div className="grid gap-4 md:grid-cols-2">
                    {grid.map((s) => <StoryCard key={s.id} story={s} />)}
                  </div>
                </>
              )}
              {briefs.length > 0 && (
                <section className="mt-10">
                  <SectionTitle sub="One outlet so far. Summarised once more coverage arrives.">Also reported</SectionTitle>
                  <ul className="rounded-xl border border-line bg-card px-4">
                    {briefs.map((s) => <BriefRow key={s.id} story={s} />)}
                  </ul>
                </section>
              )}
            </div>
            {xStories.length > 0 && (
              <aside className="hidden lg:block">
                <div className="sticky top-20"><XSidebar stories={xStories} /></div>
              </aside>
            )}
          </div>
        </>
      )}
    </>
  );
}

function SectionTitle({ children, sub }: { children: React.ReactNode; sub?: string }) {
  return (
    <div className="mb-3 flex flex-wrap items-baseline gap-x-3">
      <h2 className="text-sm font-semibold uppercase tracking-wider text-muted">{children}</h2>
      {sub && <p className="text-sm text-muted">{sub}</p>}
    </div>
  );
}

function FeedSkeleton() {
  return (
    <div className="animate-pulse" aria-label="Loading stories">
      <div className="mb-7 h-36 rounded-2xl bg-line/60" />
      <div className="mb-6 h-9 w-2/3 rounded bg-line/60" />
      <div className="grid gap-4 lg:grid-cols-[1.7fr_1fr]">
        <div className="h-72 rounded-xl bg-line/50" />
        <div className="grid gap-4">
          {Array.from({ length: 3 }, (_, i) => <div key={i} className="h-[5.5rem] rounded-xl bg-line/40" />)}
        </div>
      </div>
      <div className="mt-8 grid gap-4 md:grid-cols-2">
        {Array.from({ length: 4 }, (_, i) => <div key={i} className="h-44 rounded-xl bg-line/40" />)}
      </div>
    </div>
  );
}
