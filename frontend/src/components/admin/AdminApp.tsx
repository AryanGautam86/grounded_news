"use client";

// Operator dashboard. Login with the admin password, or open /admin?key=<share key>
// (the reviewer link). The signed token is kept in localStorage for 7 days and
// sent as a bearer header; data refreshes every 60 s.
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useState } from "react";

import { formatAgo } from "@/components/TimeAgo";
import {
  BarList, Card, Empty, SplitBar, StatTile, STATUS, TimeBars, fmtDuration, fmtInt, fmtPct,
} from "./charts";

type Range = "24h" | "7d" | "30d";
type Row = Record<string, unknown>;
type Overview = {
  users: { visitors: number; sessions: number; new_visitors: number; returning_visitors: number; page_views: number };
  engagement: { sessions: number; median_active_ms: number; mean_active_ms: number; pages_per_session: string; bounce_rate: string };
  live: { active_now: number };
  series: { t: string; visitors: number; sessions: number; active_ms: number }[];
  clicks: { story_opens: number; source_clicks: number; citation_clicks: number; impressions: number };
  top_stories: { story_id: string; headline: string; opens: number; impressions: number; source_clicks: number; citation_clicks: number; ctr: number | null }[];
  top_outlets: { outlet: string; clicks: number }[];
  scroll_depth: { depth: number; sessions: number }[];
  searches: { query: string; n: number }[];
  filters: { topic: string; n: number }[];
  pages: { path: string; views: number }[];
  referrers: { name: string; sessions: number }[];
  devices: { name: string; sessions: number }[];
  browsers: { name: string; sessions: number }[];
  countries: { name: string; sessions: number }[];
};
type Pipeline = {
  totals: Row & {
    runs: number; ok: number; partial: number; failed: number; new_articles: number; new_stories: number;
    updated_stories: number; llm_calls: number; llm_tokens: number; avg_duration_s: number;
    check_pass: number; check_repaired: number; check_fallback: number; avg_llm_ms_per_call: number | null;
    checker: { summaries: number; first_pass_rate: number | null };
  };
  freshness: { max_gap_s: number; median_gap_s: number; gaps_over_15m: number };
  last_run: { id: number; status: string; finished_at: string; age_s: number; trigger: string } | null;
  runs: { id: number; trigger: string; status: string; started_at: string; duration_s: number; fetched: number;
          new_articles: number; new_stories: number; updated_stories: number; llm_calls: number;
          check_pass: number; check_repaired: number; check_fallback: number; errors: number }[];
  series: { t: string; runs: number; new_articles: number }[];
  sources: { kind: string; name: string; handle_or_url: string; last_success_at: string | null;
             last_error: string | null; last_error_at: string | null; last_item_count: number; since_success_s: number | null }[];
  dedupe: { articles: number; stories: number; articles_per_story: number | null };
};
type RecentEvent = { created_at: string; type: string; path: string | null; target_url: string | null;
                     meta: Row; headline: string | null; visitor: string; country: string | null; device: string | null };

const TOKEN_KEY = "gn_admin_token";

async function api<T>(path: string, token: string): Promise<T> {
  const res = await fetch(path, { headers: { Authorization: `Bearer ${token}` }, cache: "no-store" });
  if (res.status === 401) throw new Error("unauthorized");
  if (!res.ok) throw new Error(`${path} -> ${res.status}`);
  return res.json();
}

export default function AdminApp() {
  const params = useSearchParams();
  const router = useRouter();
  const [token, setToken] = useState<string | null>(null);
  const [ready, setReady] = useState(false);
  const [error, setError] = useState("");

  // Restore the token, or exchange a reviewer share key from the URL for one.
  useEffect(() => {
    const key = params.get("key");
    const saved = localStorage.getItem(TOKEN_KEY);
    if (key) {
      fetch("/api/admin/login", { method: "POST", headers: { "content-type": "application/json" },
                                  body: JSON.stringify({ key }) })
        .then((r) => (r.ok ? r.json() : Promise.reject(new Error("Invalid share link"))))
        .then((d) => { localStorage.setItem(TOKEN_KEY, d.token); setToken(d.token); router.replace("/admin"); })
        .catch((e) => setError(e.message))
        .finally(() => setReady(true));
    } else {
      setToken(saved);
      setReady(true);
    }
  }, [params, router]);

  if (!ready) return <p className="text-muted">Loading…</p>;
  if (!token) return <Login error={error} onToken={(t) => { localStorage.setItem(TOKEN_KEY, t); setToken(t); }} />;
  return <Dashboard token={token} onLogout={() => { localStorage.removeItem(TOKEN_KEY); setToken(null); }} />;
}

