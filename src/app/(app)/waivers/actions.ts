"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { requireOrgRole } from "@/lib/auth";
import { logAudit } from "@/lib/audit";
import { contentSha256 } from "@/lib/canonical";
import {
  draftContentSchema,
  draftHasMeaningfulContent,
} from "@/lib/waiver-schema";
import { sendSigningInviteEmail } from "@/lib/email";
import { deliverRenewalReminder } from "@/lib/renewal-delivery";
import { expiryState } from "@/lib/expiry";
import { APP } from "@/lib/config";
import {
  DEFAULT_CONSENT_TEXT,
  subscriptionIsUsable,
  type DraftContent,
} from "@/lib/types";

async function requireUsableSubscription() {
  const supabase = await createClient();
  const { data: sub, error } = await supabase
    .from("subscriptions")
    .select("status")
    .maybeSingle();
  if (error) {
    throw new Error(
      "We couldn't verify your subscription. Nothing was changed; try again.",
    );
  }
  if (!subscriptionIsUsable(sub?.status)) {
    throw new Error(
      "Your subscription is inactive. Subscribe to create or publish waivers — your existing signed waivers remain fully accessible."
    );
  }
}

function makeSlug(name: string): string {
  const base = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40);
  const suffix = Math.random().toString(36).slice(2, 8);
  return base ? `${base}-${suffix}` : suffix;
}

/** Create a draft template from pasted text. Redirects to the editor. */
export async function createTemplateFromText(formData: FormData) {
  const name = String(formData.get("name") ?? "").trim();
  const text = String(formData.get("text") ?? "").trim();
  if (!name || !text) throw new Error("Name and waiver text are required.");

  await requireOrgRole("staff");
  await requireUsableSubscription();
  const supabase = await createClient();
  const { data: profile } = await supabase.from("profiles").select("org_id").single();
  if (!profile) throw new Error("No profile.");

  const paragraphs = text
    .split(/\r?\n\s*\r?\n/)
    .map((p) => p.trim())
    .filter(Boolean);

  const draft: DraftContent = {
    title: name,
    blocks: paragraphs.map((p) => ({ type: "paragraph" as const, text: p })),
    fields: [
      { key: "signer_email", type: "email", label: "Email", required: true },
    ],
    consent_text: DEFAULT_CONSENT_TEXT,
    minor_mode: "allowed",
  };

  const { data: template, error } = await supabase
    .from("waiver_templates")
    .insert({
      org_id: profile.org_id,
      slug: makeSlug(name),
      name,
      status: "draft",
      draft_content: draft,
    })
    .select("id")
    .single();
  if (error) throw error;

  return { templateId: template.id };
}

/** Save the working draft (blocks, fields, consent, minor mode, name). */
export async function saveDraft(templateId: string, rawDraft: unknown, name: string) {
  await requireOrgRole("staff");
  const draft = draftContentSchema.parse(rawDraft);
  const supabase = await createClient();

  const { data: savedTemplate, error } = await supabase
    .from("waiver_templates")
    .update({
      name: name.trim() || draft.title,
      draft_content: draft,
      updated_at: new Date().toISOString(),
    })
    .eq("id", templateId)
    .select("id")
    .maybeSingle();
  if (error || !savedTemplate) throw new Error("Couldn't save the draft.");

  revalidatePath(`/waivers/${templateId}`);
  return { ok: true };
}

/**
 * Publish: creates a NEW immutable row in template_versions and points
 * current_version_id at it. Never edits an existing version.
 */
export async function publishTemplate(templateId: string, rawDraft: unknown, name: string) {
  const caller = await requireOrgRole("staff");
  const draft = draftContentSchema.parse(rawDraft);
  await requireUsableSubscription();
  if (!draftHasMeaningfulContent(draft)) {
    throw new Error("Add your waiver text before publishing.");
  }

  const supabase = await createClient();

  // Persist the draft first so what's published is exactly what's saved.
  await saveDraft(templateId, draft, name);

  const { data: versions, error: publishError } = await supabase.rpc(
    "publish_template_version",
    {
      p_template_id: templateId,
      p_body: draft.blocks,
      p_fields: draft.fields,
      p_consent_text: draft.consent_text,
      p_minor_mode: draft.minor_mode,
      p_signer_language: draft.signer_language ?? "en",
      p_group_signing_enabled: draft.group_signing_enabled ?? false,
      p_content_sha256: contentSha256(
        draft.blocks,
        draft.fields,
        draft.consent_text,
        draft.group_signing_enabled ?? false,
      ),
    },
  );
  const version = Array.isArray(versions) ? versions[0] : null;
  if (publishError || !version) {
    throw new Error(
      "Your draft was saved, but publishing failed. Nothing partial went live; try again.",
    );
  }

  await logAudit({
    orgId: caller.orgId,
    actorId: caller.userId,
    actorEmail: caller.email,
    action: "template.published",
    target: name.trim() || draft.title,
    metadata: { template_id: templateId, version: version.version_number },
  });

  revalidatePath(`/waivers/${templateId}`);
  revalidatePath("/waivers");
  return { ok: true, versionNumber: version.version_number };
}

