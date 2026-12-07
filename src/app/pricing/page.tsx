import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight, Check } from "lucide-react";
import { MarketingHeader, MarketingFooter } from "@/components/marketing-chrome";
import { Button } from "@/components/ui/button";
import { APP } from "@/lib/config";
import { SMARTWAIVER_PRICING, SMARTWAIVER_PRICING_CHECKED } from "@/lib/competitor-pricing";

const title = `Waiver Software Pricing: $${APP.priceMonthlyUsd}/mo, Unlimited Waivers | ${APP.name}`;
const description = `Simple waiver software pricing: one plan, $${APP.priceMonthlyUsd}/month, unlimited signed waivers. No per-waiver fees, no tiers, no add-ons. Compare costs vs. Smartwaiver.`;
const url = `${APP.siteUrl}/pricing`;

export const metadata: Metadata = {
  title, description,
  alternates: { canonical: url },
  openGraph: { title, description, url, type: "website", siteName: APP.name,
    images: [{ url: `${APP.siteUrl}/opengraph-image`, alt: `${APP.name} digital waivers` }] },
  twitter: { card: "summary_large_image", title, description, images: [`${APP.siteUrl}/opengraph-image`] },
};

const price = APP.priceMonthlyUsd;

/** Only features that exist in the product today. */
const FEATURES = [
  "Unlimited signed waivers, waiver templates and storage",
  "Electronic signatures on any phone, tablet or computer",
  "Signing links, QR codes and kiosk mode for a front-desk tablet",
  "AI conversion of the PDF waiver you already use",
  "Minor and guardian signing",
  "Group signing: one signer adds the other participants",
  "Version locking: every signature is tied to the exact text signed",
  "Tamper-evident signed PDFs with an evidence page and SHA-256 hash",
  "Search, filter and download signed waivers",
  "CSV export, available even after you cancel",
  "Email copies for signers and signed-waiver notifications for you",
  "Waiver expiry and renewal reminders",
  "Front-desk check-in",
  "Signing page in 10 languages",
  "Your logo and brand color on signing pages",
  "Team members with owner, admin, staff and viewer roles",
  "API access and webhooks",
];

// ── Smartwaiver comparison, derived from the single source of competitor prices ──

const plans = SMARTWAIVER_PRICING.plans;
function planNamed(name: (typeof plans)[number]["name"]) {
  return plans.find((plan) => plan.name === name)!;
}
const largest = plans[plans.length - 1];
const ROWS = (["Basic", "Starter", "Business", "Premium"] as const).map((name) => {
  const plan = planNamed(name);
  return { label: `Up to ${plan.monthlyWaivers.toLocaleString("en-US")}`, smartwaiver: `$${plan.monthlyUsd}/mo (${plan.name})` };
});

/** Yearly difference vs. FlatWaiver, computed from the published monthly price. */
const SAVINGS = (["Business", "Premium"] as const).map((name) => {
  const plan = planNamed(name);
  return { plan, perYear: (plan.monthlyUsd - price) * 12 };
});
const [leadSavings, ...otherSavings] = SAVINGS;

// ── FAQ: visible text and FAQPage JSON-LD come from the same strings ──

const LEGAL_LINK_TEXT = "our guide to online waivers";
const FAQS: { q: string; a: string; link?: { text: string; href: string } }[] = [
  {
    q: "Is it really unlimited?",
    a: `Yes. $${price}/month covers unlimited signed waivers, waiver templates and storage. There are no per-waiver fees and no overage charges. Fair use applies only to abuse, such as automated spam.`,
  },
  {
    q: "Are there any setup fees?",
    a: `No. There is no setup or onboarding fee. You upload the waiver you already use, review it and publish it yourself. The only charge is the $${price}/month plan.`,
  },
  {
    q: "Can I cancel anytime?",
    a: "Yes. Cancel whenever you like. After you cancel, you can still search, download and export every signed waiver.",
  },
  {
    q: "Is there a free trial?",
    a: `Yes. Every account starts with a ${APP.trialDays}-day free trial with every feature included. No credit card is required to start.`,
  },
  {
    q: "Do you charge per location?",
    a: `No. Pricing is per ${APP.name} account, not per location or per device. You can use the same signing links, QR codes and kiosk mode at every location you run.`,
  },
  {
    q: "Are online waivers legally binding?",
    a: `In the US, electronic signatures are recognized under the federal ESIGN Act and UETA. ${APP.name} records the consent, identity and integrity evidence commonly used to support enforceability. We provide the tool, not legal advice, so have a lawyer review your waiver text. Read more in ${LEGAL_LINK_TEXT}.`,
    link: { text: LEGAL_LINK_TEXT, href: "/blog/online-waivers" },
  },
];

