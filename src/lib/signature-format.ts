/**
 * Shared display formatting for signed waivers. Pure (no imports), so it can
 * be unit tested with `node --test --experimental-strip-types`.
 */

/** "Nov 30, 2026 · 12:41 PM" in `timeZone`. */
export function formatSignedAt(iso: string, timeZone: string): string {
  const at = new Date(iso);
  if (Number.isNaN(at.getTime())) return "—";
  const date = at.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone });
  const time = at.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit", timeZone });
  return `${date} · ${time}`;
}

/** Full timestamp for tooltips: "Nov 30, 2026, 12:41:44 PM GMT+1 (Africa/Casablanca)". */
export function formatSignedAtFull(iso: string, timeZone: string): string {
  const at = new Date(iso);
  if (Number.isNaN(at.getTime())) return "";
  const text = at.toLocaleString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
    second: "2-digit",
    timeZoneName: "short",
    timeZone,
  });
  return `${text} (${timeZone})`;
}

const CHANNEL_LABELS: Record<string, string> = { kiosk: "Kiosk", link: "Link", qr: "QR code" };

/** Human label for a signing channel; unknown values are title-cased. */
export function channelLabel(value: string | null | undefined): string {
  if (!value) return "—";
  const known = CHANNEL_LABELS[value.toLowerCase()];
  if (known) return known;
  return value
    .replace(/[_-]+/g, " ")
    .trim()
    .split(/\s+/)
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1).toLowerCase())
    .join(" ");
}

interface ParticipantLike {
  is_minor?: boolean | null;
}

/** A signature counts as a minor's when the stored flag (or any group participant's) says so. */
export function signatureHasMinor(row: { is_minor: boolean | null; participants?: ParticipantLike[] | null }): boolean {
  return Boolean(row.is_minor) || Boolean(row.participants?.some((p) => p?.is_minor === true));
}