/**
 * Email a customer the signing link for a published waiver.
 * RLS scopes the template lookup to the caller's org.
 */
export async function sendSigningLink(templateId: string, rawEmail: string) {
  await requireOrgRole("staff");
  await requireUsableSubscription();
  const email = z.string().trim().email().max(320).parse(rawEmail);

  const supabase = await createClient();
  const { data: template } = await supabase
    .from("waiver_templates")
    .select("name, slug, status, org_id")
    .eq("id", templateId)
    .maybeSingle();
  if (!template) throw new Error("Waiver not found.");
  if (template.status !== "published") {
    throw new Error("Publish this waiver before sending it to signers.");
  }

  const { data: org } = await supabase
    .from("organizations")
    .select("name")
    .eq("id", template.org_id)
    .single();

  const base = APP.url?.replace(/\/$/, "") ?? "";
  await sendSigningInviteEmail({
    to: email,
    waiverName: template.name,
    orgName: org?.name ?? APP.name,
    signingUrl: `${base}/w/${template.slug}`,
  });
  return { ok: true };
}

// ── List management (waivers page) ───────────────────────────────────────────
// These return result objects instead of throwing: Next.js hides thrown
// server-action messages in production, and the list needs the real reason.

type ActionResult<T = object> = ({ ok: true } & T) | { ok: false; error: string };

const idsSchema = z.array(z.string().uuid()).min(1).max(1000);

function failed(error: unknown, fallback: string): { ok: false; error: string } {
  if (error instanceof z.ZodError) return { ok: false, error: fallback };
  return { ok: false, error: error instanceof Error && error.message ? error.message : fallback };
}

async function auditTemplates(
  caller: { orgId: string; userId: string; email: string },
  action: string,
  rows: { id: string; name: string }[],
  metadata: Record<string, unknown> = {},
) {
  await Promise.all(
    rows.map((row) =>
      logAudit({
        orgId: caller.orgId,
        actorId: caller.userId,
        actorEmail: caller.email,
        action,
        target: row.name,
        metadata: { template_id: row.id, ...metadata },
      }),
    ),
  );
}

/**
 * Archive: stops the public link from resolving and stops new signatures.
 * Versions and signed waivers are untouched. Owner/admin only (also enforced
 * by the 0034 status trigger).
 */
export async function archiveTemplates(rawIds: string[]): Promise<ActionResult<{ ids: string[] }>> {
  try {
    const caller = await requireOrgRole("admin");
    const ids = idsSchema.parse(rawIds);
    const supabase = await createClient();
    const { data, error } = await supabase
      .from("waiver_templates")
      .update({ status: "archived", updated_at: new Date().toISOString() })
      .in("id", ids)
      .neq("status", "archived")
      .select("id, name");
    if (error) return { ok: false, error: "Couldn't archive. Nothing was changed; try again." };
    await auditTemplates(caller, "template.archived", data ?? []);
    revalidatePath("/waivers");
    for (const row of data ?? []) revalidatePath(`/waivers/${row.id}`);
    return { ok: true, ids: (data ?? []).map((r) => r.id) };
  } catch (error) {
    return failed(error, "Couldn't archive. Nothing was changed; try again.");
  }
}

/**
 * Restore archived templates to their previous status: published when they
 * have a live version (there is no unpublish, so that is the only way they
 * were published before), otherwise draft.
 */