const STRUCTURED_DATA = {
  "@context": "https://schema.org",
  "@graph": [
    {
      "@type": "BreadcrumbList",
      itemListElement: [
        { "@type": "ListItem", position: 1, name: "Home", item: `${APP.siteUrl}/` },
        { "@type": "ListItem", position: 2, name: "Pricing", item: url },
      ],
    },
    {
      "@type": "FAQPage",
      mainEntity: FAQS.map((faq) => ({
        "@type": "Question",
        name: faq.q,
        acceptedAnswer: { "@type": "Answer", text: faq.a },
      })),
    },
  ],
};

const heading = "text-2xl font-bold tracking-tight sm:text-3xl";
const copy = "mt-4 text-base leading-7 text-muted-foreground";
const section = "border-t border-border py-12 sm:py-16";

function TrialButton() {
  return <Button size="lg" render={<Link href="/signup" />}>Start free {APP.trialDays}-day trial <ArrowRight className="size-4" aria-hidden="true" /></Button>;
}

function FaqAnswer({ a, link }: { a: string; link?: { text: string; href: string } }) {
  if (!link) return <>{a}</>;
  const [before, after] = a.split(link.text);
  return <>{before}<Link href={link.href} className="underline underline-offset-4">{link.text}</Link>{after}</>;
}

