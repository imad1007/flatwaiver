// Run: node --test --disable-warning=MODULE_TYPELESS_PACKAGE_JSON --experimental-strip-types scripts/test-signature-format.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { channelLabel, formatSignedAt, formatSignedAtFull, signatureHasMinor } from "../src/lib/signature-format.ts";

test("formatSignedAt: 'Nov 30, 2026 · 12:41 PM' in the given timezone", () => {
  assert.equal(formatSignedAt("2026-11-30T11:41:44Z", "Africa/Casablanca"), "Nov 30, 2026 · 12:41 PM");
  assert.equal(formatSignedAt("2026-11-30T11:41:44Z", "UTC"), "Nov 30, 2026 · 11:41 AM");
  // Crosses midnight into the previous day in New York.
  assert.equal(formatSignedAt("2026-12-01T02:05:00Z", "America/New_York"), "Nov 30, 2026 · 9:05 PM");
  assert.equal(formatSignedAt("not a date", "UTC"), "—");
});

test("formatSignedAtFull includes seconds and the timezone", () => {
  const full = formatSignedAtFull("2026-11-30T11:41:44Z", "Africa/Casablanca");
  assert.match(full, /Nov 30, 2026, 12:41:44 PM/);
  assert.match(full, /\(Africa\/Casablanca\)$/);
});

test("channelLabel maps known channels and title-cases the rest", () => {
  assert.equal(channelLabel("kiosk"), "Kiosk");
  assert.equal(channelLabel("link"), "Link");
  assert.equal(channelLabel("qr"), "QR code");
  assert.equal(channelLabel("QR"), "QR code");
  assert.equal(channelLabel("front_desk_tablet"), "Front Desk Tablet");
  assert.equal(channelLabel(""), "—");
  assert.equal(channelLabel(null), "—");
});

test("signatureHasMinor uses the stored flags only", () => {
  assert.equal(signatureHasMinor({ is_minor: true }), true);
  assert.equal(signatureHasMinor({ is_minor: false }), false);
  assert.equal(signatureHasMinor({ is_minor: false, participants: [{ is_minor: false }, { is_minor: true }] }), true);
  assert.equal(signatureHasMinor({ is_minor: false, participants: null }), false);
});
