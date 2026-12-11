"use client";

// Links that record what readers click: opening a story, following a source,
// or checking a citation. Story cards also record an impression when 50% visible.
import Link from "next/link";
import { useEffect, useRef, type ReactNode } from "react";

import { track, trackImpression } from "@/lib/track";

export function StoryLink({ id, children, className }: { id: string; children: ReactNode; className?: string }) {
  return (
    <Link href={`/story/${id}`} className={className}
          onClick={() => track({ type: "story_open", story_id: id })}>
      {children}
    </Link>
  );
}

export function SourceLink({ storyId, href, outlet, children, className, citation }: {
  storyId: string; href: string; outlet: string; children: ReactNode; className?: string; citation?: number;
}) {
  return (
    <a href={href} target="_blank" rel="noopener noreferrer" className={className}
       onClick={() => track({ type: "source_click", story_id: storyId, target_url: href,
                               meta: { outlet, ...(citation ? { citation } : {}) } })}>
      {children}
    </a>
  );
}

export function CitationLink({ storyId, n, preview }: {
  storyId: string; n: number; preview?: { outlet: string; title: string };
}) {
  return (
    <span className="group relative ml-0.5 inline-block align-[0.1em]">
      <a href={`#source-${n}`}
         aria-label={preview ? `Source ${n}: ${preview.outlet}, ${preview.title}` : `Source ${n}`}
         className="inline-flex h-[1.15rem] min-w-[1.15rem] items-center justify-center rounded-sm bg-[var(--cite-bg)] px-1 font-mono text-[0.68rem] font-semibold text-[var(--cite)] no-underline hover:bg-[var(--cite)] hover:text-[var(--card)]"
         onClick={() => track({ type: "citation_click", story_id: storyId, meta: { citation: n } })}>
        {n}
      </a>
      {preview && (
        <span role="tooltip"
              className="pointer-events-none absolute bottom-full left-1/2 z-30 mb-2 hidden w-64 -translate-x-1/2 rounded-lg border border-line bg-card p-3 text-left font-sans text-xs leading-snug shadow-[var(--shadow)] group-focus-within:block group-hover:block">
          <span className="block font-semibold text-ink">[{n}] {preview.outlet}</span>
          <span className="mt-1 line-clamp-3 block text-muted">{preview.title}</span>
        </span>
      )}
    </span>
  );
}

export function Impression({ id, children }: { id: string; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const io = new IntersectionObserver(([entry]) => {
      if (entry.isIntersecting) {
        trackImpression(id);
        io.disconnect();
      }
    }, { threshold: 0.5 });
    io.observe(el);
    return () => io.disconnect();
  }, [id]);
  return <div ref={ref}>{children}</div>;
}
