/** When Smartwaiver's monthly-billing prices below were last re-checked on smartwaiver.com/pricing. */
export const SMARTWAIVER_PRICING_CHECKED = "December 2026";
/** When the WaiverFile and WaiverForever figures were last verified. */
export const OTHER_VENDORS_PRICING_CHECKED = "September 2026";

/** Source note shown under the homepage chart and savings calculator. */
export const SMARTWAIVER_PRICING_FOOTNOTE =
  `Smartwaiver prices checked ${SMARTWAIVER_PRICING_CHECKED}. WaiverFile and WaiverForever prices as of ${OTHER_VENDORS_PRICING_CHECKED}.`;
export const SMARTWAIVER_ANNOUNCEMENT_URL = "https://support.smartwaiver.com/hc/en-us/articles/48619421464845-Smartwaiver-Subscription-Pricing-Update-Overview-FAQs";

/** Volume used for the comparison table's "N waivers/month costs" column. */
export const TABLE_VOLUME = 1_000;

/**
 * Smartwaiver's self-serve monthly plans as listed on smartwaiver.com/pricing
 * (checked December 3, 2026). Above Premium, Smartwaiver quotes Enterprise
 * pricing, which is custom and so not listed here.
 */
export const SMARTWAIVER_PRICING = {
  plans: [
    { name: "Basic", monthlyWaivers: 100, monthlyUsd: 22 },
    { name: "Starter", monthlyWaivers: 300, monthlyUsd: 60 },
    { name: "Business", monthlyWaivers: 1_000, monthlyUsd: 160, annualUsd: 1_580 },
    { name: "Premium", monthlyWaivers: 2_500, monthlyUsd: 205 },
  ],
} as const;

export interface PublishedPlan {
  monthlyWaivers: number;
  monthlyUsd: number;
}

export interface PublishedCompetitorPricing {
  name: string;
  sourceUrl: string;
  priceSummary: string;
  thousandSummary: string;
  plans?: readonly PublishedPlan[];
}

const WAIVERFILE_PLANS = [
  { monthlyWaivers: 150, monthlyUsd: 19 },
  { monthlyWaivers: 400, monthlyUsd: 49 },
  { monthlyWaivers: 700, monthlyUsd: 89 },
  { name: "Premium", monthlyWaivers: 1_300, monthlyUsd: 149 },
  { name: "Elite", monthlyWaivers: 4_000, monthlyUsd: 249 },
] as const;

/**
 * The table and the slider chart both read from this list, and every
 * tier-priced summary below is derived from `plans`, so the two can't disagree.
 */
export const PUBLISHED_COMPETITOR_PRICING = [
  {
    name: "Smartwaiver",
    sourceUrl: "https://www.smartwaiver.com/pricing",
    priceSummary: `${priceRange(SMARTWAIVER_PRICING.plans)} verified volume tiers`,
    thousandSummary: monthlyCostLabel(SMARTWAIVER_PRICING.plans, TABLE_VOLUME),
    plans: SMARTWAIVER_PRICING.plans,
  },
  {
    name: "WaiverForever",
    sourceUrl: "https://www.waiverforever.com/pricing",
    priceSummary: "$19–$129 base + usage",
    thousandSummary: "Variable usage fee",
  },
  {
    name: "WaiverFile",
    sourceUrl: "https://www.waiverfile.com/Pricing.aspx",
    priceSummary: `${priceRange(WAIVERFILE_PLANS)} by monthly volume`,
    thousandSummary: monthlyCostLabel(WAIVERFILE_PLANS, TABLE_VOLUME),
    plans: WAIVERFILE_PLANS,
  },
] as const satisfies readonly PublishedCompetitorPricing[];

export type ComparableCompetitor =
  (typeof PUBLISHED_COMPETITOR_PRICING)[number] & {
    plans: readonly PublishedPlan[];
  };

export const COMPARABLE_COMPETITORS = PUBLISHED_COMPETITOR_PRICING.filter(
  (competitor): competitor is ComparableCompetitor => "plans" in competitor,
);

