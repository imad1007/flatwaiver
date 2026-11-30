import "server-only";
import { createClient } from "@/lib/supabase/server";
import { dayStartInZone } from "@/lib/dashboard-delta";
import {
  bucketStarts,
  daysBetween,
  fillDailyCounts,
  localDateKey,
  type DayCount,
  type Granularity,
} from "@/lib/daily-counts";

export type ActivityRange = "30d" | "month" | "all";
export type Channel = "link" | "qr" | "kiosk";

export function parseActivityRange(value: string | undefined): ActivityRange {
  return value === "month" || value === "all" ? value : "30d";
}

export interface ActivitySeries {
  range: ActivityRange;
  granularity: Granularity;
  buckets: DayCount[];
  total: number;
  channelCounts: Record<Channel, number>;
  /** Card subtitle for this range. */
  subtitle: string;
  error: boolean;
}

/** All-time view: weekly while the history fits in this many weeks, else monthly. */
const MAX_WEEKLY_BUCKETS = 26;
const MIN_WEEKLY_BUCKETS = 8;
/** Monthly buckets beyond this fold into the first (oldest) bucket. */
const MAX_MONTHLY_BUCKETS = 60;
const ROW_LIMIT = 10_000;
const CHANNELS: Channel[] = ["link", "qr", "kiosk"];

const emptyChannels = (): Record<Channel, number> => ({ link: 0, qr: 0, kiosk: 0 });

/** Local midnight that starts the current month, as a UTC instant. */
export function monthStartInZone(now: Date, timeZone: string): Date {
  const today = localDateKey(now, timeZone);
  return dayStartInZone(now, timeZone, daysBetween(`${today.slice(0, 8)}01`, today));
}

/**
 * Chart data for one range, in `timeZone`, scoped to `orgId` (RLS also scopes
 * every query). Daily ranges bucket the rows they fetch; "all" uses one
 * count-only query per bucket so it never pulls the full history.
 */
export async function getActivitySeries(
  orgId: string | null,
  timeZone: string,
  range: ActivityRange,
  now = new Date(),
): Promise<ActivitySeries> {
  const supabase = await createClient();
  const signed = (columns: string, options?: { count: "exact"; head: true }) => {
    const query = supabase.from("signed_waivers").select(columns, options);
    return orgId ? query.eq("org_id", orgId) : query;
  };
  const today = localDateKey(now, timeZone);

  if (range === "30d" || range === "month") {
    const days = range === "30d" ? 30 : daysBetween(`${today.slice(0, 8)}01`, today) + 1;
    const start = dayStartInZone(now, timeZone, days - 1);
    const { data, error } = await signed("signed_at, signing_channel")
      .gte("signed_at", start.toISOString())
      .range(0, ROW_LIMIT - 1);
    const rows = (data ?? []) as unknown as { signed_at: string; signing_channel: Channel }[];
    const buckets = fillDailyCounts(rows.map((row) => row.signed_at), now, timeZone, days);
    const channelCounts = emptyChannels();
    for (const row of rows) if (row.signing_channel in channelCounts) channelCounts[row.signing_channel] += 1;
    if (error) console.error("Activity chart query failed", error);
    return {
      range,
      granularity: "day",
      buckets,
      total: buckets.reduce((sum, b) => sum + b.count, 0),
      channelCounts,
      subtitle: range === "30d" ? "Daily completed waivers over the last 30 days." : "Daily completed waivers this month.",
      error: Boolean(error),
    };
  }

  // All time: size the buckets from the first signature.
  const { data: firstRows, error: firstError } = await signed("signed_at")
    .order("signed_at", { ascending: true })
    .limit(1);
  const firstAt = (firstRows as unknown as { signed_at: string }[] | null)?.[0]?.signed_at;
  const firstDay = firstAt ? localDateKey(new Date(firstAt), timeZone) : today;
  const spanDays = daysBetween(firstDay, today);
  const granularity: Granularity = spanDays < MAX_WEEKLY_BUCKETS * 7 ? "week" : "month";

  let count: number;
  let folded = false;
  if (granularity === "week") {
    count = MIN_WEEKLY_BUCKETS;
    while (count < MAX_WEEKLY_BUCKETS + 1 && bucketStarts(now, timeZone, "week", count)[0].date > firstDay) count++;
  } else {
    const months = (Number(today.slice(0, 4)) - Number(firstDay.slice(0, 4))) * 12
      + (Number(today.slice(5, 7)) - Number(firstDay.slice(5, 7))) + 1;
    count = Math.min(MAX_MONTHLY_BUCKETS, months);
    folded = months > MAX_MONTHLY_BUCKETS;
  }

  const starts = bucketStarts(now, timeZone, granularity, count);
  const instants = starts.map((s) => dayStartInZone(now, timeZone, s.daysAgo).toISOString());
  const bucketQueries = starts.map((_, i) => {
    let query = signed("id", { count: "exact", head: true });
    if (!(i === 0 && folded)) query = query.gte("signed_at", instants[i]);
    if (i + 1 < instants.length) query = query.lt("signed_at", instants[i + 1]);
    return query;
  });
  const channelQueries = CHANNELS.map((channel) => signed("id", { count: "exact", head: true }).eq("signing_channel", channel));
  const results = await Promise.all([...bucketQueries, ...channelQueries]);

  const failed = results.some((result) => result.error) || Boolean(firstError);
  if (failed) console.error("All-time activity query failed", firstError, results.filter((r) => r.error).map((r) => r.error));
  const buckets = starts.map((s, i) => ({ date: s.date, count: results[i].count ?? 0 }));
  const channelCounts = emptyChannels();
  CHANNELS.forEach((channel, i) => (channelCounts[channel] = results[bucketQueries.length + i].count ?? 0));

  return {
    range,
    granularity,
    buckets,
    total: buckets.reduce((sum, b) => sum + b.count, 0),
    channelCounts,
    subtitle: granularity === "week" ? "Weekly completed waivers, all time." : "Monthly completed waivers, all time.",
    error: failed,
  };
}
