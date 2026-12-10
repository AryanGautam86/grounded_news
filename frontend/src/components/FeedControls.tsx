"use client";

// Topic filter chips and search (FR-R3), both tracked. Also refreshes the feed
// every 60 s so new stories appear without a reload (FR-R6).
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState, useTransition } from "react";

import { track } from "@/lib/track";

export default function FeedControls({ topics }: { topics: string[] }) {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const active = params.get("topic") ?? "";
  const [q, setQ] = useState(params.get("q") ?? "");
  const [pending, startTransition] = useTransition();

  useEffect(() => {
    const t = setInterval(() => {
      if (document.visibilityState === "visible") router.refresh();
    }, 60_000);
    return () => clearInterval(t);
  }, [router]);

  function go(next: { topic?: string; q?: string }) {
    const p = new URLSearchParams(params.toString());
    for (const [k, v] of Object.entries(next)) {
      if (v) p.set(k, v);
      else p.delete(k);
    }
    startTransition(() => router.push(`${pathname}${p.size ? `?${p}` : ""}`, { scroll: false }));
  }

  return (
    <div className={`mb-6 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between ${pending ? "opacity-60" : ""}`}>
      <div className="flex flex-wrap gap-1.5">
        {["", ...topics.filter((t) => t !== "Other")].map((t) => (
          <button
            key={t || "all"}
            onClick={() => {
              track({ type: "filter", meta: { topic: t || "All" } });
              go({ topic: t });
            }}
            className={`rounded-full border px-3 py-1 text-sm transition ${
              active === t ? "border-ink bg-ink text-paper" : "border-line bg-card text-ink/80 hover:border-ink/40"
            }`}
          >
            {t || "All"}
          </button>
        ))}
      </div>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          track({ type: "search", meta: { q: q.trim().slice(0, 100) } });
          go({ q: q.trim() });
        }}
        className="flex"
        role="search"
      >
        <input
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Search stories"
          aria-label="Search stories"
          className="w-full rounded-l-md border border-line bg-card px-3 py-1.5 text-sm outline-none focus:border-ink/50 sm:w-56"
        />
        <button className="rounded-r-md border border-l-0 border-line bg-card px-3 text-sm text-muted hover:text-ink">Go</button>
      </form>
    </div>
  );
}
