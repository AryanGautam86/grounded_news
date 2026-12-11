import type { Status } from "@/lib/api";

const LABEL: Record<Status, { text: string; short: string; title: string; cls: string }> = {
  verified: {
    text: "Source-checked",
    short: "Checked",
    title: "Every name and number in this summary appears in the source it cites.",
    cls: "bg-[var(--ok-bg)] text-[var(--ok)]",
  },
  repaired: {
    text: "Checked after a fix",
    short: "Checked",
    title: "The first draft failed a check; the model was told exactly what was wrong and the fixed version passed.",
    cls: "bg-[var(--warn-bg)] text-[var(--warn)]",
  },
  unverified: {
    text: "Headline only",
    short: "Headline only",
    title: "The summary failed the source check twice, so only the original headline is shown.",
    cls: "bg-[var(--idle-bg)] text-[var(--idle)]",
  },
  pending: {
    text: "Single source",
    short: "Single source",
    title: "Only one outlet has reported this so far. It will be summarised once more coverage arrives.",
    cls: "bg-[var(--idle-bg)] text-[var(--idle)]",
  },
};

export default function StatusBadge({ status, compact = false }: { status: Status; compact?: boolean }) {
  const l = LABEL[status] ?? LABEL.pending;
  return (
    <span title={l.title} className={`inline-flex items-center gap-1 whitespace-nowrap rounded-full px-2 py-0.5 text-[0.7rem] font-medium ${l.cls}`}>
      {(status === "verified" || status === "repaired") && <span aria-hidden>✓</span>}
      {compact ? l.short : l.text}
    </span>
  );
}
