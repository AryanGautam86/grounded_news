// Top-of-home explainer: what makes this site different, plus live proof that
// ingestion is running.
import Link from "next/link";

import type { PipelineStatus } from "@/lib/api";
import TimeAgo from "./TimeAgo";

export default function IntroBand({ status }: { status: PipelineStatus | null }) {
  return (
    <section className="mb-7 overflow-hidden rounded-2xl border border-line bg-[var(--band)] px-6 py-6 md:px-8 md:py-7">
      <div className="flex flex-col gap-5 md:flex-row md:items-end md:justify-between">
        <div className="max-w-2xl">
          <h1 className="headline text-[1.9rem] font-semibold leading-tight md:text-[2.3rem]">
            AI news you can <span className="text-accent">verify</span>.
          </h1>
          <p className="mt-2 text-[0.98rem] leading-relaxed text-ink/75">
            Coverage from X and the web, merged into one story per event. Every summary line cites its
            sources, and is checked against them before it appears.{" "}
            <Link href="/about" className="whitespace-nowrap font-medium text-accent underline-offset-4 hover:underline">
              How it works →
            </Link>
          </p>
        </div>
        {status && (
          <dl className="grid shrink-0 grid-cols-3 gap-5 text-sm md:gap-7">
            <Stat label="Stories, 48 h" value={status.live_stories.toLocaleString("en-US")} />
            <Stat label="Sources" value={String(status.sources_total)} />
            <div>
              <dt className="text-xs text-muted">Updated</dt>
              <dd className="mt-0.5 flex items-center gap-1.5 font-semibold">
                <span className="live-dot inline-block h-2 w-2 rounded-full bg-[var(--ok)]" aria-hidden />
                {status.last_run ? <TimeAgo iso={status.last_run.finished_at} /> : "–"}
              </dd>
            </div>
          </dl>
        )}
      </div>
    </section>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <dt className="text-xs text-muted">{label}</dt>
      <dd className="mt-0.5 text-lg font-semibold tabular-nums leading-tight">{value}</dd>
    </div>
  );
}