function Login({ onToken, error: initial }: { onToken: (t: string) => void; error: string }) {
  const [password, setPassword] = useState("");
  const [error, setError] = useState(initial);
  return (
    <form className="mx-auto mt-10 max-w-sm rounded-lg border border-line bg-card p-6"
          onSubmit={async (e) => {
            e.preventDefault();
            const r = await fetch("/api/admin/login", { method: "POST", headers: { "content-type": "application/json" },
                                                        body: JSON.stringify({ password }) });
            if (r.ok) onToken((await r.json()).token);
            else setError("Wrong password.");
          }}>
      <h1 className="headline text-2xl font-semibold">Admin dashboard</h1>
      <p className="mt-1 text-sm text-muted">Site usage and pipeline health.</p>
      <input type="password" value={password} onChange={(e) => setPassword(e.target.value)} placeholder="Password"
             aria-label="Password" autoFocus
             className="mt-4 w-full rounded-md border border-line px-3 py-2 outline-none focus:border-ink/50" />
      {error && <p className="mt-2 text-sm text-[#b42318]">{error}</p>}
      <button className="mt-4 w-full rounded-md bg-ink py-2 font-medium text-paper hover:bg-ink/90">Sign in</button>
    </form>
  );
}

function Dashboard({ token, onLogout }: { token: string; onLogout: () => void }) {
  const [range, setRange] = useState<Range>("24h");
  const [overview, setOverview] = useState<Overview | null>(null);
  const [pipeline, setPipeline] = useState<Pipeline | null>(null);
  const [events, setEvents] = useState<RecentEvent[]>([]);
  const [updated, setUpdated] = useState<number | null>(null);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    try {
      const [o, p, e] = await Promise.all([
        api<Overview>(`/api/admin/overview?range=${range}`, token),
        api<Pipeline>(`/api/admin/pipeline?range=${range}`, token),
        api<{ events: RecentEvent[] }>("/api/admin/events/recent", token),
      ]);
      setOverview(o); setPipeline(p); setEvents(e.events); setUpdated(Date.now()); setError("");
    } catch (err) {
      if ((err as Error).message === "unauthorized") onLogout();
      else setError("Could not load data. Retrying in 60 s.");
    }
  }, [range, token, onLogout]);

  useEffect(() => {
    load();
    const t = setInterval(load, 60_000);
    return () => clearInterval(t);
  }, [load]);

  const bucket = range === "24h" ? "hour" : "day";
  const rangeLabel = { "24h": "last 24 hours", "7d": "last 7 days", "30d": "last 30 days" }[range];

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="headline text-3xl font-semibold">Admin dashboard</h1>
          <p className="text-sm text-muted">
            {rangeLabel} · {updated ? `refreshed ${formatAgo(new Date(updated).toISOString(), Date.now())}` : "loading"} ·
            auto-refresh 60 s · <button onClick={onLogout} className="underline hover:text-ink">sign out</button>
          </p>
        </div>
        <div className="flex rounded-md border border-line bg-card p-0.5 text-sm" role="tablist" aria-label="Time range">
          {(["24h", "7d", "30d"] as Range[]).map((r) => (
            <button key={r} role="tab" aria-selected={range === r} onClick={() => setRange(r)}
                    className={`rounded px-3 py-1 ${range === r ? "bg-ink text-paper" : "text-muted hover:text-ink"}`}>
              {r}
            </button>
          ))}
        </div>
      </div>
      {error && <p className="rounded-md bg-[#fdecea] p-3 text-sm text-[#b42318]">{error}</p>}
      {overview && <Audience o={overview} bucket={bucket} />}
      {overview && <Content o={overview} />}
      {pipeline && <PipelineSection p={pipeline} bucket={bucket} />}
      <LiveEvents events={events} />
    </div>
  );
}

