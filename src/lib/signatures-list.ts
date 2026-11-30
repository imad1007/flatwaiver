import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { dayStartInZone } from "@/lib/dashboard-delta";
import {
  PAGE_SIZE,
  applySignatureFilters,
  dateBounds,
  sortParts,
  type SignatureFilters,
} from "@/lib/signature-filters";

/** Columns for the list: the waiver title comes from a join, not a lookup. */
export const SIGNATURE_LIST_COLUMNS =
  "id, signer_name, signer_email, is_minor, guardian_name, flagged, signed_at, signing_channel, template_id, pdf_path, participants, waiver:waiver_templates(name)";

export interface SignatureListRow {
  id: string;
  signer_name: string;
  signer_email: string | null;
  is_minor: boolean;
  guardian_name: string | null;
  flagged: boolean;
  signed_at: string;
  signing_channel: string;
  template_id: string;
  pdf_path: string;
  participants: { full_name: string; is_minor: boolean; guardian_name?: string | null }[] | null;
  waiver: { name: string | null } | null;
}

/**
 * The org's signed waivers with every list filter applied (no order/range),
 * so the page, its count and both exports select exactly the same rows.
 * Scoped by org_id explicitly; RLS scopes it again.
 */
export function filteredSignatures(
  supabase: SupabaseClient,
  orgId: string,
  filters: SignatureFilters,
  timeZone: string,
  columns: string,
  options?: { count?: "exact"; head?: boolean },
  now = new Date(),
) {
  const bounds = dateBounds(filters, now, timeZone, (daysAgo) => dayStartInZone(now, timeZone, daysAgo));
  // The client is untyped; treating the dynamic column list like "*" keeps
  // rows as plain records instead of supabase-js's string-parse error type.
  const query = supabase.from("signed_waivers").select(columns as "*", options).eq("org_id", orgId);
  return applySignatureFilters(query, filters, bounds);
}

/** One page of the list, sorted, with the filtered total. */
export async function listSignatures(
  supabase: SupabaseClient,
  orgId: string,
  filters: SignatureFilters,
  timeZone: string,
) {
  const { field, ascending } = sortParts(filters.sort);
  let query = filteredSignatures(supabase, orgId, filters, timeZone, SIGNATURE_LIST_COLUMNS, { count: "exact" });
  if (field === "name") query = query.order("signer_name", { ascending });
  // PostgREST orders the parent rows by a to-one related column with "rel(col)".
  if (field === "waiver") query = query.order("waiver(name)", { ascending });
  query = query.order("signed_at", { ascending: field === "signed" ? ascending : false }).order("id", { ascending: false });
  const from = (filters.page - 1) * PAGE_SIZE;
  const { data, count, error } = await query.range(from, from + PAGE_SIZE - 1);
  return { rows: (data ?? []) as unknown as SignatureListRow[], total: count ?? 0, error };
}
