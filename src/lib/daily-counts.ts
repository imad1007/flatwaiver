/**
 * Pure helper for the dashboard activity chart. No imports, so it can be unit
 * tested directly with `node --test --experimental-strip-types`.
 */

export interface DayCount {
  /** Local calendar date in the chart's timezone (yyyy-mm-dd). */
  date: string;
  count: number;
}

function localDateKey(at: Date, timeZone: string): string {
  // en-CA formats as yyyy-mm-dd.
  return new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).format(at);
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
