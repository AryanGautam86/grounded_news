"use client";

// Search box with live suggestions: after 3+ characters and a short pause, shows
// up to 6 matching stories from /api/stories?q= (the same search the results page
// uses). Arrow keys move, Enter opens the highlighted story (or runs a normal
// search if none is highlighted), Esc closes. Picks are tracked.
import { useRouter } from "next/navigation";
import { useEffect, useId, useRef, useState } from "react";

import { track } from "@/lib/track";

type Suggestion = { id: string; headline: string; topic: string | null; source_count: number; has_x: boolean };

const MIN_CHARS = 3;   // 2 letters match inside too many words ("nv" -> "environment")
const DEBOUNCE_MS = 200;
const LIMIT = 6;

export default function SearchBox({ initial, onSearch }: { initial: string; onSearch: (q: string) => void }) {
  const router = useRouter();
  const listId = useId();
  const [q, setQ] = useState(initial);
  const [items, setItems] = useState<Suggestion[]>([]);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const [loading, setLoading] = useState(false);
  const boxRef = useRef<HTMLFormElement>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const inflight = useRef<AbortController | null>(null);

  // Called on every keystroke: wait for a short pause, cancel any stale request,
  // then fetch suggestions for the latest text.
  function scheduleSuggest(text: string) {
    if (timer.current) clearTimeout(timer.current);
    inflight.current?.abort();
    const term = text.trim();
    if (term.length < MIN_CHARS) {
      setItems([]);
      setLoading(false);
      return;
    }
    setLoading(true);
    timer.current = setTimeout(async () => {
      const ctrl = new AbortController();
      inflight.current = ctrl;
      try {
        const res = await fetch(`/api/stories?q=${encodeURIComponent(term.slice(0, 100))}&limit=${LIMIT}`,
                                { signal: ctrl.signal });
        if (!res.ok) throw new Error(String(res.status));
        const data = (await res.json()) as { stories: Suggestion[] };
        setItems(data.stories.slice(0, LIMIT));
        setActive(-1);
      } catch (err) {
        if ((err as Error).name !== "AbortError") setItems([]);
      } finally {
        if (!ctrl.signal.aborted) setLoading(false);
      }
    }, DEBOUNCE_MS);
  }

  // Stop any pending timer or request when the component goes away.
  useEffect(() => () => {
    if (timer.current) clearTimeout(timer.current);
    inflight.current?.abort();
  }, []);

  // Close when clicking outside the search box.
  useEffect(() => {
    const onDown = (e: MouseEvent) => {
      if (boxRef.current && !boxRef.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", onDown);
    return () => document.removeEventListener("mousedown", onDown);
  }, []);

  function pick(s: Suggestion) {
    track({ type: "search", meta: { q: q.trim().slice(0, 100), suggestion: true } });
    track({ type: "story_open", story_id: s.id, meta: { from: "search_suggestion" } });
    setOpen(false);
    router.push(`/story/${s.id}`);
  }

  function submit() {
    track({ type: "search", meta: { q: q.trim().slice(0, 100) } });
    setOpen(false);
    onSearch(q.trim());
  }

  const showList = open && q.trim().length >= MIN_CHARS;

  return (
    <form
      ref={boxRef}
      role="search"
      className="relative flex"
      onSubmit={(e) => {
        e.preventDefault();
        if (active >= 0 && items[active]) pick(items[active]);
        else submit();
      }}
    >
      <input
        value={q}
        onChange={(e) => {
          setQ(e.target.value);
          setOpen(true);
          scheduleSuggest(e.target.value);
        }}
        onFocus={() => setOpen(true)}
        onKeyDown={(e) => {
          if (e.key === "ArrowDown" && items.length) {
            e.preventDefault();
            setOpen(true);
            setActive((a) => (a + 1) % items.length);
          } else if (e.key === "ArrowUp" && items.length) {
            e.preventDefault();
            setActive((a) => (a <= 0 ? items.length - 1 : a - 1));
          } else if (e.key === "Escape") {
            setOpen(false);
            setActive(-1);
          }
        }}
        placeholder="Search stories"
        aria-label="Search stories"
        role="combobox"
        aria-expanded={showList}
        aria-controls={listId}
        aria-autocomplete="list"
        aria-activedescendant={active >= 0 ? `${listId}-${active}` : undefined}
        autoComplete="off"
        className="w-full rounded-l-md border border-line bg-card px-3 py-1.5 text-sm outline-none focus:border-ink/50 sm:w-64"
      />
      <button className="rounded-r-md border border-l-0 border-line bg-card px-3 text-sm text-muted hover:text-ink">Go</button>

      {showList && (
        <ul
          id={listId}
          role="listbox"
          className="absolute right-0 top-full z-30 mt-1 w-full min-w-[18rem] overflow-hidden rounded-md border border-line bg-card shadow-lg sm:w-[26rem]"
        >
          {loading && !items.length && <li className="px-3 py-2 text-sm text-muted">Searching…</li>}
          {!loading && !items.length && <li className="px-3 py-2 text-sm text-muted">No matching stories. Press Enter to search anyway.</li>}
          {items.map((s, i) => (
            <li
              key={s.id}
              id={`${listId}-${i}`}
              role="option"
              aria-selected={i === active}
              onMouseEnter={() => setActive(i)}
              onMouseDown={(e) => e.preventDefault()}   // keep input focus until the click completes
              onClick={() => pick(s)}
              className={`cursor-pointer border-b border-line px-3 py-2 last:border-0 ${i === active ? "bg-paper" : ""}`}
            >
              <div className="line-clamp-2 text-sm leading-snug">{s.headline}</div>
              <div className="mt-0.5 text-xs text-muted">
                {s.topic && s.topic !== "Other" ? `${s.topic} · ` : ""}
                {s.source_count} {s.source_count === 1 ? "source" : "sources"}
                {s.has_x ? " · includes X" : ""}
              </div>
            </li>
          ))}
          {items.length > 0 && (
            <li className="bg-paper px-3 py-1.5 text-xs text-muted">↑↓ to move · Enter to open · Esc to close</li>
          )}
        </ul>
      )}
    </form>
  );
}
