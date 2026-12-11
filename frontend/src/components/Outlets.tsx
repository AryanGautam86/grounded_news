// Outlet "monograms": small round initials badges that stand in for logos.
// Drawn locally (no favicon requests to third parties), colour picked from the
// outlet name so the same outlet always looks the same.

const PALETTE = ["#b4441f", "#1f6f50", "#2a5bd7", "#7a4fb5", "#8a5a00", "#0f7a8a", "#a63b5c", "#4d5b2a"];

export function isXOutlet(outlet: string) {
  return outlet.endsWith(" on X");
}

export function xHandle(outlet: string) {
  return outlet.replace(/ on X$/, "");
}

function hue(name: string) {
  let h = 0;
  for (const ch of name) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return PALETTE[h % PALETTE.length];
}

function initials(name: string) {
  const clean = name.replace(/^@/, "").replace(/ on X$/, "").replace(/\.(com|org|net|ai|io|co)$/i, "");
  const words = clean.split(/[\s\-_.]+/).filter(Boolean);
  if (words.length >= 2) return (words[0][0] + words[1][0]).toUpperCase();
  return clean.slice(0, 2).toUpperCase();
}

export function Monogram({ name, size = 22, single }: { name: string; size?: number; single?: boolean }) {
  const x = isXOutlet(name);
  // Two letters need room: below 24px (and in overlapping stacks) show one.
  const letters = single || size < 24 ? initials(name).slice(0, 1) : initials(name);
  return (
    <span
      title={name}
      aria-hidden
      className="inline-flex shrink-0 items-center justify-center rounded-full font-semibold leading-none ring-2 ring-[var(--card)]"
      style={{
        width: size, height: size, fontSize: size * (letters.length === 1 ? 0.5 : 0.4),
        background: x ? "var(--x)" : hue(name),
        color: x ? "var(--card)" : "#fff",
      }}
    >
      {x ? "X" : letters}
    </span>
  );
}

/** Overlapping monograms for the first few outlets, plus a count. */
export function OutletStack({ outlets, total, max = 4, size = 22 }: {
  outlets: string[]; total: number; max?: number; size?: number;
}) {
  const shown = outlets.slice(0, max);
  return (
    <span className="flex items-center gap-2">
      <span className="flex -space-x-1">
        {shown.map((o) => <Monogram key={o} name={o} size={size} single />)}
      </span>
      <span className="whitespace-nowrap text-xs text-muted">
        <span className="font-semibold text-ink">{total}</span> {total === 1 ? "outlet" : "outlets"}
      </span>
    </span>
  );
}
