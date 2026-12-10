import type { StorySummary } from "@/lib/api";
import StatusBadge from "./StatusBadge";
import TimeAgo from "./TimeAgo";
import { Impression, SourceLink, StoryLink } from "./TrackedLink";

function Outlets({ story }: { story: StorySummary }) {
  const shown = story.outlets.slice(0, 4);
  const more = story.source_count - shown.length;
  return (
    <span className="truncate">
      {shown.join(" · ")}
      {more > 0 && <span className="text-muted"> +{more} more</span>}
    </span>
  );
}

function Meta({ story }: { story: StorySummary }) {
  return (
    <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1.5 text-xs text-muted">
      <StatusBadge status={story.status} />
      {story.has_x && (
        <span title="Includes posts from X" className="rounded-full bg-[var(--x)] px-1.5 py-0.5 font-mono text-[0.65rem] font-bold text-white">
          𝕏
        </span>
      )}
      <span className="font-medium text-ink/80">{story.source_count} {story.source_count === 1 ? "source" : "sources"}</span>
      <Outlets story={story} />
      <span aria-hidden>·</span>
      <TimeAgo iso={story.last_published_at} />
    </div>
  );
}

/** A summarised story: headline, first bullets, coverage line. */
export function StoryCard({ story, lead = false }: { story: StorySummary; lead?: boolean }) {
  const bullets = story.bullets.slice(0, lead ? 3 : 2);
  return (
    <Impression id={story.id}>
      <article className={`rounded-lg border border-line bg-card p-5 transition hover:border-ink/20 hover:shadow-sm ${lead ? "md:p-7" : ""}`}>
        {story.topic && story.topic !== "Other" && (
          <div className="mb-2 text-[0.7rem] font-semibold uppercase tracking-wider text-accent">{story.topic}</div>
        )}
        <h2 className={`headline font-semibold leading-snug ${lead ? "text-3xl md:text-4xl" : "text-xl"}`}>
          <StoryLink id={story.id} className="hover:underline decoration-1 underline-offset-4">{story.headline}</StoryLink>
        </h2>
        {bullets.length > 0 && (
          <ul className={`mt-3 space-y-1.5 text-ink/85 ${lead ? "text-base" : "text-[0.94rem]"}`}>
            {bullets.map((b, i) => (
              <li key={i} className="flex gap-2">
                <span className="mt-[0.6em] h-1 w-1 shrink-0 rounded-full bg-muted" aria-hidden />
                <span>{b.text}</span>
              </li>
            ))}
          </ul>
        )}
        <Meta story={story} />
      </article>
    </Impression>
  );
}

/** A story with one outlet so far: one line, links straight to the source. */
export function BriefRow({ story }: { story: StorySummary }) {
  return (
    <Impression id={story.id}>
      <li className="flex items-baseline gap-3 border-b border-line py-2.5 last:border-0">
        <span className="w-16 shrink-0 text-xs text-muted"><TimeAgo iso={story.last_published_at} /></span>
        <span className="min-w-0 flex-1">
          <SourceLink storyId={story.id} href={story.lead_url} outlet={story.lead_outlet}
                      className="hover:underline decoration-1 underline-offset-2">
            {story.headline}
          </SourceLink>
          <span className="ml-2 whitespace-nowrap text-xs text-muted">
            {story.lead_outlet} ↗
          </span>
        </span>
      </li>
    </Impression>
  );
}
