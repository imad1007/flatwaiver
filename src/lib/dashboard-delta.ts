/**
 * Pure helpers for the dashboard KPI cards (timezone math lives in
 * src/lib/time.ts). No imports, so they can be unit
 * tested directly with `node --test --experimental-strip-types`.
 */

export type DeltaTone = "positive" | "negative" | "neutral";

export interface Delta {
  /** Badge text: "+20%", "−50%", "0%", "New" or "—". */
  label: string;
  tone: DeltaTone;
  /** Plain-language version for accessible names, e.g. "up 20%". */
  spoken: string;
}

const MINUS = "−"; // typographic minus for the badge text

/** Percentage change of `current` vs `previous`, rounded to a whole number. */
export function computeDelta(current: number, previous: number): Delta {
  if (previous === 0) {
    return current > 0
      ? { label: "New", tone: "positive", spoken: "new" }
      : { label: "—", tone: "neutral", spoken: "no activity in either period" };
  }
  const percent = Math.round(((current - previous) / previous) * 100);
  if (percent > 0) return { label: `+${percent}%`, tone: "positive", spoken: `up ${percent}%` };
  if (percent < 0) return { label: `${MINUS}${Math.abs(percent)}%`, tone: "negative", spoken: `down ${Math.abs(percent)}%` };
  return { label: "0%", tone: "neutral", spoken: "unchanged" };
}