function Section({ title, sub, children }: { title: string; sub?: string; children: React.ReactNode }) {
  return (
    <section>
      <h2 className="mb-1 text-lg font-semibold">{title}</h2>
      {sub && <p className="mb-3 text-sm text-muted">{sub}</p>}
      <div className="space-y-4">{children}</div>
    </section>
  );
}

function Audience({ o, bucket }: { o: Overview; bucket: "hour" | "day" }) {
  const e = o.engagement;
  return (
    <Section title="Audience" sub="Anonymous visitors (random browser ID), sessions end after 30 min idle. Time counts only while the tab is visible.">
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <StatTile label="Unique visitors" value={fmtInt(o.users.visitors)}
                  sub={`${fmtInt(o.users.new_visitors)} new · ${fmtInt(o.users.returning_visitors)} returning`} />
        <StatTile label="Sessions" value={fmtInt(o.users.sessions)} sub={`${fmtInt(o.users.page_views)} page views`} />
        <StatTile label="Median time on site" value={fmtDuration(e.median_active_ms)}
                  sub={`mean ${fmtDuration(e.mean_active_ms)} · n = ${e.sessions} sessions`} />
        <StatTile label="Active now" value={fmtInt(o.live.active_now)} sub="seen in the last 5 min" />
      </div>
      <div className="grid gap-4 md:grid-cols-3">
        <Card title={`Visitors per ${bucket}`} className="md:col-span-2">
          <TimeBars data={o.series.map((s) => ({ t: s.t, value: s.visitors }))} label="visitors" bucket={bucket} />
        </Card>
        <Card title="Engagement">
          <dl className="space-y-2 text-sm">
            {[
              ["Pages per session", Number(e.pages_per_session).toFixed(2)],
              ["Bounce rate", fmtPct(Number(e.bounce_rate))],
              ["Story opens", fmtInt(o.clicks.story_opens)],
              ["Source clicks (outbound)", fmtInt(o.clicks.source_clicks)],
              ["Citation clicks", fmtInt(o.clicks.citation_clicks)],
              ["Open rate (opens ÷ impressions)", o.clicks.impressions ? fmtPct(o.clicks.story_opens / o.clicks.impressions) : "–"],
            ].map(([k, v]) => (
              <div key={k} className="flex justify-between gap-3 border-b border-line pb-1.5 last:border-0">
                <dt className="text-muted">{k}</dt><dd className="tabular-nums font-medium">{v}</dd>
              </div>
            ))}
          </dl>
          <p className="mt-2 text-xs text-muted">Bounce = one page and under 10 s.</p>
        </Card>
      </div>
      <div className="grid gap-4 md:grid-cols-3">
        <Card title="Referrers"><BarList rows={o.referrers.map((r) => ({ name: r.name, value: r.sessions }))} valueLabel="sessions" /></Card>
        <Card title="Countries"><BarList rows={o.countries.map((r) => ({ name: r.name, value: r.sessions }))} valueLabel="sessions" /></Card>
        <Card title="Devices and browsers">
          <BarList rows={[...o.devices, ...o.browsers.map((b) => ({ ...b, name: `${b.name}` }))]
            .map((r, i) => ({ key: `${i}`, name: r.name, value: r.sessions }))} valueLabel="sessions" />
        </Card>
      </div>
    </Section>
  );
}

