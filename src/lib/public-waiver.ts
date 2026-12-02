import "server-only";
import { readKioskSettings, type KioskSettings } from "./kiosk-settings";

import { createAdminClient } from "@/lib/supabase/admin";
import { canAcceptPublicSignatures } from "@/lib/billing-lifecycle";
import type { DocumentDisplay, OrgBranding, PhotoMode, TemplateVersion } from "@/lib/types";
import { normalizeTimeZone } from "@/lib/time";

export interface PublicBranding {
  /** Hex brand color, validated. */
  color: string | null;
  /** Short-lived signed URL for the logo (page display). */
  logoUrl: string | null;
  /** Storage path of the logo (server-side PDF embedding). */
  logoPath: string | null;
}

export interface PublicWaiver {
  kioskSettings: KioskSettings;
  templateId: string;
  orgId: string;
  orgName: string;
  /** Org business timezone (IANA); display only. */
  orgTimeZone: string;
  name: string;
  slug: string;
  version: TemplateVersion;
  branding: PublicBranding;
  /** Photo/ID capture policy for this waiver. */
  photoMode: PhotoMode;
  documentDisplay: DocumentDisplay;
  /** false when the org's subscription lapsed — signing is paused. */
  acceptingSignatures: boolean;
}

export class PublicWaiverLoadError extends Error {
  constructor() {
    super("The waiver service is temporarily unavailable.");
    this.name = "PublicWaiverLoadError";
  }
}

/**
 * Resolve a public signing page by slug via the service role.
 * Only published templates with a current version resolve.
 * (Anonymous visitors never talk to Supabase directly — this runs server-side.)
 */
export async function getPublishedWaiverBySlug(
  slug: string
): Promise<PublicWaiver | null> {
  const admin = createAdminClient({ noStore: true });

  const { data: template, error: templateError } = await admin
    .from("waiver_templates")
    .select("id, org_id, name, slug, status, current_version_id, photo_mode, document_display")
    .eq("slug", slug)
    .eq("status", "published")
    .maybeSingle();
  if (templateError) throw new PublicWaiverLoadError();
  if (!template || !template.current_version_id) return null;

  const [versionResult, orgResult, subResult] = await Promise.all([
    admin
      .from("template_versions")
      .select("*")
      .eq("id", template.current_version_id)
      .single(),
    admin
      .from("organizations")
      .select("name, branding, timezone")
      .eq("id", template.org_id)
      .single(),
    admin
      .from("subscriptions")
      // Access depends on the paid status and deadline, never cron markers.
      .select("status, trial_ends_at")
      .eq("org_id", template.org_id)
      .maybeSingle(),
  ]);
  if (versionResult.error || orgResult.error || subResult.error) {
    throw new PublicWaiverLoadError();
  }
  const version = versionResult.data;
  const org = orgResult.data;
  const sub = subResult.data;
  if (!version || !org || !sub) throw new PublicWaiverLoadError();

  // Branding: validated color + signed logo URL (long enough for a slow read)
  const rawBranding = (org?.branding as OrgBranding | null) ?? {};
  const color =
    rawBranding.color && /^#[0-9a-fA-F]{6}$/.test(rawBranding.color)
      ? rawBranding.color
      : null;
  let logoUrl: string | null = null;
  if (rawBranding.logo_path) {
    const { data, error } = await admin.storage
      .from("uploads")
      .createSignedUrl(rawBranding.logo_path, 60 * 60);
    if (error) console.error("Public waiver logo URL failed", error);
    logoUrl = data?.signedUrl ?? null;
  }

  return {
    kioskSettings: readKioskSettings(rawBranding.kiosk),
    templateId: template.id,
    orgId: template.org_id,
    orgName: org.name,
    /** Business timezone for local times printed on the PDF and emails. */
    orgTimeZone: normalizeTimeZone(org.timezone),
    name: template.name,
    slug: template.slug,
    version: version as TemplateVersion,
    branding: { color, logoUrl, logoPath: rawBranding.logo_path ?? null },
    documentDisplay: template.document_display === "collapsed" ? "collapsed" : "full",
    photoMode: (template.photo_mode as PhotoMode) ?? "off",
    acceptingSignatures: canAcceptPublicSignatures(sub),
  };
}
