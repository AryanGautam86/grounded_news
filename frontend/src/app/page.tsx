// Home: ranked stories (FR-R1). Stories covered by 2+ outlets, or by a post on
// X, are summarised and shown as cards; single-outlet items are listed briefly
// below with a direct link, until more coverage arrives.
import Link from "next/link";
import { Suspense } from "react";

import FeedControls from "@/components/FeedControls";
import { BriefRow, StoryCard } from "@/components/StoryCard";
import { getStories } from "@/lib/api";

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

  let data;
  try {
    data = await getStories(topic, q);
  } catch {
    return <p className="text-muted">The news service is not responding right now. Please try again in a minute.</p>;
  }

  const summarised = data.stories.filter((s) => s.bullets.length > 0);
  const briefs = data.stories.filter((s) => s.bullets.length === 0).slice(0, 25);
  const [lead, ...rest] = summarised;

  return (
    <>
      <Suspense fallback={<div className="mb-6 h-9" />}>
        <FeedControls topics={data.topics} />
      </Suspense>

      {(topic || q) && (
        <p className="mb-4 text-sm text-muted">
          {summarised.length + briefs.length} results{q ? ` for “${q}”` : ""}{topic ? ` in ${topic}` : ""} ·{" "}
          <Link href="/" className="underline hover:text-ink">clear</Link>
        </p>
      )}

      {lead ? (
        <div className="space-y-4">
          <StoryCard story={lead} lead />
          <div className="grid gap-4 md:grid-cols-2">
            {rest.map((s) => <StoryCard key={s.id} story={s} />)}
          </div>
        </div>
      ) : (
        <p className="text-muted">No summarised stories match. Try another topic or search.</p>
      )}

      {briefs.length > 0 && (
        <section className="mt-12">
          <h2 className="mb-1 text-sm font-semibold uppercase tracking-wider text-muted">Also reported</h2>
          <p className="mb-3 text-sm text-muted">One outlet so far. Summarised once more coverage arrives.</p>
          <ul className="rounded-lg border border-line bg-card px-4">
            {briefs.map((s) => <BriefRow key={s.id} story={s} />)}
          </ul>
        </section>
      )}
    </>
  );
}

function FeedSkeleton() {
  return (
    <div className="animate-pulse space-y-4" aria-label="Loading stories">
      <div className="mb-6 h-9 w-2/3 rounded bg-line/60" />
      <div className="h-48 rounded-lg bg-line/50" />
      <div className="grid gap-4 md:grid-cols-2">
        {Array.from({ length: 4 }, (_, i) => <div key={i} className="h-36 rounded-lg bg-line/40" />)}
      </div>
    </div>
  );
}
