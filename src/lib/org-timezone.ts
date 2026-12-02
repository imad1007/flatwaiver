import "server-only";
import { cache } from "react";
import { getOrgCaller } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { DEFAULT_TIME_ZONE, normalizeTimeZone } from "@/lib/time";

export interface OrgTimezoneSettings {
  timeZone: string;
  setManually: boolean;
}

/**
 * The org's business timezone (and whether a person chose it), read through
 * the RLS-scoped client. Cached per request so the layout, KPI cards, chart
 * and lists share one query. Falls back to UTC on any error.
 */
export const getOrgTimezoneSettings = cache(async (orgId: string): Promise<OrgTimezoneSettings> => {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("organizations")
    .select("timezone, timezone_set_manually")
    .eq("id", orgId)
    .maybeSingle();
  if (error || !data) {
    if (error) console.error("Org timezone could not be loaded; using UTC", error.message);
    return { timeZone: DEFAULT_TIME_ZONE, setManually: false };
  }
  return { timeZone: normalizeTimeZone(data.timezone), setManually: data.timezone_set_manually === true };
});

/** IANA zone for day boundaries and display in `orgId`'s app pages and exports. */
export async function getOrgTimezone(orgId: string | null | undefined): Promise<string> {
  if (!orgId) return DEFAULT_TIME_ZONE;
  return (await getOrgTimezoneSettings(orgId)).timeZone;
}

/** The signed-in viewer's org timezone, for server pages that don't resolve the caller themselves. */
export const getViewerOrgTimezone = cache(async (): Promise<string> => {
  try {
    const caller = await getOrgCaller();
    return getOrgTimezone(caller?.orgId);
  } catch {
    return DEFAULT_TIME_ZONE;
  }
});
