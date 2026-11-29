import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import {
  COMPARABLE_COMPETITORS,
  PRICING_CHECKED_AT,
  PUBLISHED_COMPETITOR_PRICING,
  publishedPlanCost,
  SMARTWAIVER_PRICING,
  SMARTWAIVER_PRICING_FOOTNOTE,
  TABLE_VOLUME,
} from "../src/lib/competitor-pricing.ts";

async function source(path) {
  return readFile(new URL(`../${path}`, import.meta.url), "utf8");
}

const [homepage, calculator] = await Promise.all([
  source("src/app/page.tsx"),
  source("src/components/marketing/savings-calculator.tsx"),
]);

assert.equal(PRICING_CHECKED_AT, "September 10, 2026");
assert.equal(
  SMARTWAIVER_PRICING_FOOTNOTE,
  "Smartwaiver prices reflect their pricing effective October 8, 2026.",
);
assert.equal(TABLE_VOLUME, 1_000);
assert.equal(PUBLISHED_COMPETITOR_PRICING.length, 3);
assert.equal(COMPARABLE_COMPETITORS.length, 2);

for (const competitor of PUBLISHED_COMPETITOR_PRICING) {
  assert.match(competitor.sourceUrl, /^https:\/\//);
  assert.ok(competitor.priceSummary.length > 0);
  assert.ok(competitor.thousandSummary.length > 0);
}

const smartwaiver = COMPARABLE_COMPETITORS.find(
  (competitor) => competitor.name === "Smartwaiver",
);
const waiverFile = COMPARABLE_COMPETITORS.find(
  (competitor) => competitor.name === "WaiverFile",
);
assert.ok(smartwaiver);
assert.ok(waiverFile);

// Table summaries are derived from the same plans the chart uses.
assert.equal(smartwaiver.plans, SMARTWAIVER_PRICING.plans);
assert.equal(smartwaiver.priceSummary, "$22–$205 verified volume tiers");
assert.equal(smartwaiver.thousandSummary, "$160/mo");
assert.equal(waiverFile.priceSummary, "$19–$249 by monthly volume");
assert.equal(waiverFile.thousandSummary, "$149/mo");
for (const competitor of COMPARABLE_COMPETITORS) {
  assert.equal(
    competitor.thousandSummary,
    `$${publishedPlanCost(competitor.plans, TABLE_VOLUME)}/mo`,
  );
}

assert.equal(publishedPlanCost(waiverFile.plans, 150), 19);
assert.equal(publishedPlanCost(waiverFile.plans, 151), 49);
assert.equal(publishedPlanCost(waiverFile.plans, 701), 149);
assert.equal(publishedPlanCost(waiverFile.plans, 1_000), 149);
assert.equal(publishedPlanCost(waiverFile.plans, 4_001), null);

assert.match(homepage, /PUBLISHED_COMPETITOR_PRICING\.map/);
assert.match(homepage, /href=\{competitor\.sourceUrl\}/);
assert.match(homepage, /Plans and features differ/);
assert.match(homepage, /\{PRICING_CHECKED_AT\}/);
assert.match(calculator, /\{PRICING_CHECKED_AT\}/);
assert.match(calculator, /publishedPlanCost\(competitor\.plans, volume\)/);
assert.match(calculator, /no\s+interpolation/i);
assert.doesNotMatch(calculator, /slope|atThousand|entry \+/);
for (const [name, text] of [["homepage", homepage], ["calculator", calculator]]) {
  assert.doesNotMatch(text, /through Oct(ober)? 7|Announced on September 8|<select/, name);
}

console.log(
  "marketing pricing contracts passed (shared sources, discrete tiers, disclosures)",
);

const volumes = [100, 101, 125, 200, 201, 300, 301, 600, 601, 1000, 2500];
const expected = [22, 41, 41, 41, 60, 60, 110, 110, 160, 160, 205];
volumes.forEach((volume, i) =>
  assert.equal(publishedPlanCost(SMARTWAIVER_PRICING.plans, volume), expected[i], "Smartwaiver at " + volume),
);
assert.equal(publishedPlanCost(SMARTWAIVER_PRICING.plans, 2501), null);
assert.equal(publishedPlanCost([...SMARTWAIVER_PRICING.plans].reverse(), 125), 41);
assert.ok(!SMARTWAIVER_PRICING.plans.some((p) => p.name === "Premier"));
assert.equal(SMARTWAIVER_PRICING.announcedOn, "2026-09-08");
assert.equal(SMARTWAIVER_PRICING.effectiveFrom, "2026-10-08");
assert.equal(publishedPlanCost([{ monthlyWaivers: 200, monthlyUsd: 50 }, { monthlyWaivers: 300, monthlyUsd: 40 }], 125), 40);
assert.equal(publishedPlanCost([], 100), null);
assert.equal(publishedPlanCost(smartwaiver.plans, NaN), null);
assert.doesNotMatch(calculator, /volume\) \?\? 0/);

// Yearly savings the calculator shows: (competitor - $19) * 12, floored at 0.
const savings = (volume) =>
  COMPARABLE_COMPETITORS.map((c) => Math.max(0, (publishedPlanCost(c.plans, volume) - 19) * 12));
assert.deepEqual(savings(100), [36, 0]);
assert.deepEqual(savings(500), [1092, 840]);
assert.deepEqual(savings(1000), [1692, 1560]);
console.log("PASS: tier boundaries, 125, unknown coverage, unsorted tiers, lowest price and yearly savings.");

for (const slug of ['smartwaiver-pricing', 'smartwaiver-alternatives', 'waiver-software-cost', 'flatwaiver-vs-smartwaiver', 'waiver-software-for-climbing-gyms']) {
 const article = await source('content/blog/' + slug + '.mdx');
 assert.match(article, /September 8, 2026/);
 assert.match(article, /October 8, 2026/);
 const expectedModified = slug === 'waiver-software-for-climbing-gyms' ? '2026-10-02' : slug === 'smartwaiver-pricing' ? '2026-09-11' : '2026-09-10';
 assert.ok(article.includes('dateModified: "' + expectedModified + '"'), slug + ' modification date');
 assert.doesNotMatch(article, /re-prices|re-pricing|custom above|Every volume-priced tool/);
}
// The Smartwaiver pricing article still shows the pre-October 8 column next to
// the current one; these historical values exist only to check that table.
const PRE_OCTOBER_ARTICLE_PRICES = { Basic: 19, Growth: 37, Starter: 55, Professional: 105, Business: 155, Premium: 199 };
const pricingArticle = await source('content/blog/smartwaiver-pricing.mdx');
assert.match(pricingArticle, /Upgrading starts a new billing cycle, with credit for unused days on the previous plan\./);
for (const plan of SMARTWAIVER_PRICING.plans) {
 const row = '| ' + plan.name + ' | ' + plan.monthlyWaivers.toLocaleString('en-US') + ' | $' + PRE_OCTOBER_ARTICLE_PRICES[plan.name] + ' | $' + plan.monthlyUsd + ' |';
 assert.ok(pricingArticle.includes(row), row);
}
console.log('PASS: article dates, complete verified pricing table and corrected upgrade wording.');
