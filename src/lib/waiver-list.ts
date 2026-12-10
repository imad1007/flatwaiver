// Waivers list: URL state, sorting and pagination helpers. Pure and
// client-safe so the server page and the client list share one definition.

export const WAIVER_PAGE_SIZE = 25;

export const WAIVER_STATUSES = ["all", "published", "draft", "archived"] as const;
export type WaiverStatusFilter = (typeof WAIVER_STATUSES)[number];

export const WAIVER_SORTS = ["updated", "name_asc", "name_desc", "signed", "last_signed"] as const;
export type WaiverSort = (typeof WAIVER_SORTS)[number];

export const SORT_LABEL: Record<WaiverSort, string> = {
  updated: "Recently updated",
  name_asc: "Name A–Z",
  name_desc: "Name Z–A",
  signed: "Most signed",
  last_signed: "Last signed",
};

/** Column + direction per sort; `id` is always the final tiebreaker. */
export const SORT_ORDER: Record<WaiverSort, { column: string; ascending: boolean }[]> = {
  updated: [{ column: "updated_at", ascending: false }],
  name_asc: [{ column: "name", ascending: true }],
  name_desc: [{ column: "name", ascending: false }],
  signed: [{ column: "signed_count", ascending: false }, { column: "updated_at", ascending: false }],
  last_signed: [{ column: "last_signed_at", ascending: false }, { column: "updated_at", ascending: false }],
};

export interface WaiverListParams {
  q: string;
  status: WaiverStatusFilter;
  sort: WaiverSort;
  page: number;
}

export const DEFAULT_WAIVER_PARAMS: WaiverListParams = { q: "", status: "all", sort: "updated", page: 1 };

type RawParams = Record<string, string | string[] | undefined>;
const first = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";

export function parseWaiverListParams(raw: RawParams): WaiverListParams {
  const status = first(raw.status) as WaiverStatusFilter;
  const sort = first(raw.sort) as WaiverSort;
  const page = Number.parseInt(first(raw.page), 10);
  return {
    q: first(raw.q).trim().slice(0, 100),
    status: WAIVER_STATUSES.includes(status) ? status : "all",
    sort: WAIVER_SORTS.includes(sort) ? sort : "updated",
    page: Number.isFinite(page) && page > 0 ? page : 1,
  };
}

/** Query string for the list; defaults are omitted so URLs stay short. */
export function waiverListHref(params: WaiverListParams): string {
  const qs = new URLSearchParams();
  if (params.q) qs.set("q", params.q);
  if (params.status !== "all") qs.set("status", params.status);
  if (params.sort !== "updated") qs.set("sort", params.sort);
  if (params.page > 1) qs.set("page", String(params.page));
  const s = qs.toString();
  return s ? `/waivers?${s}` : "/waivers";
}

export function hasActiveFilters(params: WaiverListParams): boolean {
  return Boolean(params.q) || params.status !== "all" || params.sort !== "updated";
}

/** Escape LIKE wildcards so a search for "50%" matches literally. */
export function escapeLike(q: string): string {
  return q.replace(/[\\%_]/g, (c) => `\\${c}`);
}

/** Page numbers with ellipses: 1 … 4 5 6 … 12 */
export function pageList(current: number, last: number): (number | "…")[] {
  if (last <= 7) return Array.from({ length: last }, (_, i) => i + 1);
  const pages = new Set([1, last, current - 1, current, current + 1]);
  const sorted = [...pages].filter((p) => p >= 1 && p <= last).sort((a, b) => a - b);
  const out: (number | "…")[] = [];
  for (const p of sorted) {
    const prev = out[out.length - 1];
    if (typeof prev === "number" && p - prev > 1) out.push("…");
    out.push(p);
  }
  return out;
}

const RELATIVE_UNITS: [Intl.RelativeTimeFormatUnit, number][] = [
  ["year", 365 * 86400],
  ["month", 30 * 86400],
  ["week", 7 * 86400],
  ["day", 86400],
  ["hour", 3600],
  ["minute", 60],
];

/** "2 days ago", "just now". Computed on the server to avoid hydration drift. */
export function relativeTime(date: string | Date, now: Date = new Date()): string {
  const seconds = Math.round((new Date(date).getTime() - now.getTime()) / 1000);
  const abs = Math.abs(seconds);
  if (abs < 60) return "just now";
  const fmt = new Intl.RelativeTimeFormat("en", { numeric: "auto" });
  for (const [unit, size] of RELATIVE_UNITS) {
    if (abs >= size) return fmt.format(Math.round(seconds / size), unit);
  }
  return "just now";
}

export type TemplateStatus = "draft" | "published" | "archived";

export interface WaiverListRow {
  id: string;
  name: string;
  slug: string;
  status: TemplateStatus;
  versionNumber: number | null;
  groupSigning: boolean;
  signedCount: number;
  /** Signatures + imported signed records; any > 0 makes it a legal record. */
  recordCount: number;
  lastSignedLabel: string | null;
  lastSignedTitle: string | null;
  updatedLabel: string;
  deletable: boolean;
  hasVersions: boolean;
}

export interface WaiverStatusCounts {
  all: number;
  published: number;
  draft: number;
  archived: number;
}
