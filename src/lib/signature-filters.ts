/**
 * Signature list filters shared by /signatures and its CSV / ZIP exports, so
 * the list, its count and both exports always describe the same rows.
 * Pure (no imports): unit tested with `node --test --experimental-strip-types`.
 */

export const PAGE_SIZE = 25;
/** ZIP exports are assembled in memory; the route refuses more than this. */
export const ZIP_MAX_FILES = 500;

export const DATE_RANGES = ["all", "today", "7d", "30d", "month", "custom"] as const;
export type DateRange = (typeof DATE_RANGES)[number];
export const DATE_RANGE_LABELS: Record<DateRange, string> = {
  all: "All time",
  today: "Today",
  "7d": "Last 7 days",
  "30d": "Last 30 days",
  month: "This month",
  custom: "Custom…",
};

export const SORTS = ["signed_desc", "signed_asc", "name_asc", "name_desc", "waiver_asc", "waiver_desc"] as const;
export type SortKey = (typeof SORTS)[number];
export type SortField = "signed" | "name" | "waiver";

export interface SignatureFilters {
  name: string;
  email: string;
  range: DateRange;
  /** yyyy-mm-dd, only used when range === "custom". */
  from: string;
  to: string;
  waiver: string;
  flagged: boolean;
  page: number;
  sort: SortKey;
}

type ParamSource = URLSearchParams | Record<string, string | string[] | undefined>;

function read(params: ParamSource, key: string): string {
  if (params instanceof URLSearchParams) return params.get(key) ?? "";
  const value = params[key];
  return (Array.isArray(value) ? value[0] : value) ?? "";
}

const YMD = /^\d{4}-\d{2}-\d{2}$/;
const UUIDISH = /^[0-9a-f-]{8,64}$/i;

/** Read filters from URL params. Accepts the legacy q/template names too. */
export function parseSignatureFilters(params: ParamSource): SignatureFilters {
  const from = read(params, "from");
  const to = read(params, "to");
  const rawRange = read(params, "range");
  let range: DateRange = (DATE_RANGES as readonly string[]).includes(rawRange) ? (rawRange as DateRange) : "all";
  if (!rawRange && (YMD.test(from) || YMD.test(to))) range = "custom"; // legacy ?from=&to= links
  const waiver = read(params, "waiver") || read(params, "template");
  const sort = read(params, "sort");
  const page = Number.parseInt(read(params, "page"), 10);
  return {
    name: (read(params, "name") || read(params, "q")).trim().slice(0, 200),
    email: read(params, "email").trim().slice(0, 200),
    range,
    from: range === "custom" && YMD.test(from) ? from : "",
    to: range === "custom" && YMD.test(to) ? to : "",
    waiver: UUIDISH.test(waiver) ? waiver : "",
    flagged: read(params, "flagged") === "1",
    page: Number.isFinite(page) && page > 0 ? page : 1,
    sort: (SORTS as readonly string[]).includes(sort) ? (sort as SortKey) : "signed_desc",
  };
}

export function hasActiveFilters(f: SignatureFilters): boolean {
  return Boolean(f.name || f.email || f.range !== "all" || f.waiver || f.flagged);
}

/**
 * URL params for these filters, omitting defaults. `overrides` replace
 * individual values (e.g. { page: 2 }); filter changes should pass page: 1.
 */
export function filtersToParams(f: SignatureFilters, overrides: Partial<SignatureFilters> = {}): URLSearchParams {
  const v = { ...f, ...overrides };
  const params = new URLSearchParams();
  if (v.name) params.set("name", v.name);
  if (v.email) params.set("email", v.email);
  if (v.range !== "all") params.set("range", v.range);
  if (v.range === "custom" && v.from) params.set("from", v.from);
  if (v.range === "custom" && v.to) params.set("to", v.to);
  if (v.waiver) params.set("waiver", v.waiver);
  if (v.flagged) params.set("flagged", "1");
  if (v.sort !== "signed_desc") params.set("sort", v.sort);
  if (v.page > 1) params.set("page", String(v.page));
  return params;
}

/** Export query: same filters, no paging or sort. */
export function exportParams(f: SignatureFilters): string {
  return filtersToParams(f, { page: 1, sort: "signed_desc" }).toString();
}

