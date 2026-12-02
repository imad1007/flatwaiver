// Shared domain types. The DB is the source of truth (see supabase/migrations).

export type WaiverBlock =
  | { type: "heading"; text: string }
  | { type: "paragraph"; text: string }
  | { type: "list"; items: string[] };

export type FieldType =
  | "name"
  | "email"
  | "phone"
  | "date"
  | "date_of_birth"
  | "text"
  | "multiline"
  | "select"
  | "checkbox"
  | "initials";

export interface WaiverField {
  key: string;
  type: FieldType;
  label: string;
  required: boolean;
  /** Choices for `select` fields. */
  options?: string[];
  /** Translated display choices; original option values remain stable for flags. */
  option_labels?: string[];
  /**
   * Answers that flag the signed waiver for staff attention (amber badge).
   * Compared against the normalized answer: checkboxes normalize to
   * "yes"/"no", everything else to the exact string value.
   */
  flag_values?: string[];
}

/** Normalize a submitted value for flag comparison. */
export function normalizeFieldValue(value: string | boolean | undefined): string {
  if (value === true) return "yes";
  if (value === false) return "no";
  return value ?? "";
}

/**
 * Medical-condition conditional (signer flow): when a version's fields define
 * BOTH keys below, a "yes" answer to the condition field makes the detail
 * field mandatory. Enforced client-side in SigningForm (inline error) and
 * server-side in the sign route's field validation (source of truth).
 */
export const MEDICAL_CONDITION_KEY = "medical_condition";
export const MEDICAL_CONDITION_DETAIL_KEY = "medical_condition_detail";

/** True when a medical-condition answer means "yes" (select "Yes" or a checked box). */
export function medicalAnswerIsYes(value: string | boolean | undefined): boolean {
  return normalizeFieldValue(value).trim().toLowerCase() === "yes";
}

/** Evaluate a version's flag config against submitted values. */
export function evaluateFlags(
  fields: WaiverField[],
  values: Record<string, string | boolean>
): boolean {
  return fields.some(
    (field) =>
      field.flag_values &&
      field.flag_values.length > 0 &&
      field.flag_values.includes(normalizeFieldValue(values[field.key]))
  );
}

export type MinorMode = "allowed" | "disallowed";

export interface DraftContent {
  group_signing_enabled?: boolean;
  translate_content?: boolean;
  signer_language?: import("./signer-language").SignerLanguage;
  title: string;
  blocks: WaiverBlock[];
  fields: WaiverField[];
  consent_text: string;
  minor_mode: MinorMode;
  warnings?: string[];
}

export const DEFAULT_CONSENT_TEXT =
  "I agree to sign this document electronically and I acknowledge that my electronic signature is legally binding, per the ESIGN Act and UETA.";

export type TemplateStatus = "draft" | "published" | "archived";
export type DocumentDisplay = "full" | "collapsed";
export type PhotoMode = "off" | "optional" | "required";
export type SubscriptionStatus = "trialing" | "active" | "past_due" | "canceled";
export type SigningChannel = "link" | "kiosk" | "qr";

export interface OrgBranding {
  kiosk?: import("./kiosk-settings").KioskSettings;
  /** Private storage path in the `uploads` bucket. */
  logo_path?: string;
  /** Hex brand color, e.g. "#4F46E5". */
  color?: string;
}

export interface Organization {
  id: string;
  name: string;
  waiver_volume_band: string | null;
  branding: OrgBranding | null;
  /** IANA zone for "today", daily charts, exports and PDF display dates. */
  timezone: string;
  /** True once an owner/admin picked the zone; auto-detect never overwrites it. */
  timezone_set_manually: boolean;
  created_at: string;
}

export interface Profile {
  id: string;
  org_id: string;
  email: string;
  role: string;
  created_at: string;
}

export interface Invitation {
  id: string;
  org_id: string;
  email: string;
  role: string;
  token: string;
  invited_by: string | null;
  created_at: string;
  expires_at: string;
  accepted_at: string | null;
}

export interface AuditLogEntry {
  id: string;
  org_id: string;
  actor_id: string | null;
  actor_email: string | null;
  action: string;
  target: string | null;
  metadata: Record<string, unknown>;
  created_at: string;
}

