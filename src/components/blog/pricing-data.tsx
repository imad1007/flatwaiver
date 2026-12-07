import { APP } from "@/lib/config";
import {
  COST_VENDORS,
  SMARTWAIVER_PRICING,
  SMARTWAIVER_PRICING_CHECKED,
  SMARTWAIVER_STORAGE_PLAN,
  WAIVERFOREVER_PRICING,
  cheapestMonthlyCost,
  type CostVendor,
  type VolumeCost,
} from "@/lib/competitor-pricing";

/**
 * MDX components for the pricing blog posts. Every price they print comes from
 * lib/competitor-pricing (and APP for FlatWaiver), so a price change there
 * updates the posts, /pricing and the homepage together — never type a
 * competitor price into the MDX itself.
 */

type VendorId = CostVendor["id"];
/** MDX here strips {expressions} from props, so numbers arrive as strings. */
type Num = number | string;
type SmartwaiverPlanName = (typeof SMARTWAIVER_PRICING.plans)[number]["name"];

const FLAT = APP.priceMonthlyUsd;
const DEFAULT_VOLUMES = [100, 300, 1_000, 2_500];

const usd = (n: number) => (Number.isInteger(n) ? `$${n.toLocaleString("en-US")}` : `$${n.toFixed(2)}`);
const count = (n: number) => n.toLocaleString("en-US");
const perWaiver = (monthly: number, volume: number) => {
  const v = monthly / volume;
  return v >= 0.01 ? `$${v.toFixed(2)}` : `$${v.toFixed(3)}`;
};

function vendor(id: VendorId): CostVendor {
  const v = COST_VENDORS.find((x) => x.id === id);
  if (!v) throw new Error(`Unknown vendor ${id}`);
  return v;
}
function swPlan(name: SmartwaiverPlanName) {
  return SMARTWAIVER_PRICING.plans.find((p) => p.name === name)!;
}
function cost(id: VendorId, volume: number): VolumeCost | null {
  return cheapestMonthlyCost(vendor(id), volume);
}
function howItPrices(v: CostVendor, c: VolumeCost | null): string {
  if (!c) return "Custom pricing (Enterprise)";
  const tier = c.plan.name ? `${c.plan.name} (${count(c.plan.monthlyWaivers)} incl.)` : `${count(c.plan.monthlyWaivers)}-waiver tier`;
  return c.overageWaivers > 0 && v.overagePerWaiverUsd !== undefined
    ? `${tier} + ${count(c.overageWaivers)} × ${usd(v.overagePerWaiverUsd)}`
    : tier;
}

// ─── Inline values ──────────────────────────────────────────────────────────

export const SwPrice = ({ plan }: { plan: SmartwaiverPlanName }) => <>{usd(swPlan(plan).monthlyUsd)}</>;
export const SwWaivers = ({ plan }: { plan: SmartwaiverPlanName }) => <>{count(swPlan(plan).monthlyWaivers)}</>;
export const SwPerWaiver = ({ plan, volume }: { plan: SmartwaiverPlanName; volume: Num }) => <>{perWaiver(swPlan(plan).monthlyUsd, Number(volume))}</>;
export const SwChecked = () => <>{SMARTWAIVER_PRICING_CHECKED}</>;
export const SwStoragePrice = () => <>{usd(SMARTWAIVER_STORAGE_PLAN.monthlyUsd)}</>;
export const SwStorageChecked = () => <>{SMARTWAIVER_STORAGE_PLAN.checkedOn}</>;
export function SwAnnual({ plan }: { plan: SmartwaiverPlanName }) {
  const p = swPlan(plan);
  return <>{"annualUsd" in p ? usd(p.annualUsd) : "—"}</>;
}
export const FlatPrice = () => <>{usd(FLAT)}</>;
export const VendorChecked = ({ vendor: id }: { vendor: VendorId | "waiverforever" }) => <>{id === "waiverforever" ? WAIVERFOREVER_PRICING.checkedOn : vendor(id).checkedOn}</>;
export const Overage = ({ vendor: id }: { vendor: VendorId }) => <>{usd(vendor(id).overagePerWaiverUsd ?? 0)}</>;
export const OverageCost = ({ vendor: id, waivers }: { vendor: VendorId; waivers: Num }) => <>{usd(Number(waivers) * (vendor(id).overagePerWaiverUsd ?? 0))}</>;
/** Price of the plan with exactly this allowance. */
export function TierPrice({ vendor: id, waivers }: { vendor: VendorId; waivers: Num }) {
  return <>{usd(vendor(id).plans.find((p) => p.monthlyWaivers === Number(waivers))!.monthlyUsd)}</>;
}
export function CostAt({ vendor: id, volume }: { vendor: VendorId; volume: Num }) {
  const c = cost(id, Number(volume));
  return <>{c ? usd(c.monthlyUsd) : "custom pricing"}</>;
}
/** "$189–$249": cheapest-to-dearest tiered price across vendors at this volume. */
export function TieredCostRange({ volume }: { volume: Num }) {
  const costs = COST_VENDORS.map((v) => cheapestMonthlyCost(v, Number(volume))?.monthlyUsd).filter((c): c is number => c !== undefined);
  return <>{`${usd(Math.min(...costs))}–${usd(Math.max(...costs))}`}</>;
}
/** Highest published self-serve tier price in the comparison. */
export function TopTierPrice() {
  return <>{usd(Math.max(...COST_VENDORS.flatMap((v) => v.plans.map((p) => p.monthlyUsd))))}</>;
}
/** "($205 − $19) × 12 = $2,232" */
export function AnnualGapMath({ vendor: id, volume }: { vendor: VendorId; volume: Num }) {
  const c = cost(id, Number(volume))!;
  return <>{`(${usd(c.monthlyUsd)} − ${usd(FLAT)}) × 12 = ${usd((c.monthlyUsd - FLAT) * 12)}`}</>;
}

