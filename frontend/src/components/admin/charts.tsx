"use client";

// Small dependency-free chart pieces for the admin dashboard.
// Rules (dataviz skill): single-series charts use one hue and no legend; bars are
// thin with 4px rounded data-ends on the baseline and 2px gaps; every mark has a
// hover tooltip; values are printed in ink, never in the series colour; status
// colours always come with an icon + label + number.
import { useState, type ReactNode } from "react";

export const SERIES = "#2370cd";          // validated single-series blue
export const STATUS = { good: "#0aac23", warning: "#fbb315", critical: "#dc3c3d" } as const;

export const fmtInt = (n: number | null | undefined) => (n == null ? "–" : Math.round(n).toLocaleString("en-US"));
export const fmtPct = (n: number | null | undefined) => (n == null ? "–" : `${(n * 100).toFixed(n < 0.1 ? 1 : 0)}%`);
export function fmtDuration(ms: number | null | undefined): string {
  if (ms == null) return "–";
  const s = Math.round(ms / 1000);
  if (s < 60) return `${s}s`;
  const m = Math.floor(s / 60);
  if (m < 60) return `${m}m ${s % 60}s`;
  return `${Math.floor(m / 60)}h ${m % 60}m`;
}

export function Card({ title, note, children, className = "" }: {
  title: string; note?: ReactNode; children: ReactNode; className?: string;
}) {
  return (
    <section className={`rounded-lg border border-line bg-card p-4 ${className}`}>
      <header className="mb-3 flex items-baseline justify-between gap-3">
        <h3 className="text-sm font-semibold">{title}</h3>
        {note && <span className="text-xs text-muted">{note}</span>}
      </header>
      {children}
    </section>
  );
}

export function StatTile({ label, value, sub }: { label: string; value: ReactNode; sub?: ReactNode }) {
  return (
    <div className="rounded-lg border border-line bg-card p-4">
      <div className="text-xs font-medium uppercase tracking-wide text-muted">{label}</div>
      <div className="mt-1 text-3xl font-semibold tabular-nums">{value}</div>
      {sub && <div className="mt-1 text-xs text-muted">{sub}</div>}
    </div>
  );
}

/** Vertical bars over time, one series. */
export function TimeBars({ data, label, bucket }: {
  data: { t: string; value: number }[]; label: string; bucket: "hour" | "day";
}) {
  const [hover, setHover] = useState<number | null>(null);
  if (!data.length) return <Empty />;
  const max = Math.max(...data.map((d) => d.value), 1);
  const fmt = (t: string) => {
    const d = new Date(t);
    return bucket === "hour"
      ? d.toLocaleString("en-GB", { hour: "2-digit", minute: "2-digit", day: "numeric", month: "short" })
      : d.toLocaleDateString("en-GB", { day: "numeric", month: "short" });
  };
  const h = hover !== null ? data[hover] : null;
  return (
    <div>
      <div className="mb-1 flex h-5 items-baseline justify-between text-xs text-muted">
        <span>{h ? <><span className="font-semibold text-ink">{fmtInt(h.value)}</span> {label} · {fmt(h.t)}</> : `max ${fmtInt(max)}`}</span>
      </div>
      <div className="relative flex h-36 items-end gap-[2px] border-b border-[var(--axis)]" role="img"
           aria-label={`${label} per ${bucket}`} onMouseLeave={() => setHover(null)}>
        {data.map((d, i) => (
          <div key={d.t} className="flex h-full flex-1 items-end" onMouseEnter={() => setHover(i)}
               title={`${fmt(d.t)}: ${fmtInt(d.value)} ${label}`}>
            <div className="w-full rounded-t-[4px] transition-opacity"
                 style={{ height: `${Math.max((d.value / max) * 100, d.value ? 2 : 0)}%`, background: SERIES,
                          opacity: hover === null || hover === i ? 1 : 0.45 }} />
          </div>
        ))}
      </div>
      <div className="mt-1 flex justify-between text-[0.68rem] text-muted">
        <span>{fmt(data[0].t)}</span><span>{fmt(data[data.length - 1].t)}</span>
      </div>
    </div>
  );
}

/** Ranked horizontal bars: label, bar, value. */
export function BarList({ rows, valueLabel = "", max: maxProp }: {
  rows: { name: ReactNode; value: number; sub?: ReactNode; key?: string }[]; valueLabel?: string; max?: number;
}) {
  if (!rows.length) return <Empty />;
  const max = maxProp ?? Math.max(...rows.map((r) => r.value), 1);
  return (
    <ul className="space-y-2">
      {rows.map((r, i) => (
        <li key={r.key ?? i} className="group" title={`${fmtInt(r.value)} ${valueLabel}`}>
          <div className="flex items-baseline justify-between gap-3 text-sm">
            <span className="min-w-0 truncate">{r.name}</span>
            <span className="shrink-0 tabular-nums text-ink">{fmtInt(r.value)}{r.sub && <span className="ml-1.5 text-xs text-muted">{r.sub}</span>}</span>
          </div>
          <div className="mt-1 h-1.5 w-full rounded-full bg-[var(--track)]">
            <div className="h-1.5 rounded-full transition-opacity group-hover:opacity-80"
                 style={{ width: `${Math.max((r.value / max) * 100, r.value ? 1.5 : 0)}%`, background: SERIES }} />
          </div>
        </li>
      ))}
    </ul>
  );
}

/** One bar split into parts that add up, with a labelled legend (identity never colour-alone). */
export function SplitBar({ parts }: { parts: { label: string; icon: string; value: number; color: string }[] }) {
  const total = parts.reduce((s, p) => s + p.value, 0);
  if (!total) return <Empty />;
  return (
    <div>
      <div className="flex h-4 w-full gap-[2px]" role="img"
           aria-label={parts.map((p) => `${p.label} ${p.value}`).join(", ")}>
        {parts.filter((p) => p.value > 0).map((p, i, arr) => (
          <div key={p.label} title={`${p.label}: ${p.value} (${fmtPct(p.value / total)})`}
               className={`${i === 0 ? "rounded-l-[4px]" : ""} ${i === arr.length - 1 ? "rounded-r-[4px]" : ""}`}
               style={{ width: `${(p.value / total) * 100}%`, background: p.color }} />
        ))}
      </div>
      <ul className="mt-3 grid gap-1.5 text-sm sm:grid-cols-3">
        {parts.map((p) => (
          <li key={p.label} className="flex items-center gap-2">
            <span className="inline-block h-2.5 w-2.5 rounded-sm" style={{ background: p.color }} aria-hidden />
            <span aria-hidden>{p.icon}</span>
            <span>{p.label}</span>
            <span className="ml-auto tabular-nums font-semibold">{p.value}</span>
            <span className="w-11 text-right tabular-nums text-xs text-muted">{fmtPct(p.value / total)}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

export function Empty({ text = "No data in this range yet." }: { text?: string }) {
  return <p className="py-4 text-center text-sm text-muted">{text}</p>;
}