function Content({ o }: { o: Overview }) {
  return (
    <Section title="What readers clicked">
      <Card title="Top stories" note="opens · open rate · outbound source clicks">
        {o.top_stories.length ? (
          <BarList rows={o.top_stories.map((s) => ({
            key: s.story_id, value: s.opens,
            name: <Link href={`/story/${s.story_id}`} className="hover:underline">{s.headline}</Link>,
            sub: `${s.ctr != null ? fmtPct(s.ctr) : "–"} · ${s.source_clicks} out`,
          }))} valueLabel="opens" />
        ) : <Empty />}
      </Card>
      <div className="grid gap-4 md:grid-cols-3">
        <Card title="Outlets readers clicked through to">
          <BarList rows={o.top_outlets.map((r) => ({ name: r.outlet ?? "unknown", value: r.clicks }))} valueLabel="clicks" />
        </Card>
        <Card title="How far readers scrolled" note="sessions reaching each depth">
          <BarList rows={o.scroll_depth.map((r) => ({ name: `${r.depth}% of page`, value: r.sessions }))} valueLabel="sessions" />
        </Card>
        <Card title="Searches and topic filters">
          <BarList rows={[...o.searches.map((s) => ({ name: `“${s.query}”`, value: s.n })),
                          ...o.filters.map((f) => ({ name: `Topic: ${f.topic}`, value: f.n }))]} valueLabel="uses" />
        </Card>
      </div>
    </Section>
  );
}

