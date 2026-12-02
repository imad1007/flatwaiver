// Run: npm run verify:timezones
// Business-timezone day boundaries, display formats, and the "signed at
// 02:00 UTC" scenario across the dashboard KPI, chart and /signatures filter.
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  dayKeyInTz, dayStartInZone, formatEvidenceDateTime, formatLocalTimestamp,
  isValidTimeZone, normalizeTimeZone, startOfDayInTz, timeZoneGroups, utcOffsetLabel,
} from "../src/lib/time.ts";
import { fillDailyCounts } from "../src/lib/daily-counts.ts";
import { dateBounds, parseSignatureFilters } from "../src/lib/signature-filters.ts";

const iso = (d) => d.toISOString();
const HOUR = 3_600_000;

// ── startOfDayInTz / dayKeyInTz on an ordinary day ──────────────────────
const AT = "2026-11-30T02:00:00Z";
const ordinary = [
  // zone,                  local day,     local midnight as UTC
  ["America/New_York",      "2026-11-29", "2026-11-29T05:00:00.000Z"], // EST −5
  ["America/Los_Angeles",   "2026-11-29", "2026-11-29T08:00:00.000Z"], // PST −8
  ["Europe/Madrid",         "2026-11-30", "2026-11-29T23:00:00.000Z"], // CET +1
  ["Africa/Casablanca",     "2026-11-30", "2026-11-29T23:00:00.000Z"], // +1
  ["Australia/Sydney",      "2026-11-30", "2026-11-29T13:00:00.000Z"], // AEDT +11
  ["UTC",                   "2026-11-30", "2026-11-30T00:00:00.000Z"],
];
for (const [zone, day, midnight] of ordinary) {
  test(`${zone}: ${AT} is local ${day}, day starts ${midnight}`, () => {
    assert.equal(dayKeyInTz(AT, zone), day);
    assert.equal(iso(startOfDayInTz(AT, zone)), midnight);
    assert.equal(dayKeyInTz(startOfDayInTz(AT, zone), zone), day);
  });
}

// ── DST transition days: day length and boundaries ──────────────────────
const dst = [
  // zone, a time on the day, expected start, expected next-day start, hours in day
  ["America/New_York",    "2026-03-08T17:00:00Z", "2026-03-08T05:00:00.000Z", "2026-03-09T04:00:00.000Z", 23], // spring forward
  ["America/New_York",    "2026-11-01T17:00:00Z", "2026-11-01T04:00:00.000Z", "2026-11-02T05:00:00.000Z", 25], // fall back
  ["America/Los_Angeles", "2026-03-08T20:00:00Z", "2026-03-08T08:00:00.000Z", "2026-03-09T07:00:00.000Z", 23],
  ["Europe/Madrid",       "2026-03-29T12:00:00Z", "2026-03-28T23:00:00.000Z", "2026-03-29T22:00:00.000Z", 23],
  ["Europe/Madrid",       "2026-10-25T12:00:00Z", "2026-10-24T22:00:00.000Z", "2026-10-25T23:00:00.000Z", 25],
  ["Australia/Sydney",    "2026-10-04T05:00:00Z", "2026-10-03T14:00:00.000Z", "2026-10-04T13:00:00.000Z", 23],
  ["Australia/Sydney",    "2026-04-05T05:00:00Z", "2026-04-04T13:00:00.000Z", "2026-04-05T14:00:00.000Z", 25],
];
for (const [zone, during, start, next, hours] of dst) {
  test(`${zone}: DST day of ${during.slice(0, 10)} is ${hours}h`, () => {
    const s = startOfDayInTz(during, zone);
    const n = dayStartInZone(new Date(during), zone, -1);
    assert.equal(iso(s), start);
    assert.equal(iso(n), next);
    assert.equal((n.getTime() - s.getTime()) / HOUR, hours);
  });
}

test("clocks jumping forward AT midnight: the day starts at 01:00, not the previous evening", () => {
  // Chile: 2026-09-06 00:00 → 01:00. Cuba: 2026-03-08 00:00 → 01:00.
  for (const [zone, during] of [["America/Santiago", "2026-09-06T12:00:00Z"], ["America/Havana", "2026-03-08T12:00:00Z"]]) {
    const s = startOfDayInTz(during, zone);
    assert.equal(dayKeyInTz(s, zone), during.slice(0, 10), zone);
    assert.equal(formatLocalTimestamp(s, zone).slice(11), "01:00:00", zone);
    assert.equal(dayKeyInTz(s.getTime() - 1, zone), dayKeyInTz(new Date(during).getTime() - 86_400_000, zone), zone);
  }
});