function localYmd(at: Date, timeZone: string): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).format(at);
}
function daysBetween(earlier: string, later: string): number {
  const ms = (ymd: string) => {
    const [y, m, d] = ymd.split("-").map(Number);
    return Date.UTC(y, m - 1, d);
  };
  return Math.round((ms(later) - ms(earlier)) / 86_400_000);
}

/**
 * Inclusive-start / exclusive-end instants for the date filter, as local days
 * in `timeZone`. `dayStart(daysAgo)` must return local midnight `daysAgo`
 * days before today (negative = future); pass `dayStartInZone` bound to now.
 */
export function dateBounds(
  f: SignatureFilters,
  now: Date,
  timeZone: string,
  dayStart: (daysAgo: number) => Date,
): { gte?: string; lt?: string } {
  const today = localYmd(now, timeZone);
  switch (f.range) {
    case "today":
      return { gte: dayStart(0).toISOString() };
    case "7d":
      return { gte: dayStart(6).toISOString() };
    case "30d":
      return { gte: dayStart(29).toISOString() };
    case "month":
      return { gte: dayStart(daysBetween(`${today.slice(0, 8)}01`, today)).toISOString() };
    case "custom": {
      const bounds: { gte?: string; lt?: string } = {};
      if (f.from) bounds.gte = dayStart(daysBetween(f.from, today)).toISOString();
      if (f.to) bounds.lt = dayStart(daysBetween(f.to, today) - 1).toISOString();
      return bounds;
    }
    default:
      return {};
  }
}

/** Escape LIKE wildcards so user input matches literally. */
export function escapeLike(term: string): string {
  return term.replace(/[\\%_]/g, "\\$&");
}

/** PostgREST or() filter: signer/participant name OR guardian name contains `term`. */
export function nameSearchFilter(term: string): string {
  const quoted = `%${escapeLike(term)}%`.replace(/["\\]/g, "\\$&");
  return `participant_search.ilike."${quoted}",guardian_name.ilike."${quoted}"`;
}

/** The subset of a Supabase filter builder these helpers use. */
export interface FilterableQuery<T> {
  or(filters: string): T;
  ilike(column: string, pattern: string): T;
  gte(column: string, value: string): T;
  lt(column: string, value: string): T;
  eq(column: string, value: string | boolean): T;
}

/** Apply every filter (AND-combined). Bounds come from `dateBounds`. */
export function applySignatureFilters<T extends FilterableQuery<T>>(
  query: T,
  f: SignatureFilters,
  bounds: { gte?: string; lt?: string },
): T {
  let q = query;
  if (f.name) q = q.or(nameSearchFilter(f.name));
  if (f.email) q = q.ilike("signer_email", `%${escapeLike(f.email)}%`);
  if (bounds.gte) q = q.gte("signed_at", bounds.gte);
  if (bounds.lt) q = q.lt("signed_at", bounds.lt);
  if (f.waiver) q = q.eq("template_id", f.waiver);
  if (f.flagged) q = q.eq("flagged", true);
  return q;
}

export function sortParts(sort: SortKey): { field: SortField; ascending: boolean } {
  const [field, direction] = sort.split("_") as [SortField, "asc" | "desc"];
  return { field, ascending: direction === "asc" };
}

/** Next sort when a header is clicked: same field flips, new field starts at its natural order. */
export function nextSort(current: SortKey, field: SortField): SortKey {
  const { field: active, ascending } = sortParts(current);
  if (active === field) return `${field}_${ascending ? "desc" : "asc"}` as SortKey;
  return field === "signed" ? "signed_desc" : (`${field}_asc` as SortKey);
}

/** Page numbers with ellipses, e.g. [1, "…", 4, 5, 6, "…", 12]. */
export function pageItems(current: number, total: number): (number | "…")[] {
  if (total <= 7) return Array.from({ length: total }, (_, i) => i + 1);
  const items: (number | "…")[] = [1];
  const start = Math.max(2, current - 1);
  const end = Math.min(total - 1, current + 1);
  if (start > 2) items.push("…");
  for (let p = start; p <= end; p++) items.push(p);
  if (end < total - 1) items.push("…");
  items.push(total);
  return items;
}

/** "Showing 1–25 of 312" range for a page. */
export function showingRange(page: number, total: number, pageSize = PAGE_SIZE): { start: number; end: number } {
  if (total === 0) return { start: 0, end: 0 };
  const start = (page - 1) * pageSize + 1;
  return { start: Math.min(start, total), end: Math.min(page * pageSize, total) };
}