export default function PricingPage() {
  return <>
    <MarketingHeader />
    <main className="mx-auto w-full max-w-6xl px-4 sm:px-6">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(STRUCTURED_DATA).replace(/</g, "\\u003c") }} />

      <section className="py-10 sm:py-16">
        <nav aria-label="Breadcrumb" className="mb-8 text-sm text-muted-foreground"><Link href="/" className="hover:underline">Home</Link> / <span aria-current="page">Pricing</span></nav>
        <div className="grid items-center gap-10 lg:grid-cols-[1.3fr_1fr]">
          <div>
            <p className="text-sm font-semibold text-primary">Pricing</p>
            <h1 className="mt-4 text-4xl font-extrabold leading-tight tracking-tight sm:text-5xl">Waiver software pricing: one plan, ${price}/month</h1>
            <p className="mt-6 max-w-2xl text-lg leading-8 text-muted-foreground">Unlimited signed waivers, every feature included, cancel anytime. Your bill stays the same in your quietest month and your busiest one.</p>
            <div className="mt-7 flex flex-wrap gap-3"><TrialButton /></div>
            <p className="mt-3 text-sm text-muted-foreground">No credit card required. New to {APP.name}? See how our <Link href="/" className="underline underline-offset-4">online waiver software</Link> works.</p>
          </div>
          <aside aria-label="Plan summary" className="rounded-3xl border border-primary/15 bg-primary/5 p-6 sm:p-8">
            <p className="text-xs font-semibold uppercase tracking-widest text-primary">Everything, unlimited</p>
            <p className="mt-3 text-5xl font-extrabold tracking-tight">${price}<span className="text-base font-normal text-muted-foreground"> / month</span></p>
            <p className="mt-2 text-sm text-muted-foreground">Flat. No tiers, no volume bands, no overage fees.</p>
            <ul className="mt-5 space-y-2 text-sm">{["Unlimited signed waivers", "Unlimited waiver templates", "Unlimited storage"].map((item) => <li key={item} className="flex gap-2"><Check className="size-5 shrink-0 text-primary" aria-hidden="true" />{item}</li>)}</ul>
          </aside>
        </div>
      </section>

      <section className={section}>
        <h2 className={heading}>Everything included in one plan</h2>
        <p className={copy}>There are no add-ons or feature gates. Every account gets the full product.</p>
        <ul className="mt-8 grid gap-3 sm:grid-cols-2">{FEATURES.map((item) => <li key={item} className="flex gap-2.5 leading-6"><Check className="mt-0.5 size-5 shrink-0 text-primary" aria-hidden="true" />{item}</li>)}</ul>
      </section>

      <section className={section}>
        <h2 className={heading}>FlatWaiver vs. Smartwaiver: cost at your volume</h2>
        <p className={copy}>Smartwaiver prices its plans by monthly waiver volume. {APP.name} has one price at every volume.</p>
        <div className="mt-8 overflow-x-auto rounded-2xl border border-border">
          <table className="w-full min-w-120 text-left text-sm">
            <thead className="bg-muted/60"><tr><th scope="col" className="px-4 py-3 font-semibold">Monthly waivers</th><th scope="col" className="px-4 py-3 font-semibold">Smartwaiver</th><th scope="col" className="px-4 py-3 font-semibold">{APP.name}</th></tr></thead>
            <tbody>
              {ROWS.map((row) => <tr key={row.label} className="border-t border-border"><th scope="row" className="px-4 py-3 font-medium">{row.label}</th><td className="px-4 py-3">{row.smartwaiver}</td><td className="px-4 py-3 font-semibold text-primary">${price}/mo</td></tr>)}
              <tr className="border-t border-border"><th scope="row" className="px-4 py-3 font-medium">{largest.monthlyWaivers.toLocaleString("en-US")}+</th><td className="px-4 py-3">Enterprise (custom pricing)</td><td className="px-4 py-3 font-semibold text-primary">${price}/mo</td></tr>
            </tbody>
          </table>
        </div>
        <p className="mt-3 text-sm text-muted-foreground">Smartwaiver prices from <a href="https://www.smartwaiver.com/pricing" rel="nofollow noopener" target="_blank" className="underline underline-offset-4">smartwaiver.com/pricing</a>, monthly billing, checked {SMARTWAIVER_PRICING_CHECKED}.</p>
        <p className="mt-4 text-sm">For the full tier-by-tier breakdown, read <Link href="/blog/smartwaiver-pricing" className="underline underline-offset-4">Smartwaiver pricing explained</Link>, or <Link href="/blog/waiver-software-cost" className="underline underline-offset-4">see how waiver software pricing compares across vendors</Link>.</p>
      </section>

      <section className={section}>
        <h2 className={heading}>What you save per year</h2>
        <p className={copy}>At Smartwaiver {leadSavings.plan.name} volume (up to {leadSavings.plan.monthlyWaivers.toLocaleString("en-US")} waivers a month): (${leadSavings.plan.monthlyUsd} − ${price}) × 12 = <strong className="text-foreground">${leadSavings.perYear.toLocaleString("en-US")}/year</strong>.</p>
        {otherSavings.map(({ plan, perYear }) => <p key={plan.name} className="mt-2 text-base leading-7 text-muted-foreground">At {plan.name} volume (up to {plan.monthlyWaivers.toLocaleString("en-US")} waivers a month): (${plan.monthlyUsd} − ${price}) × 12 = <strong className="text-foreground">${perYear.toLocaleString("en-US")}/year</strong>.</p>)}
      </section>

      <section className={section}>
        <h2 className={heading}>Pricing FAQ</h2>
        <div className="mt-8 space-y-3">
          {FAQS.map((faq) => <details key={faq.q} className="group rounded-xl border border-border bg-card px-5 open:pb-5">
            <summary className="flex cursor-pointer list-none items-center justify-between gap-4 py-4 font-semibold [&::-webkit-details-marker]:hidden">{faq.q}<span aria-hidden className="text-xl font-light text-muted-foreground transition-transform duration-200 group-open:rotate-45">+</span></summary>
            <p className="text-sm leading-relaxed text-muted-foreground"><FaqAnswer a={faq.a} link={faq.link} /></p>
          </details>)}
        </div>
      </section>

      <section className={`${section} mb-16 text-center`}>
        <h2 className={heading}>Unlimited waivers. ${price}/month. Flat.</h2>
        <p className={`${copy} mx-auto max-w-xl`}>Upload the waiver you already use and start collecting signatures today.</p>
        <div className="mt-7 flex justify-center"><TrialButton /></div>
        <p className="mt-3 text-sm text-muted-foreground">{APP.trialDays}-day free trial. No credit card required.</p>
      </section>
    </main>
    <MarketingFooter />
  </>;
}