// ─── Tables ─────────────────────────────────────────────────────────────────

const wrap = "my-6 overflow-x-auto rounded-xl border border-border";
const table = "w-full border-collapse text-left text-sm";
const thead = "border-b border-border bg-muted/50 text-muted-foreground";
const th = "whitespace-nowrap px-4 py-3 font-medium";
const td = "border-b border-border/60 px-4 py-3 align-top text-foreground/90";
const sub = "block text-xs text-muted-foreground";
const note = "-mt-3 text-xs leading-relaxed text-muted-foreground";

export function SmartwaiverPlansTable() {
  const plans = SMARTWAIVER_PRICING.plans;
  const top = plans[plans.length - 1];
  return (
    <div className={wrap}>
      <table className={table}>
        <thead className={thead}><tr><th className={th}>Smartwaiver plan</th><th className={th}>Waivers per month</th><th className={th}>Monthly price</th><th className={th}>Cost per waiver at the limit</th></tr></thead>
        <tbody>
          {plans.map((p) => (
            <tr key={p.name}><td className={td}>{p.name}</td><td className={td}>{count(p.monthlyWaivers)}</td><td className={td}>{usd(p.monthlyUsd)}</td><td className={td}>{perWaiver(p.monthlyUsd, p.monthlyWaivers)}</td></tr>
          ))}
          <tr><td className={td}>Enterprise</td><td className={td}>{count(top.monthlyWaivers)}+</td><td className={td}>Custom pricing</td><td className={td}>—</td></tr>
        </tbody>
      </table>
    </div>
  );
}

