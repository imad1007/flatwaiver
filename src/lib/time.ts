/**
 * Business-timezone helpers: the one place that turns UTC instants into
 * local days and local display text. Pure and client-safe (no imports), so
 * client components can use it and it can be unit tested directly with
 * `node --test --experimental-strip-types`.
 *
 * Storage never changes: timestamps are timestamptz (UTC instants). The org's
 * IANA zone only decides where a "day" starts and how a time is displayed.
 * The org zone itself is loaded server-side by `getOrgTimezone`
 * (src/lib/org-timezone.ts).
 */

export const DEFAULT_TIME_ZONE = "UTC";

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

/** `timeZone` when valid, otherwise UTC. */
export function normalizeTimeZone(timeZone: string | undefined | null): string {
  return isValidTimeZone(timeZone) ? timeZone : DEFAULT_TIME_ZONE;
}

/** The runtime's own zone (the viewer's, in a browser), or undefined if unknown. */
export function browserTimeZone(): string | undefined {
  try {
    const zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
    return isValidTimeZone(zone) ? zone : undefined;
  } catch {
    return undefined;
  }
}

const toDate = (value: Date | string | number) => (value instanceof Date ? value : new Date(value));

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

/** Local calendar date (yyyy-mm-dd) of `date` in `timeZone`. */
export function dayKeyInTz(date: Date | string | number, timeZone: string): string {
  // en-CA formats as yyyy-mm-dd.
  return new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).format(toDate(date));
}

/**
 * The UTC instant of local midnight in `timeZone`, `daysAgo` calendar days
 * before the local date of `now` (negative = future). DST-safe: 23- and
 * 25-hour days come out right, and where clocks jump forward AT midnight
 * (e.g. America/Santiago, America/Havana) the day starts at the first instant
 * that is actually on that local date (01:00), never the previous evening.
 */
export function dayStartInZone(now: Date, timeZone: string, daysAgo = 0): Date {
  const [year, month, day] = dayKeyInTz(now, timeZone).split("-").map(Number);
  const wallMidnight = Date.UTC(year, month - 1, day - daysAgo);
  const target = new Date(wallMidnight).toISOString().slice(0, 10);
  // Midnight read with the offset in force just before and just after it.
  const first = wallMidnight - zoneOffsetMs(new Date(wallMidnight), timeZone);
  const second = wallMidnight - zoneOffsetMs(new Date(first), timeZone);
  const onTarget = [first, second].filter((ms) => dayKeyInTz(ms, timeZone) === target);
  return new Date(onTarget.length ? Math.min(...onTarget) : Math.max(first, second));
}

/** UTC instant of local midnight that starts the day containing `date`. */
export function startOfDayInTz(date: Date | string | number, timeZone: string): Date {
  return dayStartInZone(toDate(date), timeZone, 0);
}

/** "Nov 30, 2026" in `timeZone`. */
export function formatDate(date: Date | string | number, timeZone: string): string {
  const at = toDate(date);
  if (Number.isNaN(at.getTime())) return "—";
  return at.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone });
}

/** "7:41 AM" in `timeZone`. */
export function formatTime(date: Date | string | number, timeZone: string): string {
  const at = toDate(date);
  if (Number.isNaN(at.getTime())) return "—";
  return at.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit", timeZone });
}

/** Short zone name at `date`: "EST", "PDT", or "GMT+1" where no abbreviation exists. */
export function zoneAbbreviation(date: Date | string | number, timeZone: string): string {
  const part = new Intl.DateTimeFormat("en-US", { timeZone, timeZoneName: "short" })
    .formatToParts(toDate(date))
    .find((p) => p.type === "timeZoneName");
  return part?.value ?? timeZone;
}

/** "Nov 30, 2026 · 7:41 AM EST" in `timeZone`. */
export function formatDateTime(date: Date | string | number, timeZone: string): string {
  const at = toDate(date);
  if (Number.isNaN(at.getTime())) return "—";
  const time = at.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit", timeZone });
  return `${formatDate(at, timeZone)} · ${time} ${zoneAbbreviation(at, timeZone)}`;
}

/** Spreadsheet-friendly local wall time: "2026-11-29 18:00:00" in `timeZone`. */
export function formatLocalTimestamp(date: Date | string | number, timeZone: string): string {
  const at = toDate(date);
  if (Number.isNaN(at.getTime())) return "";
  const time = new Intl.DateTimeFormat("en-GB", {
    timeZone,
    hourCycle: "h23",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  }).format(at);
  return `${dayKeyInTz(at, timeZone)} ${time}`;
}

/**
 * Evidence-grade timestamp: business-local time plus the exact UTC time,
 * e.g. "Nov 30, 2026 · 7:41 AM EST (12:41:44 UTC)". The UTC part is always
 * present so the evidence never depends on the display zone.
 */
export function formatEvidenceDateTime(date: Date | string | number, timeZone: string): string {
  const at = toDate(date);
  if (Number.isNaN(at.getTime())) return String(date);
  const utc = at.toISOString().slice(11, 19);
  if (timeZone === DEFAULT_TIME_ZONE) {
    return `${formatDate(at, "UTC")} · ${utc} UTC`;
  }
  return `${formatDateTime(at, timeZone)} (${utc} UTC)`;
}

/** "UTC−05:00" / "UTC+05:30" / "UTC+00:00" for `timeZone` at `at`. */
export function utcOffsetLabel(timeZone: string, at: Date = new Date()): string {
  const minutes = Math.round(zoneOffsetMs(at, timeZone) / 60_000);
  const sign = minutes < 0 ? "−" : "+";
  const abs = Math.abs(minutes);
  return `UTC${sign}${String(Math.floor(abs / 60)).padStart(2, "0")}:${String(abs % 60).padStart(2, "0")}`;
}

export interface TimeZoneOption {
  value: string;
  /** "America/New_York (UTC−05:00)" */
  label: string;
}

export interface TimeZoneGroup {
  region: string;
  zones: TimeZoneOption[];
}

/** All IANA zones this runtime knows, grouped by region, with their current UTC offset. */
export function timeZoneGroups(at: Date = new Date()): TimeZoneGroup[] {
  let zones: string[] = [];
  try {
    zones = Intl.supportedValuesOf("timeZone");
  } catch {
    zones = [];
  }
  const all = Array.from(new Set([DEFAULT_TIME_ZONE, ...zones])).filter(isValidTimeZone);
  const groups = new Map<string, TimeZoneOption[]>();
  for (const zone of all) {
    const region = zone.includes("/") ? zone.slice(0, zone.indexOf("/")) : "Other";
    const list = groups.get(region) ?? [];
    list.push({ value: zone, label: `${zone} (${utcOffsetLabel(zone, at)})` });
    groups.set(region, list);
  }
  return Array.from(groups, ([region, list]) => ({
    region,
    zones: list.sort((a, b) => a.value.localeCompare(b.value)),
  })).sort((a, b) => (a.region === "Other" ? 1 : b.region === "Other" ? -1 : a.region.localeCompare(b.region)));
}