/** Return the least expensive published plan that covers the requested volume. */
export function publishedPlanCost(
  plans: readonly PublishedPlan[],
  monthlyWaivers: number,
): number | null {
  if (!Number.isFinite(monthlyWaivers) || monthlyWaivers < 0) return null;
  const covering = plans.filter((plan) => monthlyWaivers <= plan.monthlyWaivers);
  return covering.length ? Math.min(...covering.map((plan) => plan.monthlyUsd)) : null;
}

function priceRange(plans: readonly PublishedPlan[]): string {
  const prices = plans.map((plan) => plan.monthlyUsd);
  return `$${Math.min(...prices)}–$${Math.max(...prices)}`;
}

function monthlyCostLabel(plans: readonly PublishedPlan[], volume: number): string {
  const cost = publishedPlanCost(plans, volume);
  return cost === null ? "Not verified" : `$${cost}/mo`;
}

// ─── Blog cost comparisons ──────────────────────────────────────────────────
// Used by the pricing blog posts (cost at volume, worked examples, FAQ). Only
// Smartwaiver was re-checked in December 2026; the other vendors keep the
// figures and source dates they were last verified with.


export interface VendorPlan extends PublishedPlan {
  name?: string;
}

export interface CostVendor {
  id: "smartwaiver" | "waiverfile" | "waiversign";
  name: string;
  sourceUrl?: string;
  checkedOn: string;
  plans: readonly VendorPlan[];
  /** Charge per waiver above a plan's allowance; absent = must move up a tier. */
  overagePerWaiverUsd?: number;
}

export const COST_VENDORS: readonly CostVendor[] = [
  {
    id: "smartwaiver",
    name: "Smartwaiver",
    sourceUrl: "https://www.smartwaiver.com/pricing",
    checkedOn: SMARTWAIVER_PRICING_CHECKED,
    plans: SMARTWAIVER_PRICING.plans,
  },
  {
    id: "waiverfile",
    name: "WaiverFile",
    sourceUrl: "https://www.waiverfile.com/Pricing.aspx",
    checkedOn: "September 2026",
    plans: WAIVERFILE_PLANS,
    overagePerWaiverUsd: 0.5,
  },
  {
    id: "waiversign",
    name: "WaiverSign",
    checkedOn: "July 2026",
    plans: [
      { monthlyWaivers: 100, monthlyUsd: 19 },
      { monthlyWaivers: 250, monthlyUsd: 49 },
      { monthlyWaivers: 1_000, monthlyUsd: 149 },
      { name: "Business Plus", monthlyWaivers: 2_500, monthlyUsd: 189 },
    ],
    overagePerWaiverUsd: 0.15,
  },
];

/** WaiverForever prices a base fee plus usage; its usage rate isn't recorded, so no totals are computed. */
export const WAIVERFOREVER_PRICING = {
  name: "WaiverForever",
  sourceUrl: "https://www.waiverforever.com/pricing",
  checkedOn: "September 2026",
  freePlan: "Starter",
  includedSubmissions: 50,
  basePlans: [
    { name: "Essential", monthlyUsd: 19 },
    { name: "Standard", monthlyUsd: 39 },
    { name: "Scale", monthlyUsd: 129 },
  ],
} as const;

export interface VolumeCost {
  monthlyUsd: number;
  plan: VendorPlan;
  /** Waivers billed as overage on top of the plan's allowance. */
  overageWaivers: number;
}

/**
 * Cheapest way to cover `volume` waivers a month: a plan whose allowance covers
 * it, or (where the vendor charges overage) a smaller plan plus per-waiver fees.
 * Null when no published plan covers the volume (e.g. custom/Enterprise pricing).
 */
export function cheapestMonthlyCost(vendor: CostVendor, volume: number): VolumeCost | null {
  let best: VolumeCost | null = null;
  for (const plan of vendor.plans) {
    const extra = Math.max(0, volume - plan.monthlyWaivers);
    if (extra > 0 && vendor.overagePerWaiverUsd === undefined) continue;
    const cost = Math.round((plan.monthlyUsd + extra * (vendor.overagePerWaiverUsd ?? 0)) * 100) / 100;
    if (!best || cost < best.monthlyUsd) best = { monthlyUsd: cost, plan, overageWaivers: extra };
  }
  return best;
}
