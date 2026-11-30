import "server-only";
import { cookies } from "next/headers";
import { createClient } from "@/lib/supabase/server";
import { dayStartInZone, isValidTimeZone, TIMEZONE_COOKIE } from "@/lib/dashboard-delta";

/**
 * Timezone for dashboard "today" boundaries. No business timezone is stored,
 * so this is the browser's zone (synced into a cookie by TimezoneSync), or UTC
 * until that cookie exists. Shared by the KPI cards and the activity chart.
 */
export async function getRequestTimeZone(): Promise<string> {
  const raw = (await cookies()).get(TIMEZONE_COOKIE)?.value;
  let decoded: string | undefined;
  try {
    decoded = raw ? decodeURIComponent(raw) : undefined;
  } catch {
    decoded = undefined;
  }
  return isValidTimeZone(decoded) ? decoded : "UTC";
}

/** A metric value, or null when its query failed (the card renders "—"). */
type Count = number | null;

export interface DashboardKpis {
  signedToday: Count;
  signedYesterday: Count;
  signed30d: Count;
  signedPrev30d: Count;
  checkedInToday: Count;
  checkedInYesterday: Count;
  liveWaivers: Count;
}

/**
 * Counts for the four dashboard KPI cards, scoped to `orgId` (RLS also limits
 * every query to the caller's org). Day boundaries are local midnights in
 * `timeZone`. Count-only queries (`head: true`), all in parallel; a failing
 * query yields null for that metric instead of throwing.
 */
export async function getDashboardKpis(orgId: string, timeZone: string): Promise<DashboardKpis> {
  const supabase = await createClient();
  const now = new Date();
  const today = dayStartInZone(now, timeZone).toISOString();
  const yesterday = dayStartInZone(now, timeZone, 1).toISOString();
  // "Last 30 days" = today plus the 29 days before it; previous = the 30 before that.
  const last30 = dayStartInZone(now, timeZone, 29).toISOString();
  const prev30 = dayStartInZone(now, timeZone, 59).toISOString();

  const signed = () => supabase.from("signed_waivers").select("id", { count: "exact", head: true }).eq("org_id", orgId);
  const checkins = () => supabase.from("checkins").select("id", { count: "exact", head: true }).eq("org_id", orgId);

  const results = await Promise.all([
    signed().gte("signed_at", today),
    signed().gte("signed_at", yesterday).lt("signed_at", today),
    signed().gte("signed_at", last30),
    signed().gte("signed_at", prev30).lt("signed_at", last30),
    checkins().gte("checked_in_at", today),
    checkins().gte("checked_in_at", yesterday).lt("checked_in_at", today),
    supabase.from("waiver_templates").select("id", { count: "exact", head: true }).eq("org_id", orgId).eq("status", "published"),
  ]);

  const failed = results.filter((result) => result.error);
  if (failed.length) console.error("Dashboard KPI query failed", failed.map((result) => result.error));

  const [signedToday, signedYesterday, signed30d, signedPrev30d, checkedInToday, checkedInYesterday, liveWaivers] =
    results.map((result) => (result.error ? null : (result.count ?? 0)));

  return { signedToday, signedYesterday, signed30d, signedPrev30d, checkedInToday, checkedInYesterday, liveWaivers };
}