// ── The 02:00 UTC signature on KPI, chart and "Today" filter ─────────────
// "Now" is later that same UTC day, still the same local day in both zones.
const NOW = new Date("2026-11-30T03:30:00Z"); // NY: Nov 29 22:30 · Madrid: Nov 30 04:30
const inRange = (at, gte, lt) => at >= new Date(gte).getTime() && (lt === undefined || at < new Date(lt).getTime());

for (const [zone, day, todayCount] of [["America/New_York", "2026-11-29", 1], ["Europe/Madrid", "2026-11-30", 1]]) {
  test(`${zone}: the 02:00Z signature counts on ${day} everywhere`, () => {
    const at = new Date(AT).getTime();
    // Dashboard KPI: "Signed today" = signed_at >= local midnight.
    const today = dayStartInZone(NOW, zone);
    assert.equal(inRange(at, today) ? 1 : 0, todayCount, "KPI today");
    assert.equal(dayKeyInTz(today, zone), day);
    // Chart: the signature lands in the bucket for its local day.
    const series = fillDailyCounts([AT], NOW, zone, 30);
    assert.equal(series.at(-1).date, day, "chart's last bucket is local today");
    assert.deepEqual(series.filter((b) => b.count > 0).map((b) => b.date), [day], "chart bucket");
    // /signatures "Today" filter.
    const bounds = dateBounds(parseSignatureFilters({ range: "today" }), NOW, zone, (n) => dayStartInZone(NOW, zone, n));
    assert.equal(bounds.gte, iso(today));
    assert.ok(inRange(at, bounds.gte, bounds.lt), "Today filter includes it");
  });
}

test("America/New_York, next morning: the signature is yesterday (UTC midnight would wrongly keep it today)", () => {
  // Signed NY Nov 29 21:00. On NY's Nov 30 it must be in "yesterday", not "today".
  const nyNextDay = new Date("2026-11-30T15:00:00Z"); // NY Nov 30 10:00
  const at = new Date(AT).getTime();
  const today = dayStartInZone(nyNextDay, "America/New_York");
  const yesterday = dayStartInZone(nyNextDay, "America/New_York", 1);
  assert.equal(inRange(at, today), false);
  assert.equal(inRange(at, yesterday, today), true);
  // Under UTC midnight (the old /checkin bug) it would wrongly count as "today".
  assert.equal(inRange(at, "2026-11-30T00:00:00Z"), true);
});

test("custom date filter: from/to are whole local days", () => {
  const zone = "America/Los_Angeles";
  const bounds = dateBounds(parseSignatureFilters({ range: "custom", from: "2026-11-29", to: "2026-11-29" }), NOW, zone, (n) => dayStartInZone(NOW, zone, n));
  assert.deepEqual(bounds, { gte: "2026-11-29T08:00:00.000Z", lt: "2026-11-30T08:00:00.000Z" });
});

// ── Display formats ─────────────────────────────────────────────────────
test("evidence timestamp: business-local time with zone, plus exact UTC", () => {
  assert.equal(formatEvidenceDateTime("2026-11-30T12:41:44Z", "America/New_York"), "Nov 30, 2026 · 7:41 AM EST (12:41:44 UTC)");
  assert.equal(formatEvidenceDateTime("2026-11-30T02:00:00Z", "America/Los_Angeles"), "Nov 29, 2026 · 6:00 PM PST (02:00:00 UTC)");
  assert.equal(formatEvidenceDateTime("2026-11-30T12:41:44Z", "UTC"), "Nov 30, 2026 · 12:41:44 UTC");
  assert.match(formatEvidenceDateTime("2026-11-30T12:41:44Z", "Africa/Casablanca"), /^Nov 30, 2026 · 1:41 PM GMT\+1 \(12:41:44 UTC\)$/);
});

test("CSV local timestamp", () => {
  assert.equal(formatLocalTimestamp("2026-11-30T02:00:00Z", "America/Los_Angeles"), "2026-11-29 18:00:00");
  assert.equal(formatLocalTimestamp("2026-11-30T02:00:00Z", "Europe/Madrid"), "2026-11-30 03:00:00");
});

test("validation and the settings list", () => {
  assert.equal(isValidTimeZone("America/New_York"), true);
  assert.equal(isValidTimeZone("Mars/Olympus_Mons"), false);
  assert.equal(isValidTimeZone(""), false);
  assert.equal(normalizeTimeZone("nope"), "UTC");
  assert.equal(utcOffsetLabel("America/New_York", new Date(AT)), "UTC−05:00");
  assert.equal(utcOffsetLabel("Asia/Kolkata", new Date(AT)), "UTC+05:30");
  const groups = timeZoneGroups(new Date(AT));
  const america = groups.find((g) => g.region === "America");
  assert.ok(america.zones.some((z) => z.label === "America/New_York (UTC−05:00)"));
  assert.ok(groups.some((g) => g.zones.some((z) => z.value === "UTC")));
});
