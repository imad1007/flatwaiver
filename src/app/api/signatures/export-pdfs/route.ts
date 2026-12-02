import { NextResponse } from "next/server";
import JSZip from "jszip";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { getOrgTimezone } from "@/lib/org-timezone";
import { dayKeyInTz } from "@/lib/time";
import { ZIP_MAX_FILES, parseSignatureFilters } from "@/lib/signature-filters";
import { filteredSignatures } from "@/lib/signatures-list";

export const runtime = "nodejs";
export const maxDuration = 120;

/** Hard cap per ZIP (assembled in memory) — narrow the filters for more. */
const MAX_FILES = ZIP_MAX_FILES;

/**
 * Bulk-download signed waiver PDFs as a single ZIP, honoring the same filters
 * as the CSV export. Auth required; RLS scopes rows to the requester's org.
 * Never gated on subscription status — legal documents are always exportable.
 */
export async function GET(request: Request) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    return NextResponse.json({ error: "Not authenticated." }, { status: 401 });
  }
  const { data: profile } = await supabase
    .from("profiles")
    .select("org_id")
    .eq("id", user.id)
    .single();
  if (!profile) {
    return NextResponse.json({ error: "No profile." }, { status: 403 });
  }

  // Same filters, timezone and org scope as the /signatures list.
  const filters = parseSignatureFilters(new URL(request.url).searchParams);
  const timeZone = await getOrgTimezone(profile.org_id);

  const { data: rows, error } = await filteredSignatures(
    supabase,
    profile.org_id,
    filters,
    timeZone,
    "id, signer_name, signed_at, pdf_path",
    { count: "exact" },
  )
    .order("signed_at", { ascending: false })
    .order("id", { ascending: false })
    .range(0, MAX_FILES); // one extra row to detect overflow
  if (error) {
    return NextResponse.json({ error: "Query failed." }, { status: 500 });
  }
  if (!rows || rows.length === 0) {
    return NextResponse.json(
      { error: "No signatures match these filters." },
      { status: 404 }
    );
  }
  if (rows.length > MAX_FILES) {
    return NextResponse.json(
      {
        error: `More than ${MAX_FILES} signatures match. Narrow the filters and download in batches.`,
      },
      { status: 413 }
    );
  }

  // Rows came through RLS, but keep the storage boundary explicit: only ever
  // download paths under this org's prefix (see AGENTS.md storage rule).
  const admin = createAdminClient();
  const zip = new JSZip();
  const usedNames = new Set<string>();

  for (const row of rows) {
    if (!row.pdf_path.startsWith(`${profile.org_id}/`)) {
      return NextResponse.json(
        { error: "Could not assemble a complete PDF export. No archive was generated." },
        { status: 500 }
      );
    }
    const { data: blob, error: downloadError } = await admin.storage
      .from("signed-pdfs")
      .download(row.pdf_path);
    if (downloadError || !blob) {
      return NextResponse.json(
        { error: "Could not assemble a complete PDF export. No archive was generated." },
        { status: 500 }
      );
    }

    const date = dayKeyInTz(row.signed_at, timeZone);
    const safeName = row.signer_name.replace(/[^\p{L}\p{N} _.-]/gu, "").slice(0, 60).trim() || "signer";
    let name = `${date} ${safeName}.pdf`;
    for (let n = 2; usedNames.has(name); n++) name = `${date} ${safeName} (${n}).pdf`;
    usedNames.add(name);

    zip.file(name, Buffer.from(await blob.arrayBuffer()));
  }

  const archive = await zip.generateAsync({ type: "nodebuffer", compression: "STORE" });
  const today = dayKeyInTz(new Date(), timeZone);

  return new Response(new Uint8Array(archive), {
    headers: {
      "Content-Type": "application/zip",
      "Content-Disposition": `attachment; filename="signed-waivers-${today}.zip"`,
    },
  });
}
