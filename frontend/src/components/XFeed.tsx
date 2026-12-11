// "Latest from X": the newest stories that include a post from the X accounts we
// follow. Desktop: a sidebar list. Mobile: a sideways-scrolling strip.
import type { StorySummary } from "@/lib/api";
import { isXOutlet, Monogram, xHandle } from "./Outlets";
import TimeAgo from "./TimeAgo";
import { StoryLink } from "./TrackedLink";

export function pickXStories(stories: StorySummary[], n = 8) {
  // Newest first, but at most one per account (a busy account would otherwise fill
  // the list), and stories with a checked summary before raw single posts.
  const candidates = stories
    .filter((s) => s.has_x && s.outlets.some(isXOutlet))
    .sort((a, b) => Number(b.bullets.length > 0) - Number(a.bullets.length > 0)
                    || b.last_published_at.localeCompare(a.last_published_at));
  const seen = new Set<string>();
  const out: StorySummary[] = [];
  for (const s of candidates) {
    const h = handleOf(s).toLowerCase();
    if (seen.has(h)) continue;
    seen.add(h);
    out.push(s);
    if (out.length === n) break;
  }
  return out;
}

function handleOf(s: StorySummary) {
  return xHandle(s.outlets.find(isXOutlet) ?? "@X on X");
}

function Header() {
  return (
    <div className="mb-3 flex items-center gap-2">
      <span className="inline-flex h-5 w-5 items-center justify-center rounded bg-[var(--x)] text-[0.65rem] font-bold text-[var(--card)]">X</span>
      <h2 className="text-sm font-semibold">Latest from X</h2>
      <span className="text-xs text-muted">labs, researchers, press</span>
    </div>
  );
}

function Item({ s, compact }: { s: StorySummary; compact?: boolean }) {
  const handle = handleOf(s);
  return (
    <div className="relative flex gap-3">
      <Monogram name={handle} size={compact ? 26 : 30} />
      <div className="min-w-0">
        <div className="flex items-baseline gap-1.5 text-xs">
          <span className="truncate font-semibold">{handle}</span>
          <span className="shrink-0 text-muted">· <TimeAgo iso={s.last_published_at} /></span>
        </div>
        <StoryLink id={s.id} className="mt-0.5 line-clamp-3 text-[0.9rem] leading-snug after:absolute after:inset-0 hover:underline decoration-1 underline-offset-2">
          {s.headline}
        </StoryLink>
        {s.source_count > 1 && (
          <div className="mt-1 text-xs text-muted">+ {s.source_count - 1} other {s.source_count === 2 ? "outlet" : "outlets"}</div>
        )}
      </div>
    </div>
  );
}

export function XSidebar({ stories }: { stories: StorySummary[] }) {
  if (!stories.length) return null;
  return (
    <section className="rounded-xl border border-line bg-card p-4">
      <Header />
      <ul className="divide-y divide-line">
        {stories.map((s) => <li key={s.id} className="py-3 first:pt-1 last:pb-0"><Item s={s} /></li>)}
      </ul>
    </section>
  );
}

export function XStrip({ stories }: { stories: StorySummary[] }) {
  if (!stories.length) return null;
  return (
    <section className="my-6">
      <Header />
      <ul className="no-scrollbar -mx-5 flex snap-x scroll-px-5 gap-3 overflow-x-auto px-5 pb-1">
        {stories.map((s) => (
          <li key={s.id} className="w-[78%] max-w-[300px] shrink-0 snap-start rounded-xl border border-line bg-card p-3.5">
            <Item s={s} compact />
          </li>
        ))}
      </ul>
    </section>
  );
}