export async function restoreTemplates(rawIds: string[]): Promise<ActionResult<{ ids: string[] }>> {
  try {
    const caller = await requireOrgRole("admin");
    const ids = idsSchema.parse(rawIds);
    const supabase = await createClient();
    const { data: rows, error: lookupError } = await supabase
      .from("waiver_templates")
      .select("id, name, current_version_id")
      .in("id", ids)
      .eq("status", "archived");
    if (lookupError) return { ok: false, error: "Couldn't restore. Nothing was changed; try again." };
    const toPublished = (rows ?? []).filter((r) => r.current_version_id);
    const toDraft = (rows ?? []).filter((r) => !r.current_version_id);
    // Going back to published re-opens signing, which needs a usable plan.
    if (toPublished.length) await requireUsableSubscription();

    const now = new Date().toISOString();
    const restored: { id: string; name: string }[] = [];
    for (const [status, group] of [["published", toPublished], ["draft", toDraft]] as const) {
      if (!group.length) continue;
      const { data, error } = await supabase
        .from("waiver_templates")
        .update({ status, updated_at: now })
        .in("id", group.map((r) => r.id))
        .eq("status", "archived")
        .select("id, name");
      if (error) return { ok: false, error: "Couldn't restore every waiver. Refresh and try again." };
      restored.push(...(data ?? []));
    }
    await auditTemplates(caller, "template.restored", restored);
    revalidatePath("/waivers");
    for (const row of restored) revalidatePath(`/waivers/${row.id}`);
    return { ok: true, ids: restored.map((r) => r.id) };
  } catch (error) {
    return failed(error, "Couldn't restore. Nothing was changed; try again.");
  }
}

/** Editor entry point (throws, as the editor expects). */
export async function archiveTemplate(templateId: string) {
  const result = await archiveTemplates([templateId]);
  if (!result.ok) throw new Error(result.error);
}

/** Editor entry point (throws, as the editor expects). */
export async function unarchiveTemplate(templateId: string) {
  const result = await restoreTemplates([templateId]);
  if (!result.ok) throw new Error(result.error);
}

/**
 * Delete never-signed, never-published templates in one transaction via
 * delete_waiver_templates() (migration 0034). The database trigger is the
 * authority: signed/imported records or published versions are skipped.
 */
export async function deleteTemplates(rawIds: string[]): Promise<
  ActionResult<{ deleted: number; skippedSigned: number; skippedPublished: number }>
> {
  try {
    const caller = await requireOrgRole("admin");
    const ids = idsSchema.parse(rawIds);
    const supabase = await createClient();
    const { data, error } = await supabase.rpc("delete_waiver_templates", { p_ids: ids });
    if (error) {
      return { ok: false, error: error.code === "42501" ? "You don't have permission to delete waivers." : "Couldn't delete. Nothing was changed; try again." };
    }
    const rows = (data ?? []) as { template_id: string; template_name: string; outcome: string }[];
    const deleted = rows.filter((r) => r.outcome === "deleted");
    await auditTemplates(caller, "template.deleted", deleted.map((r) => ({ id: r.template_id, name: r.template_name })));
    revalidatePath("/waivers");
    return {
      ok: true,
      deleted: deleted.length,
      skippedSigned: rows.filter((r) => r.outcome === "has_signatures").length,
      skippedPublished: rows.filter((r) => r.outcome === "has_versions").length,
    };
  } catch (error) {
    return failed(error, "Couldn't delete. Nothing was changed; try again.");
  }
}

export interface MatchingWaiver {
  id: string;
  name: string;
  status: "draft" | "published" | "archived";
  deletable: boolean;
  recordCount: number;
}

/** Every waiver matching the list filters, for "Select all N matching". */
export async function listMatchingWaivers(rawQ: string, rawStatus: string): Promise<ActionResult<{ rows: MatchingWaiver[] }>> {
  try {
    await requireOrgRole("admin");
    const q = z.string().max(100).parse(rawQ).trim();
    const status = z.enum(["all", "published", "draft", "archived"]).parse(rawStatus);
    const supabase = await createClient();
    let query = supabase
      .rpc("waiver_template_overview")
      .select("id, name, status, deletable, signed_count, imported_count");
    if (q) query = query.ilike("name", `%${q.replace(/[\\%_]/g, (c) => `\\${c}`)}%`);
    query = status === "all" ? query.neq("status", "archived") : query.eq("status", status);
    const { data, error } = await query.order("updated_at", { ascending: false }).limit(1000);
    if (error) return { ok: false, error: "Couldn't select every matching waiver. Try again." };
    return {
      ok: true,
      rows: ((data ?? []) as { id: string; name: string; status: MatchingWaiver["status"]; deletable: boolean; signed_count: number; imported_count: number }[]).map((r) => ({
        id: r.id,
        name: r.name,
        status: r.status,
        deletable: r.deletable,
        recordCount: r.signed_count + r.imported_count,
      })),
    };
  } catch (error) {
    return failed(error, "Couldn't select every matching waiver. Try again.");
  }
}