function PipelineSection({ p, bucket }: { p: Pipeline; bucket: "hour" | "day" }) {
  const t = p.totals;
  const last = p.last_run;
  const stale = last ? last.age_s > 15 * 60 : true;
  return (
    <Section title="News pipeline" sub="Ingestion runs every 10 minutes on GitHub Actions. Freshness is the gap between successful runs; the target is under 15 minutes.">
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <StatTile label="Last update"
                  value={<span className={stale ? "text-[#b42318]" : ""}>{last ? fmtDuration(last.age_s * 1000) : "–"}</span>}
                  sub={last ? `${stale ? "⚠ over 15 min · " : "✓ "}run #${last.id} · ${last.status}` : "no runs yet"} />
        <StatTile label="Runs" value={fmtInt(t.runs)}
                  sub={`${t.ok} ok · ${t.partial} partial · ${t.failed} failed · avg ${t.avg_duration_s}s`} />
        <StatTile label="Longest gap between runs" value={fmtDuration(p.freshness.max_gap_s * 1000)}
                  sub={`median ${fmtDuration(p.freshness.median_gap_s * 1000)} · ${p.freshness.gaps_over_15m} gaps over 15 min`} />
        <StatTile label="Duplicates merged" value={p.dedupe.articles_per_story?.toFixed(2) ?? "–"}
                  sub={`articles per story · ${fmtInt(p.dedupe.articles)} → ${fmtInt(p.dedupe.stories)}`} />
      </div>
      <div className="grid gap-4 md:grid-cols-3">
        <Card title="Summary checks" note={`n = ${t.checker.summaries} summaries`} className="md:col-span-2">
          <SplitBar parts={[
            { label: "Passed first time", icon: "✓", value: t.check_pass, color: STATUS.good },
            { label: "Passed after a fix", icon: "↻", value: t.check_repaired, color: STATUS.warning },
            { label: "Headline only", icon: "✕", value: t.check_fallback, color: STATUS.critical },
          ]} />
          <p className="mt-3 text-xs text-muted">
            {fmtInt(t.llm_calls)} model calls · {fmtInt(t.llm_tokens)} tokens ·{" "}
            {t.avg_llm_ms_per_call ? `${(t.avg_llm_ms_per_call / 1000).toFixed(1)} s per call` : "–"}
          </p>
        </Card>
        <Card title={`New articles per ${bucket}`}>
          <TimeBars data={p.series.map((s) => ({ t: s.t, value: s.new_articles ?? 0 }))} label="new articles" bucket={bucket} />
        </Card>
      </div>
      <Card title="Sources" note="X accounts rotate: about half are fetched each run">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="text-left text-xs text-muted">
              <tr><th className="py-1.5 pr-3">Source</th><th className="pr-3">Type</th><th className="pr-3">Last success</th>
                  <th className="pr-3 text-right">Items</th><th>Last error</th></tr>
            </thead>
            <tbody>
              {p.sources.map((s) => {
                const ok = s.since_success_s != null && s.since_success_s < 45 * 60;
                return (
                  <tr key={`${s.kind}:${s.handle_or_url}`} className="border-t border-line align-top">
                    <td className="py-1.5 pr-3">
                      <span aria-hidden style={{ color: ok ? STATUS.good : STATUS.critical }}>●</span>{" "}
                      <span className="sr-only">{ok ? "healthy" : "stale"}</span>{s.name}
                    </td>
                    <td className="pr-3 text-muted">{s.kind}</td>
                    <td className="pr-3 tabular-nums">{s.since_success_s != null ? `${fmtDuration(s.since_success_s * 1000)} ago` : "never"}</td>
                    <td className="pr-3 text-right tabular-nums">{s.last_item_count}</td>
                    <td className="max-w-xs truncate text-xs text-muted" title={s.last_error ?? ""}>{s.last_error ?? "–"}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </Card>
      <Card title="Recent runs">
        <div className="overflow-x-auto">
          <table className="w-full text-sm tabular-nums">
            <thead className="text-left text-xs text-muted">
              <tr>{["Run", "Started", "Trigger", "Status", "Time", "Fetched", "New", "New stories", "Grew", "✓ / ↻ / ✕", "Errors"]
                .map((h) => <th key={h} className="py-1.5 pr-3 font-medium">{h}</th>)}</tr>
            </thead>
            <tbody>
              {p.runs.map((r) => (
                <tr key={r.id} className="border-t border-line">
                  <td className="py-1.5 pr-3">#{r.id}</td>
                  <td className="pr-3">{new Date(r.started_at).toLocaleString("en-GB", { hour: "2-digit", minute: "2-digit", day: "numeric", month: "short" })}</td>
                  <td className="pr-3 text-muted">{r.trigger}</td>
                  <td className="pr-3">{r.status === "ok" ? "✓ ok" : r.status === "partial" ? "◐ partial" : r.status === "failed" ? "✕ failed" : r.status}</td>
                  <td className="pr-3">{r.duration_s != null ? `${r.duration_s}s` : "…"}</td>
                  <td className="pr-3">{r.fetched}</td><td className="pr-3">{r.new_articles}</td>
                  <td className="pr-3">{r.new_stories}</td><td className="pr-3">{r.updated_stories}</td>
                  <td className="pr-3">{r.check_pass} / {r.check_repaired} / {r.check_fallback}</td>
                  <td className="pr-3">{r.errors}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="mt-2 text-xs text-muted">“Partial” means at least one source failed that run; the others still went through.</p>
      </Card>
    </Section>
  );
}

function LiveEvents({ events }: { events: RecentEvent[] }) {
  const describe = (e: RecentEvent) => {
    const m = e.meta ?? {};
    switch (e.type) {
      case "story_open": return `opened “${e.headline ?? "a story"}”`;
      case "source_click": return `clicked through to ${String(m.outlet ?? "a source")}${e.headline ? ` from “${e.headline}”` : ""}`;
      case "citation_click": return `checked citation [${String(m.citation)}] on “${e.headline ?? "a story"}”`;
      case "story_impression": return `saw “${e.headline ?? "a story"}”`;
      case "search": return `searched “${String(m.q ?? "")}”`;
      case "filter": return `filtered by ${String(m.topic)}`;
      case "scroll_depth": return `scrolled ${String(m.depth)}% of ${e.path}`;
      case "page_view": return `viewed ${e.path}`;
      default: return e.type;
    }
  };
  return (
    <Section title="Live activity" sub="The last 50 events (heartbeats hidden), newest first.">
      <Card title="Events">
        {events.length ? (
          <ul className="max-h-96 divide-y divide-line overflow-y-auto text-sm">
            {events.map((e, i) => (
              <li key={i} className="flex gap-3 py-1.5">
                <span className="w-20 shrink-0 text-xs text-muted">{formatAgo(e.created_at, Date.now())}</span>
                <span className="w-24 shrink-0 font-mono text-xs text-muted">{e.visitor}{e.country ? ` · ${e.country}` : ""}</span>
                <span className="min-w-0">{describe(e)}</span>
              </li>
            ))}
          </ul>
        ) : <Empty text="No reader activity yet." />}
      </Card>
    </Section>
  );
}
