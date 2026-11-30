// Run: node --test --disable-warning=MODULE_TYPELESS_PACKAGE_JSON --experimental-strip-types scripts/test-daily-counts.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { bucketStarts, daysBetween, fillDailyCounts } from "../src/lib/daily-counts.ts";

const NOW = new Date("2026-11-30T15:00:00Z");

test("signatures on 2 dates: exactly 30 entries, zeros elsewhere, correct counts", () => {
  const series = fillDailyCounts(
    ["2026-11-30T11:19:40Z", "2026-11-30T12:41:44Z", "2026-11-12T09:00:00Z"],
    NOW,
    "UTC",
  );
  assert.equal(series.length, 30);
  assert.equal(series[0].date, "2026-11-01");
  assert.equal(series[29].date, "2026-11-30");
  // Consecutive days, no gaps.
  for (let i = 1; i < series.length; i++) {
    assert.equal(Date.parse(series[i].date) - Date.parse(series[i - 1].date), 86_400_000);
  }
  const nonZero = series.filter((d) => d.count > 0);
  assert.deepEqual(nonZero, [
    { date: "2026-11-12", count: 1 },
    { date: "2026-11-30", count: 2 },
  ]);
  assert.equal(series.reduce((sum, d) => sum + d.count, 0), 3);
});

test("buckets by local date in the given timezone", () => {
  // 23:30 UTC on Nov 29 is already Nov 30 in Casablanca (UTC+1)…
  const ts = ["2026-11-29T23:30:00Z"];
  assert.equal(fillDailyCounts(ts, NOW, "Africa/Casablanca").at(-1).count, 1);
  // …but still Nov 29 in UTC and New York.
  assert.equal(fillDailyCounts(ts, NOW, "UTC").at(-2).count, 1);
  assert.equal(fillDailyCounts(ts, NOW, "America/New_York").at(-2).count, 1);
});

test("ignores timestamps outside the window and invalid values", () => {
  const series = fillDailyCounts(["2026-10-31T12:00:00Z", "2026-12-01T12:00:00Z", "not a date"], NOW, "UTC");
  assert.equal(series.length, 30);
  assert.equal(series.reduce((sum, d) => sum + d.count, 0), 0);
});

test("window crosses a month boundary correctly", () => {
  const series = fillDailyCounts([], new Date("2026-03-05T12:00:00Z"), "UTC");
  assert.equal(series[0].date, "2026-02-04");
  assert.equal(series[29].date, "2026-03-05");
});

test("bucketStarts: weeks start on Monday and end with this week", () => {
  // Mon 2026-11-30.
  const weeks = bucketStarts(NOW, "UTC", "week", 3);
  assert.deepEqual(weeks.map((w) => w.date), ["2026-11-16", "2026-11-23", "2026-11-30"]);
  assert.deepEqual(weeks.map((w) => w.daysAgo), [14, 7, 0]);
  // Sunday 2026-11-29 belongs to the week starting Mon 2026-11-23.
  const sunday = bucketStarts(new Date("2026-11-29T12:00:00Z"), "UTC", "week", 1);
  assert.deepEqual(sunday, [{ date: "2026-11-23", daysAgo: 6 }]);
});

test("bucketStarts: months start on the 1st and roll over years", () => {
  const months = bucketStarts(new Date("2026-02-10T12:00:00Z"), "UTC", "month", 4);
  assert.deepEqual(months.map((m) => m.date), ["2025-11-01", "2025-12-01", "2026-01-01", "2026-02-01"]);
  assert.equal(months.at(-1).daysAgo, 9);
});

test("bucketStarts: uses the local date in the given timezone", () => {
  // 23:30 UTC Nov 29 is Mon Nov 30 in Casablanca, so the week starts Nov 30 there.
  const at = new Date("2026-11-29T23:30:00Z");
  assert.equal(bucketStarts(at, "Africa/Casablanca", "week", 1)[0].date, "2026-11-30");
  assert.equal(bucketStarts(at, "UTC", "week", 1)[0].date, "2026-11-23");
  assert.deepEqual(bucketStarts(at, "Africa/Casablanca", "day", 2).map((d) => d.date), ["2026-11-29", "2026-11-30"]);
});

test("daysBetween", () => {
  assert.equal(daysBetween("2026-11-01", "2026-11-30"), 29);
  assert.equal(daysBetween("2026-02-28", "2026-03-01"), 1);
});