export function SmartwaiverUpgradeTable() {
  const plans = SMARTWAIVER_PRICING.plans;
  return (
    <div className={wrap}>
      <table className={table}>
        <thead className={thead}><tr><th className={th}>Volume boundary</th><th className={th}>Plans</th><th className={th}>Monthly difference</th></tr></thead>
        <tbody>
          {plans.slice(1).map((p, i) => (
            <tr key={p.name}><td className={td}>{count(plans[i].monthlyWaivers + 1)}</td><td className={td}>{plans[i].name} → {p.name}</td><td className={td}>{usd(p.monthlyUsd - plans[i].monthlyUsd)}</td></tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function tierList(v: CostVendor) {
  return v.plans.map((p) => `${usd(p.monthlyUsd)}/mo: ${count(p.monthlyWaivers)}`).join(" · ");
}

export function TierPricingTable() {
  const rows = (["smartwaiver", "waiverfile"] as const).map(vendor);
  return (
    <div className={wrap}>
      <table className={table}>
        <thead className={thead}><tr><th className={th}>Vendor</th><th className={th}>Monthly price: waivers included</th><th className={th}>Above the top tier</th><th className={th}>Prices as of</th></tr></thead>
        <tbody>
          {rows.map((v) => (
            <tr key={v.id}><td className={td}>{v.name}</td><td className={td}>{tierList(v)}</td><td className={td}>{v.overagePerWaiverUsd !== undefined ? `${usd(v.overagePerWaiverUsd)} per extra waiver` : "Enterprise (custom pricing)"}</td><td className={td}>{v.checkedOn}</td></tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function MeteredPricingTable() {
  const ws = vendor("waiversign");
  const wf = vendor("waiverfile");
  const wfv = WAIVERFOREVER_PRICING;
  return (
    <div className={wrap}>
      <table className={table}>
        <thead className={thead}><tr><th className={th}>Vendor</th><th className={th}>Structure</th><th className={th}>Prices as of</th></tr></thead>
        <tbody>
          <tr><td className={td}>{ws.name}</td><td className={td}>{ws.plans.map((p) => `${usd(p.monthlyUsd)}/mo (${count(p.monthlyWaivers)} incl.)`).join(" → ")}, <strong className="font-semibold text-foreground">plus {usd(ws.overagePerWaiverUsd!)} per additional waiver</strong> on each tier</td><td className={td}>{ws.checkedOn}</td></tr>
          <tr><td className={td}>{wf.name}</td><td className={td}>Tier allowance, then <strong className="font-semibold text-foreground">{usd(wf.overagePerWaiverUsd!)} per additional waiver</strong></td><td className={td}>{wf.checkedOn}</td></tr>
          <tr><td className={td}>{wfv.name}</td><td className={td}>Free {wfv.freePlan} plan; paid base fees: {wfv.basePlans.map((p) => `${p.name} ${usd(p.monthlyUsd)}`).join(", ")}/month, with {wfv.includedSubmissions} included submissions, then usage charges</td><td className={td}>{wfv.checkedOn}</td></tr>
        </tbody>
      </table>
    </div>
  );
}

function SourcesNote() {
  return (
    <p className={note}>
      Monthly billing, before taxes and discounts. Smartwaiver prices checked {SMARTWAIVER_PRICING_CHECKED}; {COST_VENDORS.filter((v) => v.id !== "smartwaiver").map((v) => `${v.name} as of ${v.checkedOn}`).join(", ")}; {WAIVERFOREVER_PRICING.name} as of {WAIVERFOREVER_PRICING.checkedOn} (its usage rate isn’t published here, so no total is shown). {APP.name} is a flat {usd(FLAT)}/month.
    </p>
  );
}

export function CostAtVolumeTable({ volumes = DEFAULT_VOLUMES }: { volumes?: number[] }) {
  const rows = COST_VENDORS.map((v) => ({ v, costs: volumes.map((vol) => cheapestMonthlyCost(v, vol)) }));
  const flatLabel = `${APP.name} (flat rate)`;
  return (
    <>
      <div className={wrap}>
        <table className={table}>
          <thead className={thead}><tr><th className={th}>Waivers per month</th>{volumes.map((vol) => <th key={vol} className={th}>{count(vol)}</th>)}</tr></thead>
          <tbody>
            <tr><td colSpan={volumes.length + 1} className={`${td} bg-muted/30 font-semibold text-foreground`}>Monthly cost</td></tr>
            {rows.map(({ v, costs }) => (
              <tr key={v.id}><td className={td}>{v.name}</td>{costs.map((c, i) => <td key={volumes[i]} className={td}>{c ? usd(c.monthlyUsd) : "Custom"}<span className={sub}>{howItPrices(v, c)}</span></td>)}</tr>
            ))}
            <tr><td className={td}>{WAIVERFOREVER_PRICING.name}</td>{volumes.map((vol) => <td key={vol} className={td}>Base + usage</td>)}</tr>
            <tr><td className={td}>{flatLabel}</td>{volumes.map((vol) => <td key={vol} className={td}>{usd(FLAT)}<span className={sub}>Unlimited</span></td>)}</tr>
            <tr><td colSpan={volumes.length + 1} className={`${td} bg-muted/30 font-semibold text-foreground`}>Cost per waiver</td></tr>
            {rows.map(({ v, costs }) => (
              <tr key={`${v.id}-per`}><td className={td}>{v.name}</td>{costs.map((c, i) => <td key={volumes[i]} className={td}>{c ? perWaiver(c.monthlyUsd, volumes[i]) : "—"}</td>)}</tr>
            ))}
            <tr><td className={td}>{flatLabel}</td>{volumes.map((vol) => <td key={vol} className={td}>{perWaiver(FLAT, vol)}</td>)}</tr>
          </tbody>
        </table>
      </div>
      <SourcesNote />
    </>
  );
}

export function WorkedExampleTable({ volume: raw }: { volume: Num }) {
  const volume = Number(raw);
  const rows = [
    ...COST_VENDORS.map((v) => {
      const c = cheapestMonthlyCost(v, volume);
      return { name: v.name, how: howItPrices(v, c), monthly: c?.monthlyUsd ?? null };
    }),
    { name: APP.name, how: "Flat rate", monthly: FLAT },
  ].sort((a, b) => (a.monthly ?? Infinity) - (b.monthly ?? Infinity));
  return (
    <>
      <div className={wrap}>
        <table className={table}>
          <thead className={thead}><tr><th className={th}>Tool</th><th className={th}>How it prices at {count(volume)}/mo</th><th className={th}>Monthly cost</th></tr></thead>
          <tbody>
            {rows.map((r) => <tr key={r.name}><td className={td}>{r.name}</td><td className={td}>{r.how}</td><td className={td}>{r.monthly === null ? "Custom" : usd(r.monthly)}</td></tr>)}
            <tr><td className={td}>{WAIVERFOREVER_PRICING.name}</td><td className={td}>Selected base plan + usage past included submissions</td><td className={td}>Verify base + usage total</td></tr>
          </tbody>
        </table>
      </div>
      <SourcesNote />
    </>
  );
}

// ─── FAQ (visible text and FAQPage JSON-LD from the same strings) ───────────

function waiverCostFaqs() {
  const tiered = (volume: number) => COST_VENDORS.map((v) => cheapestMonthlyCost(v, volume)).filter((c): c is VolumeCost => c !== null);
  const range = (volume: number) => {
    const costs = tiered(volume).map((c) => c.monthlyUsd);
    return `${usd(Math.min(...costs))}–${usd(Math.max(...costs))}`;
  };
  const high = DEFAULT_VOLUMES[DEFAULT_VOLUMES.length - 1];
  const highCosts = COST_VENDORS.map((v) => ({ v, c: cheapestMonthlyCost(v, high) })).filter((x): x is { v: CostVendor; c: VolumeCost } => x.c !== null);
  const cheapestTiered = highCosts.reduce((a, b) => (b.c.monthlyUsd < a.c.monthlyUsd ? b : a));
  const metered = COST_VENDORS.filter((v) => v.overagePerWaiverUsd !== undefined);
  return [
    {
      q: "How much does waiver software cost per month?",
      a: `Paid waiver software usually costs ${range(DEFAULT_VOLUMES[0])} a month at ${count(DEFAULT_VOLUMES[0])} waivers and ${range(high)} at ${count(high)} waivers, because most vendors price by monthly volume. Flat-rate plans cost the same at every volume (${usd(FLAT)} a month in this comparison).`,
    },
    {
      q: "Is there free waiver software?",
      a: `Yes, with limits. ${WAIVERFOREVER_PRICING.name} offers a free ${WAIVERFOREVER_PRICING.freePlan} plan, and generic form and e-signature tools have free tiers. Free plans usually cap monthly volume and may lack waiver-specific features such as kiosk mode, guardian signing and tamper-evident records, so check the limits before relying on one.`,
    },
    {
      q: "What's the cheapest waiver software for high volume?",
      a: `At high volume, flat-rate pricing is usually cheapest because the price doesn't rise with waiver count. At ${count(high)} waivers a month, the lowest volume-tier price in this comparison is ${usd(cheapestTiered.c.monthlyUsd)} (${cheapestTiered.v.name}), while a flat-rate plan costs ${usd(FLAT)}.`,
    },
    {
      q: "Do waiver apps charge per waiver?",
      a: `Some do. Most vendors sell monthly tiers with a waiver allowance and move you up a tier when you exceed it. Others add a fee for each waiver beyond the allowance, such as ${metered.map((v) => `${usd(v.overagePerWaiverUsd!)} (${v.name})`).join(" or ")} per extra waiver. Flat-rate tools charge one price regardless of volume.`,
    },
  ];
}

export function WaiverCostFaq() {
  const faqs = waiverCostFaqs();
  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    mainEntity: faqs.map((f) => ({ "@type": "Question", name: f.q, acceptedAnswer: { "@type": "Answer", text: f.a } })),
  };
  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd).replace(/</g, "\\u003c") }} />
      {faqs.map((f) => (
        <div key={f.q}>
          <h3 className="mt-8 scroll-mt-24 text-xl font-semibold">{f.q}</h3>
          <p className="mt-4 leading-relaxed text-foreground/90">{f.a}</p>
        </div>
      ))}
    </>
  );
}

export const pricingDataComponents = {
  SwPrice, SwWaivers, SwPerWaiver, SwChecked, SwStoragePrice, SwStorageChecked, SwAnnual,
  FlatPrice, VendorChecked, Overage, OverageCost, TierPrice, CostAt, TieredCostRange, TopTierPrice, AnnualGapMath,
  SmartwaiverPlansTable, SmartwaiverUpgradeTable, TierPricingTable, MeteredPricingTable, CostAtVolumeTable, WorkedExampleTable,
  WaiverCostFaq,
};
