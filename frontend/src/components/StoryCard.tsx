import type { StorySummary } from "@/lib/api";
import { isXOutlet, Monogram, OutletStack, xHandle } from "./Outlets";
import StatusBadge from "./StatusBadge";
import TimeAgo from "./TimeAgo";
import { Impression, SourceLink, StoryLink } from "./TrackedLink";

const TOPIC_DOT: Record<string, string> = {
  Models: "#2a5bd7", Research: "#7a4fb5", Policy: "#b4441f", Business: "#1f6f50",
  Hardware: "#4d5b2a", Products: "#0f7a8a", Safety: "#a63b5c",
};

export function TopicLabel({ topic }: { topic: string | null }) {
  if (!topic || topic === "Other") return null;
  return (
    <span className="inline-flex items-center gap-1.5 text-[0.7rem] font-semibold uppercase tracking-wider text-muted">
      <span className="h-1.5 w-1.5 rounded-full" style={{ background: TOPIC_DOT[topic] ?? "var(--muted)" }} aria-hidden />
      {topic}
    </span>
  );
}

function Footer({ story, showNames }: { story: StorySummary; showNames: boolean }) {
  const names = story.outlets.filter((o) => !isXOutlet(o)).slice(0, 2);
  const more = story.source_count - names.length;
  return (
    <div className="mt-4 flex items-center justify-between gap-3 border-t border-line pt-3">
      <div className="flex min-w-0 items-center gap-3">
        <OutletStack outlets={story.outlets} total={story.source_count} />
        {showNames && (
          <span className="hidden min-w-0 truncate text-xs text-muted sm:inline">
            {names.join(", ")}{more > 0 && names.length ? ` +${more}` : ""}
          </span>
        )}
      </div>
      <span className="shrink-0 text-xs text-muted"><TimeAgo iso={story.last_published_at} /></span>
    </div>
  );
}

/** A summarised story. `size`: lead (front page), side (compact, next to lead), or normal grid card. */
export function StoryCard({ story, size = "normal" }: { story: StorySummary; size?: "lead" | "side" | "normal" }) {
  const bullets = story.bullets.slice(0, size === "lead" ? 3 : size === "side" ? 0 : 2);
  const lead = size === "lead";
  return (
    <Impression id={story.id}>
      <article className={`card-lift relative flex h-full flex-col rounded-xl border border-line bg-card ${lead ? "p-6 md:p-8" : size === "side" ? "p-4" : "p-5"}`}>
        <div className="mb-2.5 flex items-center justify-between gap-2">
          <TopicLabel topic={story.topic} />
          <span className="flex items-center gap-1.5">
            {story.has_x && (
              <span title="Includes posts from X" className="rounded-full bg-[var(--x)] px-1.5 py-0.5 text-[0.6rem] font-bold leading-none text-[var(--card)]">X</span>
            )}
            <StatusBadge status={story.status} compact={size === "side"} />
          </span>
        </div>
        <h2 className={`headline font-semibold leading-[1.18] ${lead ? "text-3xl md:text-[2.6rem]" : size === "side" ? "text-[1.05rem]" : "text-xl"}`}>
          <StoryLink id={story.id} className="decoration-1 underline-offset-4 after:absolute after:inset-0 hover:underline">
            {story.headline}
          </StoryLink>
        </h2>
        {bullets.length > 0 && (
          <ul className={`mt-3 space-y-2 text-ink/80 ${lead ? "text-[1.05rem] leading-relaxed" : "text-[0.93rem] leading-relaxed"}`}>
            {bullets.map((b, i) => (
              <li key={i} className="flex gap-2.5">
                <span className="mt-[0.62em] h-1.5 w-1.5 shrink-0 rounded-full bg-accent/70" aria-hidden />
                <span>{b.text}</span>
              </li>
            ))}
          </ul>
        )}
        <div className="mt-auto">
          {size === "side" ? (
            <div className="mt-3 flex items-center justify-between gap-2">
              <OutletStack outlets={story.outlets} total={story.source_count} max={3} size={20} />
              <span className="text-xs text-muted"><TimeAgo iso={story.last_published_at} /></span>
            </div>
          ) : <Footer story={story} showNames={lead} />}
        </div>
      </article>
    </Impression>
  );
}

/** A story with one outlet so far: one line, links straight to the source. */
export function BriefRow({ story }: { story: StorySummary }) {
  const x = isXOutlet(story.lead_outlet);
  return (
    <Impression id={story.id}>
      <li className="flex items-center gap-3 border-b border-line py-2.5 last:border-0">
        <Monogram name={story.lead_outlet} size={24} />
        <span className="min-w-0 flex-1">
          <SourceLink storyId={story.id} href={story.lead_url} outlet={story.lead_outlet}
                      className="line-clamp-1 text-[0.93rem] decoration-1 underline-offset-2 hover:underline">
            {story.headline}
          </SourceLink>
          <span className="text-xs text-muted">{x ? `${xHandle(story.lead_outlet)} on X` : story.lead_outlet} ↗</span>
        </span>
        <span className="w-16 shrink-0 text-right text-xs text-muted"><TimeAgo iso={story.last_published_at} /></span>
      </li>
    </Impression>
  );
}
