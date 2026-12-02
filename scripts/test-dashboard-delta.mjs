// Run: node --test --disable-warning=MODULE_TYPELESS_PACKAGE_JSON --experimental-strip-types scripts/test-dashboard-delta.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { computeDelta } from "../src/lib/dashboard-delta.ts";
import { dayStartInZone, isValidTimeZone } from "../src/lib/time.ts";

test("computeDelta: 10 vs 5 is +100%", () => {
  assert.deepEqual(computeDelta(10, 5), { label: "+100%", tone: "positive", spoken: "up 100%" });
});

test("computeDelta: 5 vs 10 is −50%", () => {
  assert.deepEqual(computeDelta(5, 10), { label: "−50%", tone: "negative", spoken: "down 50%" });
});

test("computeDelta: 3 vs 0 is New (never +100% or ∞)", () => {
  assert.equal(computeDelta(3, 0).label, "New");
  assert.equal(computeDelta(3, 0).tone, "positive");
});

test("computeDelta: 0 vs 0 is a neutral dash", () => {
  assert.deepEqual(computeDelta(0, 0), { label: "—", tone: "neutral", spoken: "no activity in either period" });
});

test("computeDelta: 7 vs 7 is a neutral 0%", () => {
  assert.deepEqual(computeDelta(7, 7), { label: "0%", tone: "neutral", spoken: "unchanged" });
});

test("computeDelta rounds to whole percent", () => {
  assert.equal(computeDelta(2, 3).label, "−33%");
  assert.equal(computeDelta(4, 3).label, "+33%");
});

test("dayStartInZone returns local midnight as a UTC instant", () => {
  const now = new Date("2026-11-29T03:30:00Z");
  assert.equal(dayStartInZone(now, "UTC").toISOString(), "2026-11-29T00:00:00.000Z");
  // 03:30 UTC is still Nov 28 in New York (UTC−5 in November).
  assert.equal(dayStartInZone(now, "America/New_York").toISOString(), "2026-11-28T05:00:00.000Z");
  assert.equal(dayStartInZone(now, "America/New_York", 1).toISOString(), "2026-11-27T05:00:00.000Z");
  assert.equal(dayStartInZone(now, "Africa/Casablanca").toISOString(), "2026-11-28T23:00:00.000Z");
});

test("dayStartInZone handles a DST change inside the window", () => {
  // US DST ended 2026-11-01: Nov 2 midnight is UTC−5, Oct 31 midnight is UTC−4.
  const now = new Date("2026-11-02T12:00:00Z");
  assert.equal(dayStartInZone(now, "America/New_York").toISOString(), "2026-11-02T05:00:00.000Z");
  assert.equal(dayStartInZone(now, "America/New_York", 2).toISOString(), "2026-10-31T04:00:00.000Z");
});

test("isValidTimeZone", () => {
  assert.equal(isValidTimeZone("Europe/Paris"), true);
  assert.equal(isValidTimeZone("Not/AZone"), false);
  assert.equal(isValidTimeZone(""), false);
  assert.equal(isValidTimeZone(undefined), false);
});
