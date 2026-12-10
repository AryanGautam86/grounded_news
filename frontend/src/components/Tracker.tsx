"use client";

// Starts analytics, records a page view on every route change, and records how
// far down each page the reader scrolled (25/50/75/100%).
import { usePathname } from "next/navigation";
import { useEffect } from "react";

import { startTracking, track } from "@/lib/track";

export default function Tracker() {
  const pathname = usePathname();

  useEffect(() => {
    startTracking();
  }, []);

  useEffect(() => {
    if (pathname.startsWith("/admin")) return; // operators reading the dashboard are not readers
    track({ type: "page_view", path: pathname });

    const reached = new Set<number>();
    const onScroll = () => {
      const max = document.documentElement.scrollHeight - window.innerHeight;
      const pct = max <= 0 ? 100 : (window.scrollY / max) * 100;
      for (const depth of [25, 50, 75, 100]) {
        if (pct >= depth - 1 && !reached.has(depth)) {
          reached.add(depth);
          track({ type: "scroll_depth", path: pathname, meta: { depth } });
        }
      }
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, [pathname]);

  return null;
}
