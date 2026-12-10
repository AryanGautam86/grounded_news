// "Updated 4 min ago": proof on every page that ingestion is running (FR-R2).
import { getStatus } from "@/lib/api";
import TimeAgo from "./TimeAgo";

export default async function LiveStatus() {
  let status;
  try {
    status = await getStatus();
  } catch {
    return <span className="text-muted">Status unavailable</span>;
  }
  const last = status.last_run;
  return (
    <span className="flex items-center gap-2 text-muted" title={`${status.live_stories} stories from the last 48 hours`}>
      <span className="live-dot inline-block h-2 w-2 rounded-full bg-[var(--ok)]" aria-hidden />
      {last ? <TimeAgo iso={last.finished_at} prefix="Updated " /> : "Waiting for first update"}
    </span>
  );
}
