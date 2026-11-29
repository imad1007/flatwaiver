/**
 * Pure helpers for the dashboard KPI cards. No imports, so they can be unit
 * tested directly with `node --test --experimental-strip-types`.
 */

/** Cookie holding the browser's IANA timezone (written by TimezoneSync). */
export const TIMEZONE_COOKIE = "fw_tz";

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

/** True when `timeZone` is an IANA zone this runtime understands. */
export function isValidTimeZone(timeZone: string | undefined | null): timeZone is string {
  if (!timeZone || timeZone.length > 64) return false;
  try {
    new Intl.DateTimeFormat("en-US", { timeZone });
    return true;
  } catch {
    return false;
  }
}

/** Milliseconds `timeZone` is ahead of UTC at instant `at`. */
function zoneOffsetMs(at: Date, timeZone: string): number {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat("en-US", {
      timeZone,
      hourCycle: "h23",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
    })
      .formatToParts(at)
      .map((part) => [part.type, part.value]),
  );
  const asUtc = Date.UTC(+parts.year, +parts.month - 1, +parts.day, +parts.hour, +parts.minute, +parts.second);
  return asUtc - Math.floor(at.getTime() / 1000) * 1000;
}

/**
 * The UTC instant of local midnight in `timeZone`, `daysAgo` calendar days
 * before the local date of `now`. DST-safe (offset is re-read at the result).
 */
export function dayStartInZone(now: Date, timeZone: string, daysAgo = 0): Date {
  const [year, month, day] = new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  })
    .format(now)
    .split("-")
    .map(Number);
  const wallMidnight = Date.UTC(year, month - 1, day - daysAgo);
  let instant = wallMidnight - zoneOffsetMs(new Date(wallMidnight), timeZone);
  instant = wallMidnight - zoneOffsetMs(new Date(instant), timeZone);
  return new Date(instant);
}