export interface WaiverTemplate {
  id: string;
  org_id: string;
  slug: string;
  name: string;
  status: TemplateStatus;
  current_version_id: string | null;
  source_pdf_path: string | null;
  draft_content: DraftContent | null;
  /** Renewal window in months; null = signatures never expire (migration 0011). */
  expiry_months: number | null;
  /** Photo/ID capture policy at signing (migration 0013). */
  photo_mode: PhotoMode;
  document_display?: DocumentDisplay;
  created_at: string;
  updated_at: string;
}

export interface TemplateVersion {
  group_signing_enabled?: boolean;
  signer_language?: import("./signer-language").SignerLanguage;
  id: string;
  template_id: string;
  version_number: number;
  body: WaiverBlock[];
  fields: WaiverField[];
  consent_text: string;
  minor_mode: MinorMode;
  content_sha256: string;
  created_at: string;
}

export interface GroupParticipant {
  full_name: string;
  /** Absent on historical group records; never backfill signed evidence. */
  date_of_birth?: string | null;
  signature_path: string;
  is_minor: boolean;
  guardian_name: string | null;
  guardian_relationship: string | null;
  guardian_signature_path: string | null;
}

export interface SignedWaiver {
  participants?: GroupParticipant[] | null;
  id: string;
  org_id: string;
  template_id: string;
  template_version_id: string;
  signer_name: string;
  signer_email: string | null;
  signer_dob: string | null;
  is_minor: boolean;
  guardian_name: string | null;
  guardian_relationship: string | null;
  field_values: Record<string, string | boolean>;
  signature_path: string;
  guardian_signature_path: string | null;
  /** Captured signer photo/ID path in the `signatures` bucket (migration 0013). */
  photo_path: string | null;
  pdf_path: string;
  pdf_sha256: string;
  consent_given: boolean;
  consent_text_snapshot: string;
  flagged: boolean;
  /** Auto-tag from ?tag= on the signing link (migration 0012); null if none. */
  tag: string | null;
  signed_at: string;
  ip: string | null;
  user_agent: string | null;
  signing_channel: SigningChannel;
  created_at: string;
}

export interface ApiKey {
  id: string;
  org_id: string;
  name: string;
  prefix: string;
  created_by: string | null;
  created_at: string;
  last_used_at: string | null;
  revoked_at: string | null;
}

export interface WebhookEndpoint {
  id: string;
  org_id: string;
  url: string;
  secret: string;
  enabled: boolean;
  created_at: string;
}

export interface WebhookDelivery {
  id: string;
  org_id: string;
  endpoint_id: string;
  event: string;
  status_code: number | null;
  ok: boolean;
  error: string | null;
  created_at: string;
}

export interface Subscription {
  org_id: string;
  /** Creem ids (migration 0009) — the active billing provider. */
  creem_customer_id: string | null;
  creem_subscription_id: string | null;
  /** Stripe + Paddle ids — dormant; kept for reconciliation of legacy subs. */
  stripe_customer_id: string | null;
  stripe_subscription_id: string | null;
  paddle_customer_id: string | null;
  paddle_subscription_id: string | null;
  status: SubscriptionStatus;
  trial_ends_at: string | null;
  current_period_end: string | null;
  billing_grace_started_at: string | null;
  public_signing_suspended_at: string | null;
  updated_at: string;
}

/** Subscription states in which the org may create/publish templates and accept signatures. */
export function subscriptionIsUsable(status: string | null | undefined): boolean {
  return status === "trialing" || status === "active";
}

/**
 * "Business name missing" gate for post-signup profile completion.
 * Missing = null / empty / whitespace-only, OR equal to the user's email.
 * The email case matters because org bootstrap defaults an org's name to the
 * user's email when signup carried no business_name (Google OAuth gives us a
 * personal name + email but never a business name), so an email-as-name is a
 * placeholder, not a real answer. This is the exact inverse of that fallback.
 */
export function businessNameMissing(
  name: string | null | undefined,
  email: string | null | undefined
): boolean {
  const n = (name ?? "").trim();
  if (!n) return true;
  const e = (email ?? "").trim();
  return e.length > 0 && n.toLowerCase() === e.toLowerCase();
}
