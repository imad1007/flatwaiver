/**
 * Pure helper for the dashboard activity chart. No imports, so it can be unit
 * tested directly with `node --test --experimental-strip-types`.
 */

export interface DayCount {
  /** Local calendar date in the chart's timezone (yyyy-mm-dd). */
  date: string;
  count: number;
}

export type Granularity = "day" | "week" | "month";

/** Local calendar date (yyyy-mm-dd) of `at` in `timeZone`. */
export function localDateKey(at: Date, timeZone: string): string {
  // en-CA formats as yyyy-mm-dd.
  return new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).format(at);
}

const DAY_MS = 86_400_000;
const ymdToUtc = (ymd: string) => {
  const [y, m, d] = ymd.split("-").map(Number);
  return Date.UTC(y, m - 1, d);
};
const utcToYmd = (ms: number) => new Date(ms).toISOString().slice(0, 10);

/** Whole calendar days from `earlier` to `later` (both yyyy-mm-dd). */
export function daysBetween(earlier: string, later: string): number {
  return Math.round((ymdToUtc(later) - ymdToUtc(earlier)) / DAY_MS);
}

/**
 * Start dates of the last `count` buckets, oldest first, ending with the
 * bucket that contains today (local date in `timeZone`). Weeks start on
 * Monday; months on the 1st. `daysAgo` is the bucket start's distance from
 * today in calendar days, ready for `dayStartInZone(now, timeZone, daysAgo)`.
 */
export function bucketStarts(
  now: Date,
  timeZone: string,
  granularity: Granularity,
  count: number,
): { date: string; daysAgo: number }[] {
  const today = localDateKey(now, timeZone);
  const todayMs = ymdToUtc(today);
  let current: number;
  if (granularity === "day") current = todayMs;
  else if (granularity === "week") current = todayMs - ((new Date(todayMs).getUTCDay() + 6) % 7) * DAY_MS;
  else current = Date.UTC(new Date(todayMs).getUTCFullYear(), new Date(todayMs).getUTCMonth(), 1);

  const starts: number[] = [];
  for (let i = count - 1; i >= 0; i--) {
    if (granularity === "day") starts.push(current - i * DAY_MS);
    else if (granularity === "week") starts.push(current - i * 7 * DAY_MS);
    else {
      const c = new Date(current);
      starts.push(Date.UTC(c.getUTCFullYear(), c.getUTCMonth() - i, 1));
    }
  }
  return starts.map((ms) => ({ date: utcToYmd(ms), daysAgo: Math.round((todayMs - ms) / DAY_MS) }));
}

/**
 * One entry per local calendar day for the `days` days ending today (oldest
 * first), with zero for days that have no timestamps. Timestamps outside the
 * window are ignored.
 */
export function fillDailyCounts(
  timestamps: readonly string[],
  now: Date,
  timeZone: string,
  days = 30,
): DayCount[] {
  const [year, month, day] = localDateKey(now, timeZone).split("-").map(Number);
  const series: DayCount[] = Array.from({ length: days }, (_, index) => ({
    // Calendar arithmetic on a UTC date; only the y-m-d label is used.
    date: new Date(Date.UTC(year, month - 1, day - (days - 1 - index))).toISOString().slice(0, 10),
    count: 0,
  }));
  const byDate = new Map(series.map((entry) => [entry.date, entry]));
  for (const timestamp of timestamps) {
    const at = new Date(timestamp);
    if (Number.isNaN(at.getTime())) continue;
    const entry = byDate.get(localDateKey(at, timeZone));
    if (entry) entry.count += 1;
  }
  return series;
}
