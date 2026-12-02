"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireOrgRole } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";
import { DEFAULT_TIME_ZONE, isValidTimeZone } from "@/lib/time";

const zoneSchema = z.string().trim().min(1).max(64).refine(isValidTimeZone, "Choose a valid timezone.");

/** Settings → Timezone. Marks the choice as manual so auto-detect never overrides it. */
export async function updateOrgTimezone(rawZone: string) {
  const timezone = zoneSchema.parse(rawZone);
  const caller = await requireOrgRole("admin");

  const { data: updated, error } = await createAdminClient()
    .from("organizations")
    .update({ timezone, timezone_set_manually: true })
    .eq("id", caller.orgId)
    .select("id")
    .maybeSingle();
  if (error || !updated) throw new Error("Couldn't save the timezone.");

  revalidatePath("/", "layout");
  return { ok: true, timezone };
}

/**
 * One-time backfill from the browser of an owner/admin. Only replaces the
 * untouched default: the update matches timezone = 'UTC' AND not set
 * manually, so it is idempotent and can never overwrite a deliberate choice.
 */
export async function detectOrgTimezone(rawZone: string) {
  const parsed = zoneSchema.safeParse(rawZone);
  if (!parsed.success || parsed.data === DEFAULT_TIME_ZONE) return { updated: false };
  const caller = await requireOrgRole("admin");

  const { data, error } = await createAdminClient()
    .from("organizations")
    .update({ timezone: parsed.data })
    .eq("id", caller.orgId)
    .eq("timezone", DEFAULT_TIME_ZONE)
    .eq("timezone_set_manually", false)
    .select("id");
  if (error) {
    console.error("Org timezone auto-detect failed", error.message);
    return { updated: false };
  }
  const updated = (data?.length ?? 0) > 0;
  if (updated) revalidatePath("/", "layout");
  return { updated };
}
