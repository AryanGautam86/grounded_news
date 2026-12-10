// Anonymous analytics client (FR-T1..T5).
// - visitor id: random UUID in localStorage; session id: new after 30 min idle
// - events are queued and sent in batches every 5 s, and on page hide via sendBeacon
// - time on site: a heartbeat every 15 s carries the milliseconds the tab was
//   actually visible since the last one, so background tabs don't count
// No names, emails, IPs or cookies.

type EventType =
  | "page_view" | "story_impression" | "story_open" | "source_click"
  | "citation_click" | "search" | "filter" | "scroll_depth" | "heartbeat";

type TrackEvent = {
  type: EventType;
  path?: string;
  story_id?: string;
  target_url?: string;
  meta?: Record<string, unknown>;
};

const SESSION_IDLE_MS = 30 * 60 * 1000;
const FLUSH_MS = 5000;
const HEARTBEAT_MS = 15000;
const ENDPOINT = "/api/events";

let queue: TrackEvent[] = [];
let started = false;
let visibleSince: number | null = null;
let visibleMs = 0;
const seenImpressions = new Set<string>();

function uuid(): string {
  return crypto.randomUUID?.() ?? "10000000-1000-4000-8000-100000000000".replace(/[018]/g, (c) =>
    (+c ^ (crypto.getRandomValues(new Uint8Array(1))[0] & (15 >> (+c / 4)))).toString(16));
}

function ids(): { visitor_id: string; session_id: string } {
  let visitor = localStorage.getItem("gn_vid");
  if (!visitor) localStorage.setItem("gn_vid", (visitor = uuid()));
  const now = Date.now();
  const last = Number(localStorage.getItem("gn_last") || 0);
  let session = localStorage.getItem("gn_sid");
  if (!session || now - last > SESSION_IDLE_MS) localStorage.setItem("gn_sid", (session = uuid()));
  localStorage.setItem("gn_last", String(now));
  return { visitor_id: visitor, session_id: session };
}

function context() {
  const ua = navigator.userAgent;
  const device = /Mobi|Android/i.test(ua) ? (window.innerWidth >= 768 ? "tablet" : "mobile") : "desktop";
  const browser = /Edg\//.test(ua) ? "Edge" : /OPR\//.test(ua) ? "Opera" : /Chrome\//.test(ua) ? "Chrome"
    : /Firefox\//.test(ua) ? "Firefox" : /Safari\//.test(ua) ? "Safari" : "Other";
  return {
    referrer: document.referrer && !document.referrer.startsWith(location.origin) ? document.referrer : null,
    landing_path: sessionStorage.getItem("gn_landing") ?? location.pathname,
    device,
    browser,
  };
}

function takeVisibleMs(): number {
  if (visibleSince !== null) {
    visibleMs += performance.now() - visibleSince;
    visibleSince = document.visibilityState === "visible" ? performance.now() : null;
  }
  const ms = Math.round(visibleMs);
  visibleMs = 0;
  return ms;
}

function flush(useBeacon = false) {
  if (!queue.length) return;
  const body = JSON.stringify({ ...ids(), context: context(), events: queue.splice(0, 50) });
  if (useBeacon && navigator.sendBeacon) {
    navigator.sendBeacon(ENDPOINT, new Blob([body], { type: "text/plain" }));
  } else {
    fetch(ENDPOINT, { method: "POST", body, keepalive: true, headers: { "content-type": "text/plain" } })
      .catch(() => {});
  }
}

export function track(event: TrackEvent) {
  if (typeof window === "undefined") return;
  queue.push({ path: location.pathname, ...event });
  if (queue.length >= 50) flush();
}

export function trackImpression(storyId: string) {
  if (seenImpressions.has(storyId)) return;
  seenImpressions.add(storyId);
  track({ type: "story_impression", story_id: storyId });
}

export function startTracking() {
  if (started || typeof window === "undefined") return;
  started = true;
  if (!sessionStorage.getItem("gn_landing")) sessionStorage.setItem("gn_landing", location.pathname);
  visibleSince = document.visibilityState === "visible" ? performance.now() : null;

  setInterval(() => {
    const ms = takeVisibleMs();
    if (ms > 0) track({ type: "heartbeat", meta: { ms } });
    flush();
  }, HEARTBEAT_MS);
  setInterval(() => flush(), FLUSH_MS);

  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "hidden") {
      const ms = takeVisibleMs();
      if (ms > 0) track({ type: "heartbeat", meta: { ms } });
      flush(true);
    } else {
      visibleSince = performance.now();
    }
  });
  window.addEventListener("pagehide", () => {
    const ms = takeVisibleMs();
    if (ms > 0) track({ type: "heartbeat", meta: { ms } });
    flush(true);
  });
}
