"use client";

// Topic filter chips and search (FR-R3), both tracked. Also refreshes the feed
// every 60 s so new stories appear without a reload (FR-R6).
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useTransition } from "react";

import { track } from "@/lib/track";
import SearchBox from "./SearchBox";

export default function FeedControls({ topics }: { topics: string[] }) {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const active = params.get("topic") ?? "";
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
      <div className="no-scrollbar -mx-5 flex gap-1.5 overflow-x-auto px-5 sm:mx-0 sm:flex-wrap sm:overflow-visible sm:px-0">
        {["", ...topics.filter((t) => t !== "Other")].map((t) => (
          <button
            key={t || "all"}
            onClick={() => {
              track({ type: "filter", meta: { topic: t || "All" } });
              go({ topic: t });
            }}
            className={`shrink-0 whitespace-nowrap rounded-full border px-3 py-1 text-sm transition ${
              active === t ? "border-ink bg-ink text-paper" : "border-line bg-card text-ink/80 hover:border-ink/40"
            }`}
          >
            {t || "All"}
          </button>
        ))}
      </div>
      <SearchBox initial={params.get("q") ?? ""} onSearch={(term) => go({ q: term })} />
    </div>
  );
}