/**
 * New draft "<name> (copy)" from the current published version (or the
 * working draft if never published). The original is not modified.
 */
export async function duplicateTemplate(templateId: string): Promise<ActionResult<{ templateId: string; name: string }>> {
  try {
    const caller = await requireOrgRole("staff");
    z.string().uuid().parse(templateId);
    await requireUsableSubscription();
    const supabase = await createClient();
    const { data: source, error } = await supabase
      .from("waiver_templates")
      .select("name, draft_content, current_version_id, expiry_months, photo_mode, document_display")
      .eq("id", templateId)
      .maybeSingle();
    if (error || !source) return { ok: false, error: "Waiver not found." };

    const name = `${source.name} (copy)`.slice(0, 200);
    let draft: Record<string, unknown> | null = source.draft_content
      ? { ...(source.draft_content as Record<string, unknown>) }
      : null;
    if (source.current_version_id) {
      const { data: version, error: versionError } = await supabase
        .from("template_versions")
        .select("body, fields, consent_text, minor_mode, signer_language, group_signing_enabled")
        .eq("id", source.current_version_id)
        .single();
      if (versionError || !version) return { ok: false, error: "Couldn't read the published version. Try again." };
      draft = {
        title: name,
        blocks: version.body,
        fields: version.fields,
        consent_text: version.consent_text,
        minor_mode: version.minor_mode,
        signer_language: version.signer_language ?? "en",
        group_signing_enabled: version.group_signing_enabled ?? false,
      };
    } else if (draft) {
      draft.title = name;
    }

    const { data: copy, error: insertError } = await supabase
      .from("waiver_templates")
      .insert({
        org_id: caller.orgId,
        slug: makeSlug(name),
        name,
        status: "draft",
        draft_content: draft,
        expiry_months: source.expiry_months,
        photo_mode: source.photo_mode,
        document_display: source.document_display,
      })
      .select("id")
      .single();
    if (insertError || !copy) return { ok: false, error: "Couldn't duplicate the waiver. Try again." };

    await auditTemplates(caller, "template.duplicated", [{ id: copy.id, name }], { source_template_id: templateId, source: source.name });
    revalidatePath("/waivers");
    return { ok: true, templateId: copy.id, name };
  } catch (error) {
    return failed(error, "Couldn't duplicate the waiver. Try again.");
  }
}

/** Rename the template shell. Published versions are never edited. */
export async function renameTemplate(templateId: string, rawName: string): Promise<ActionResult> {
  try {
    const caller = await requireOrgRole("staff");
    const name = z.string().trim().min(1, "Enter a name.").max(200, "Use 200 characters or fewer.").parse(rawName);
    const supabase = await createClient();
    const { data: before } = await supabase.from("waiver_templates").select("name").eq("id", templateId).maybeSingle();
    const { data, error } = await supabase
      .from("waiver_templates")
      .update({ name, updated_at: new Date().toISOString() })
      .eq("id", templateId)
      .select("id")
      .maybeSingle();
    if (error || !data) return { ok: false, error: "Couldn't rename the waiver. Try again." };
    await auditTemplates(caller, "template.renamed", [{ id: templateId, name: before?.name ?? name }], { from: before?.name, to: name });
    revalidatePath("/waivers");
    revalidatePath(`/waivers/${templateId}`);
    return { ok: true };
  } catch (error) {
    if (error instanceof z.ZodError) return { ok: false, error: error.issues[0]?.message ?? "Enter a valid name." };
    return failed(error, "Couldn't rename the waiver. Try again.");
  }
}

/** Publish a draft from the list using the editor's exact publish flow. */
export async function publishTemplateFromList(templateId: string): Promise<ActionResult<{ versionNumber: number }>> {
  try {
    await requireOrgRole("staff");
    const supabase = await createClient();
    const { data: tpl, error } = await supabase
      .from("waiver_templates")
      .select("name, status, draft_content")
      .eq("id", templateId)
      .maybeSingle();
    if (error || !tpl) return { ok: false, error: "Waiver not found." };
    if (tpl.status !== "draft") return { ok: false, error: "Only drafts can be published from here." };
    const draft = draftContentSchema.safeParse(tpl.draft_content);
    if (!draft.success || !draftHasMeaningfulContent(draft.data)) {
      return { ok: false, error: "This draft isn't ready yet. Open the editor to finish it, then publish." };
    }
    const result = await publishTemplate(templateId, draft.data, tpl.name);
    return { ok: true, versionNumber: result.versionNumber };
  } catch (error) {
    return failed(error, "Publishing failed. Nothing partial went live; try again.");
  }
}

