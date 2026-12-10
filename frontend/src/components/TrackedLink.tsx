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

export function CitationLink({ storyId, n }: { storyId: string; n: number }) {
  return (
    <a href={`#source-${n}`}
       className="ml-0.5 inline-flex h-[1.15rem] min-w-[1.15rem] items-center justify-center rounded-sm bg-[var(--cite-bg)] px-1 align-[0.1em] font-mono text-[0.68rem] font-semibold text-[var(--cite)] no-underline hover:bg-[var(--cite)] hover:text-white"
       onClick={() => track({ type: "citation_click", story_id: storyId, meta: { citation: n } })}>
      {n}
    </a>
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
