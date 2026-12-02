import { createClient } from "@/lib/supabase/server";
import { NextResponse } from "next/server";
import { csvEscape, signerPhone, phoneCsvText } from "@/lib/csv";
import { getOrgCaller } from "@/lib/auth";
import { getOrgTimezone } from "@/lib/org-timezone";
import { dayKeyInTz, formatLocalTimestamp } from "@/lib/time";
import { parseSignatureFilters } from "@/lib/signature-filters";
import { filteredSignatures } from "@/lib/signatures-list";

export const runtime = "nodejs";

const BATCH_SIZE = 500;

const HEADER = [
  "signer_name",
  "id",
  "signer_email",
  "signer_dob",
  "is_minor",
  "guardian_name",
  "guardian_relationship",
  "waiver",
  "version_number",
  "signed_at_utc",
  // Business-local wall time and the zone it is in (UTC column above stays canonical).
  "signed_at_local",
  "timezone",
  "ip",
  "user_agent",
  "signing_channel",
  "consent_given",
  "flagged",
  "pdf_sha256",
  "Phone Number",
  "participant_count",
  "participant_names",
  "participants_json",
];

/**
 * Streams the org's signed waivers as CSV. Auth required; RLS scopes rows to
 * the requester's org. Never gated on subscription status — legal documents
 * are always exportable.
 */
export async function GET(request: Request) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    return NextResponse.json({ error: "Not authenticated." }, { status: 401 });
  }

  const caller = await getOrgCaller();
  if (!caller) {
    return NextResponse.json({ error: "Not authenticated." }, { status: 401 });
  }

  // Same filters, timezone and org scope as the /signatures list, so the
  // export always contains exactly the rows (and count) shown there.
  const filters = parseSignatureFilters(new URL(request.url).searchParams);
  const timeZone = await getOrgTimezone(caller.orgId);

  // Supabase projects commonly cap a response at 1,000 rows. Page both lookup
  // tables so older versions never lose their names/numbers in large exports.
  const templateNames = new Map<string, string>();
  for (let offset = 0; ; offset += BATCH_SIZE) {
    const { data, error } = await supabase
      .from("waiver_templates")
      .select("id, name")
      .order("id")
      .range(offset, offset + BATCH_SIZE - 1);
    if (error) {
      return NextResponse.json({ error: "Could not prepare the export." }, { status: 500 });
    }
    for (const templateRow of data ?? []) {
      templateNames.set(templateRow.id, templateRow.name);
    }
    if (!data || data.length < BATCH_SIZE) break;
  }

  const versionNumbers = new Map<string, number>();
  const versionFields = new Map<string, unknown>();
  for (let offset = 0; ; offset += BATCH_SIZE) {
    const { data, error } = await supabase
      .from("template_versions")
      .select("id, version_number, fields")
      .order("id")
      .range(offset, offset + BATCH_SIZE - 1);
    if (error) {
      return NextResponse.json({ error: "Could not prepare the export." }, { status: 500 });
    }
    for (const versionRow of data ?? []) {
      versionNumbers.set(versionRow.id, versionRow.version_number);
      versionFields.set(versionRow.id, versionRow.fields);
    }
    if (!data || data.length < BATCH_SIZE) break;
  }

  const encoder = new TextEncoder();
  // signed_waivers is append-only. Freeze the upper boundary so a new signing
  // during a multi-batch export cannot shift later offset pages.
  const exportStartedAt = new Date().toISOString();

  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      controller.enqueue(encoder.encode(HEADER.join(",") + "\r\n"));

      let offset = 0;
      for (;;) {
        const query = filteredSignatures(
          supabase,
          caller.orgId,
          filters,
          timeZone,
          "id, signer_name, signer_email, signer_dob, is_minor, guardian_name, guardian_relationship, template_id, template_version_id, signed_at, ip, user_agent, signing_channel, consent_given, flagged, pdf_sha256, field_values, participants",
        )
          .order("signed_at", { ascending: false })
          .order("id", { ascending: false })
          .range(offset, offset + BATCH_SIZE - 1)
          .lte("signed_at", exportStartedAt);

        const { data: rows, error } = await query;
        if (error) {
          console.error("CSV export query failed", error);
          controller.error(new Error("The CSV export could not be completed."));
          return;
        }
        if (!rows || rows.length === 0) break;

        for (const r of rows) {
          const templateName = templateNames.get(r.template_id);
          const versionNumber = versionNumbers.get(r.template_version_id);
          if (templateName === undefined || versionNumber === undefined) {
            console.error("CSV export lookup missing", {
              signedWaiverId: r.id,
              hasTemplate: templateName !== undefined,
              hasVersion: versionNumber !== undefined,
            });
            controller.error(new Error("The CSV export could not be completed."));
            return;
          }
          const line = [
            r.signer_name,
            r.id,
            r.signer_email ?? "",
            r.signer_dob ?? "",
            r.is_minor ? "true" : "false",
            r.guardian_name ?? "",
            r.guardian_relationship ?? "",
            templateName,
            String(versionNumber),
            new Date(r.signed_at).toISOString(),
            formatLocalTimestamp(r.signed_at, timeZone),
            timeZone,
            r.ip ?? "",
            r.user_agent ?? "",
            r.signing_channel,
            r.consent_given ? "true" : "false",
            r.flagged ? "true" : "false",
            r.pdf_sha256,
            phoneCsvText(signerPhone(r.field_values, versionFields.get(r.template_version_id))),
            String(r.participants?.length ?? 1),
            JSON.stringify(r.participants?.map((p: { full_name: string }) => p.full_name) ?? [r.signer_name]),
            JSON.stringify(r.participants ?? []),
          ]
            .map(csvEscape)
            .join(",");
          controller.enqueue(encoder.encode(line + "\r\n"));
        }

        if (rows.length < BATCH_SIZE) break;
        offset += BATCH_SIZE;
      }

      controller.close();
    },
  });

  const date = dayKeyInTz(new Date(), timeZone);
  return new Response(stream, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="signed-waivers-${date}.csv"`,
    },
  });
}