/**
 * Set a template's renewal window (how long a signature stays valid before the
 * signer should re-sign). null = never expires. Operational policy, not
 * versioned content — so this updates the template shell without minting a
 * version.
 */
export async function setWaiverExpiry(templateId: string, rawMonths: number | null) {
  await requireOrgRole("staff");
  const months = z
    .union([z.null(), z.number().int().min(1).max(120)])
    .parse(rawMonths);

  const supabase = await createClient();
  const { data: updatedTemplate, error } = await supabase
    .from("waiver_templates")
    .update({ expiry_months: months, updated_at: new Date().toISOString() })
    .eq("id", templateId)
    .select("id")
    .maybeSingle();
  if (error || !updatedTemplate) throw new Error("Couldn't save the renewal setting.");

  revalidatePath(`/waivers/${templateId}`);
  revalidatePath("/signatures/renewals");
  return { ok: true };
}

/** Set a template's photo/ID capture policy (off / optional / required). */
export async function setPhotoMode(templateId: string, rawMode: string) {
  await requireOrgRole("staff");
  const mode = z.enum(["off", "optional", "required"]).parse(rawMode);

  const supabase = await createClient();
  const { data: updatedTemplate, error } = await supabase
    .from("waiver_templates")
    .update({ photo_mode: mode, updated_at: new Date().toISOString() })
    .eq("id", templateId)
    .select("id")
    .maybeSingle();
  if (error || !updatedTemplate) throw new Error("Couldn't save the photo setting.");

  revalidatePath(`/waivers/${templateId}`);
  return { ok: true };
}

/**
 * Email a signer a reminder to re-sign an expiring/expired waiver, then record
 * it so they're never reminded twice for the same signature. Scoped to the
 * caller's org; only fires when the signature is genuinely due.
 */
export async function sendResignReminder(signedWaiverId: string) {
  const caller = await requireOrgRole("staff");
  const admin = createAdminClient();

  const { data: sig, error: sigError } = await admin
    .from("signed_waivers")
    .select("id, org_id, template_id, signer_name, signer_email, signed_at")
    .eq("id", signedWaiverId)
    .maybeSingle();
  if (sigError) throw new Error("Couldn't load the signature. Please try again.");
  if (!sig || sig.org_id !== caller.orgId) throw new Error("Signature not found.");
  if (!sig.signer_email) throw new Error("That signer has no email on file.");

  const { data: tpl, error: templateError } = await admin
    .from("waiver_templates")
    .select("name, slug, expiry_months")
    .eq("id", sig.template_id)
    .single();
  if (templateError || !tpl) throw new Error("Couldn't load the waiver. Please try again.");
  const state = expiryState(sig.signed_at, tpl?.expiry_months);
  if (state !== "expiring" && state !== "expired") {
    throw new Error("This waiver isn't due for renewal yet.");
  }

  const { data: org, error: orgError } = await admin
    .from("organizations")
    .select("name")
    .eq("id", caller.orgId)
    .single();
  if (orgError || !org) throw new Error("Couldn't load your organization. Please try again.");

  const base = APP.url?.replace(/\/$/, "") ?? "";
  const delivery = await deliverRenewalReminder({
    orgId: caller.orgId,
    signedWaiverId: sig.id,
    signerEmail: sig.signer_email,
    signerName: sig.signer_name,
    waiverName: tpl.name,
    orgName: org.name,
    signingUrl: `${base}/w/${tpl.slug}`,
    expired: state === "expired",
  });

  if (delivery.duplicate) {
    revalidatePath("/signatures/renewals");
    return { ok: true, duplicate: true };
  }

  await logAudit({
    orgId: caller.orgId,
    actorId: caller.userId,
    actorEmail: caller.email,
    action: "reminder.sent",
    target: sig.signer_email,
    metadata: { waiver: tpl?.name, state },
  });

  revalidatePath("/signatures/renewals");
  return { ok: true };
}

/** Presentation policy only; never edits immutable versions. */
export async function setDocumentDisplay(templateId: string, rawDisplay: string) {
  await requireOrgRole("staff");
  const display = z.enum(["full", "collapsed"]).parse(rawDisplay);
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("waiver_templates")
    .update({ document_display: display, updated_at: new Date().toISOString() })
    .eq("id", templateId)
    .select("id")
    .maybeSingle();
  if (error || !data) throw new Error("Couldn't save the document display setting.");
  revalidatePath(`/waivers/${templateId}`);
  return { ok: true };
}
