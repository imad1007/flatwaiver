// Run: node --test --disable-warning=MODULE_TYPELESS_PACKAGE_JSON --experimental-strip-types scripts/test-signature-filters.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  applySignatureFilters, dateBounds, escapeLike, exportParams, filtersToParams, hasActiveFilters,
  nameSearchFilter, nextSort, pageItems, parseSignatureFilters, showingRange,
} from "../src/lib/signature-filters.ts";
import { dayStartInZone } from "../src/lib/dashboard-delta.ts";

const NOW = new Date("2026-11-30T15:00:00Z");
const day = (tz) => (daysAgo) => dayStartInZone(NOW, tz, daysAgo);

test("parse: defaults, legacy names, validation", () => {
  const empty = parseSignatureFilters({});
  assert.deepEqual(empty, { name: "", email: "", range: "all", from: "", to: "", waiver: "", flagged: false, page: 1, sort: "signed_desc" });
  assert.equal(hasActiveFilters(empty), false);
  const legacy = parseSignatureFilters(new URLSearchParams("q=Imad&template=9ddfd822-fff1-4604-97ee-47128b04f41b&from=2026-11-01"));
  assert.equal(legacy.name, "Imad");
  assert.equal(legacy.waiver, "9ddfd822-fff1-4604-97ee-47128b04f41b");
  assert.equal(legacy.range, "custom");
  assert.equal(legacy.from, "2026-11-01");
  const bad = parseSignatureFilters({ range: "nope", page: "-3", sort: "drop table", waiver: "x;y", from: "11/01/2026" });
  assert.equal(bad.range, "all");
  assert.equal(bad.page, 1);
  assert.equal(bad.sort, "signed_desc");
  assert.equal(bad.waiver, "");
  assert.equal(bad.from, "");
});

test("filtersToParams round-trips and omits defaults; changing a filter can reset page", () => {
  const f = parseSignatureFilters({ name: "hamd", email: "flat", range: "7d", flagged: "1", sort: "name_asc", page: "3" });
  const params = filtersToParams(f);
  assert.equal(params.toString(), "name=hamd&email=flat&range=7d&flagged=1&sort=name_asc&page=3");
  assert.deepEqual(parseSignatureFilters(params), f);
  assert.equal(filtersToParams(f, { email: "", page: 1 }).toString(), "name=hamd&range=7d&flagged=1&sort=name_asc");
  assert.equal(exportParams(f), "name=hamd&email=flat&range=7d&flagged=1");
  assert.equal(filtersToParams(parseSignatureFilters({})).toString(), "");
});

test("dateBounds: presets use local days in the timezone", () => {
  const tz = "Africa/Casablanca"; // UTC+1
  const f = (range, extra = {}) => ({ ...parseSignatureFilters({}), range, ...extra });
  assert.deepEqual(dateBounds(f("all"), NOW, tz, day(tz)), {});
  assert.deepEqual(dateBounds(f("today"), NOW, tz, day(tz)), { gte: "2026-11-29T23:00:00.000Z" });
  assert.deepEqual(dateBounds(f("7d"), NOW, tz, day(tz)), { gte: "2026-11-23T23:00:00.000Z" });
  assert.deepEqual(dateBounds(f("30d"), NOW, tz, day(tz)), { gte: "2026-10-31T23:00:00.000Z" });
  assert.deepEqual(dateBounds(f("month"), NOW, tz, day(tz)), { gte: "2026-10-31T23:00:00.000Z" });
  assert.deepEqual(dateBounds(f("custom", { from: "2026-11-10", to: "2026-11-12" }), NOW, "UTC", day("UTC")),
    { gte: "2026-11-10T00:00:00.000Z", lt: "2026-11-13T00:00:00.000Z" });
  // A "to" in the future is fine (negative daysAgo).
  assert.deepEqual(dateBounds(f("custom", { to: "2026-12-02" }), NOW, "UTC", day("UTC")), { lt: "2026-12-03T00:00:00.000Z" });
});

test("search terms are matched literally, quoted for PostgREST", () => {
  assert.equal(escapeLike("50%_off\\"), "50\\%\\_off\\\\");
  assert.equal(nameSearchFilter("imad"), 'participant_search.ilike."%imad%",guardian_name.ilike."%imad%"');
  assert.equal(nameSearchFilter('a,b"c'), 'participant_search.ilike."%a,b\\"c%",guardian_name.ilike."%a,b\\"c%"');
});

test("applySignatureFilters combines every filter with AND", () => {
  const calls = [];
  const q = new Proxy({}, { get: (_, method) => (...args) => (calls.push([method, ...args]), q) });
  applySignatureFilters(q, parseSignatureFilters({ name: "imad", email: "flat", waiver: "9ddfd822-fff1-4604-97ee-47128b04f41b", flagged: "1" }), { gte: "A", lt: "B" });
  assert.deepEqual(calls.map((c) => c[0]), ["or", "ilike", "gte", "lt", "eq", "eq"]);
  assert.deepEqual(calls[1], ["ilike", "signer_email", "%flat%"]);
});

test("sorting and pagination helpers", () => {
  assert.equal(nextSort("signed_desc", "signed"), "signed_asc");
  assert.equal(nextSort("signed_desc", "name"), "name_asc");
  assert.equal(nextSort("name_asc", "name"), "name_desc");
  assert.equal(nextSort("name_desc", "waiver"), "waiver_asc");
  assert.deepEqual(pageItems(1, 3), [1, 2, 3]);
  assert.deepEqual(pageItems(6, 12), [1, "…", 5, 6, 7, "…", 12]);
  assert.deepEqual(pageItems(1, 12), [1, 2, "…", 12]);
  assert.deepEqual(pageItems(12, 12), [1, "…", 11, 12]);
  assert.deepEqual(showingRange(1, 312), { start: 1, end: 25 });
  assert.deepEqual(showingRange(13, 312), { start: 301, end: 312 });
  assert.deepEqual(showingRange(1, 0), { start: 0, end: 0 });
});
