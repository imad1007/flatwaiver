import { Suspense } from "react";
import Link from "next/link";
import { ArrowRight, Check, FilePlus2, Send, Sparkles } from "lucide-react";
import { createClient } from "@/lib/supabase/server";
import { getOrgCaller } from "@/lib/auth";
import { localDateKey } from "@/lib/daily-counts";
import { getActivitySeries, monthStartInZone, parseActivityRange, type ActivityRange } from "@/lib/dashboard-activity";
import { getOrgTimezone } from "@/lib/org-timezone";
import { channelLabel, formatSignedAt, formatSignedAtFull } from "@/lib/signature-format";
import { DashboardKpis, DashboardKpisSkeleton } from "@/components/dashboard-kpis";
import { EmptyState } from "@/components/empty-state";
import { GettingStarted, type GuideStep } from "@/components/getting-started";
import { SignaturesChart } from "@/components/signatures-chart";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { DataLoadError } from "@/components/data-load-error";
import { cn } from "@/lib/utils";

const RANGE_LABELS: Record<ActivityRange, string> = { "30d": "last 30 days", month: "this month", all: "all time" };

export default async function DashboardPage({ searchParams }: { searchParams: Promise<{ range?: string }> }) {
  const [supabase, caller, params] = await Promise.all([createClient(), getOrgCaller(), searchParams]);
  // Business timezone: "today", this month and the chart buckets are org-local.
  const timeZone = await getOrgTimezone(caller?.orgId);
  const range = parseActivityRange(params.range);
  const now = new Date();
  // "This month" uses the same timezone as the KPI cards and the chart.
  const monthStart = monthStartInZone(now, timeZone);

  const [results, series] = await Promise.all([Promise.all([
    supabase.from("signed_waivers").select("id", { count: "exact", head: true }).gte("signed_at", monthStart.toISOString()),
    supabase.from("signed_waivers").select("id", { count: "exact", head: true }),
    supabase.from("signed_waivers").select("id", { count: "exact", head: true }).eq("flagged", true).gte("signed_at", monthStart.toISOString()),
    supabase.from("signed_waivers").select("id, signer_name, flagged, signed_at, signing_channel, template_id").order("signed_at", { ascending: false }).limit(8),
    supabase.from("waiver_templates").select("id, name, status"),
    supabase.from("organizations").select("branding").maybeSingle(),
  ]), getActivitySeries(caller?.orgId ?? null, timeZone, range, now)]);

  if (results.some((result) => result.error)) {
    console.error("Dashboard data load failed", results.filter((result) => result.error).map((result) => result.error));
    return (
      <div>
        <h1 className="text-2xl font-bold">Dashboard</h1>
        <DataLoadError className="mt-6" retryHref="/dashboard" title="We couldn't load your dashboard" description="Your account data is still safe. Try loading the dashboard again." />
      </div>
    );
  }

  const [
    { count: signedThisMonth }, { count: totalSigned },
    { count: flaggedThisMonth }, { data: recent }, { data: templates },
    { data: org },
  ] = results;

  const templateNames = new Map((templates ?? []).map((template) => [template.id, template.name]));
  const publishedCount = (templates ?? []).filter((template) => template.status === "published").length;
  const firstDraft = (templates ?? []).find((template) => template.status === "draft");
  const firstPublished = (templates ?? []).find((template) => template.status === "published");
  const branding = (org?.branding ?? null) as { logo_path?: string } | null;
  const guideSteps: GuideStep[] = [
    { key: "create", title: "Create your first waiver", description: "Upload the PDF you already use — AI converts it into a signable form.", href: templates?.length ? "/waivers" : "/waivers/new", cta: "New waiver", done: Boolean(templates?.length) },
    { key: "publish", title: "Review and publish it", description: "Check the clauses and publish to lock the exact wording to every signature.", href: firstDraft ? `/waivers/${firstDraft.id}` : "/waivers", cta: "Review and publish", done: publishedCount > 0 },
    { key: "brand", title: "Add your logo", description: "Add your logo to the signing page and signed PDF.", href: "/settings/branding", cta: "Add branding", done: Boolean(branding?.logo_path) },
    { key: "collect", title: "Collect your first signature", description: "Share the link, print the QR code, or open kiosk mode at the front desk.", href: firstPublished ? `/waivers/${firstPublished.id}/share` : "/waivers", cta: "Get signing link", done: (totalSigned ?? 0) > 0 },
  ];

  const { channelCounts } = series;
  const monthStartDate = localDateKey(monthStart, timeZone);
  const shareHref = firstPublished ? `/waivers/${firstPublished.id}/share` : "/waivers";

  return (
    <div className="space-y-8">
      <div className="space-y-4">
      <section aria-labelledby="dashboard-heading" className="overflow-hidden rounded-2xl border border-border bg-card shadow-card">
        <div className="flex flex-col gap-5 px-5 py-6 sm:flex-row sm:items-center sm:justify-between sm:px-7">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.18em] text-primary">Your day at a glance</p>
            <h1 id="dashboard-heading" className="mt-2 text-2xl font-bold tracking-tight sm:text-3xl">Ready for a great day.</h1>
            <p className="mt-1.5 text-sm text-muted-foreground">Today&apos;s signing activity and front-desk progress in one place.</p>
          </div>
          <Button variant="outline" render={<Link href="/waivers/new" />}><Sparkles className="size-4 text-primary" />New waiver</Button>
        </div>
      </section>

      <Suspense fallback={<DashboardKpisSkeleton />}>
        <DashboardKpis />
      </Suspense>
      </div>

      <GettingStarted steps={guideSteps} />

      <section aria-labelledby="activity-heading" className="rounded-2xl border border-border bg-card p-5 shadow-card sm:p-6">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
          <div><h2 id="activity-heading" className="font-bold">Signing activity</h2><p className="mt-1 text-sm text-muted-foreground">{series.subtitle}</p></div>
          <div className="flex flex-wrap items-center gap-2">
            <RangeToggle active={range} thisMonth={signedThisMonth ?? 0} allTime={totalSigned ?? 0} />
            {(flaggedThisMonth ?? 0) > 0 && (
              <Link href={`/signatures?flagged=1&from=${monthStartDate}`} className="rounded-full bg-amber-500/10 px-3 py-1.5 text-xs text-amber-700 hover:bg-amber-500/20 dark:text-amber-300">
                <strong className="font-semibold">{(flaggedThisMonth ?? 0).toLocaleString()}</strong> flagged
              </Link>
            )}
          </div>
        </div>
        <div className="mt-5">
          {series.error ? (
            <p className="flex h-50 items-center justify-center text-sm text-muted-foreground sm:h-60">We couldn&apos;t load this chart. Try again in a moment.</p>
          ) : (
            <SignaturesChart key={range} days={series.buckets} granularity={series.granularity} rangeLabel={RANGE_LABELS[range]} emptyHref={shareHref} />
          )}
        </div>
        {series.total > 0 && <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1 border-t border-border pt-4 text-xs text-muted-foreground">{(["link", "qr", "kiosk"] as const).filter((channel) => channelCounts[channel] > 0).map((channel) => <span key={channel}><strong className="font-semibold text-foreground">{channelCounts[channel]}</strong> via {channel}</span>)}</div>}
      </section>

      <section aria-labelledby="recent-signatures-heading" className="overflow-hidden rounded-2xl border border-border bg-card shadow-card">
        <div className="flex items-center justify-between gap-4 border-b border-border px-5 py-4 sm:px-6">
          <div><h2 id="recent-signatures-heading" className="font-bold">Recent signatures</h2><p className="mt-0.5 text-sm text-muted-foreground">The latest completed waivers across your business.</p></div>
          <Link href="/signatures" className="inline-flex items-center gap-1 text-sm font-semibold text-primary hover:underline">View all<ArrowRight className="size-3.5" /></Link>
        </div>
        {!recent?.length ? (
          <div className="p-5 sm:p-6">
            {publishedCount === 0 ? (
              <EmptyState icon={FilePlus2} title="Your first waiver is five minutes away" description="Upload the PDF you already use, review it, and publish your signing link." action={<Button size="lg" render={<Link href="/waivers/new" />}>Create your first waiver</Button>} />
            ) : (
              <EmptyState icon={Send} title="Your waiver is live — now share it" description="Send the link, print the QR code, or open kiosk mode. New signatures will appear here." action={<Button size="lg" render={<Link href={firstPublished ? `/waivers/${firstPublished.id}/share` : "/waivers"} />}>Get your signing link</Button>} />
            )}
          </div>
        ) : (
          <>
            <div className="divide-y divide-border md:hidden">
              {recent.map((signature) => <RecentSignatureCard key={signature.id} signature={signature} waiverName={templateNames.get(signature.template_id)} timeZone={timeZone} />)}
            </div>
            <div className="hidden overflow-x-auto md:block">
              <table className="w-full min-w-[680px] text-left text-sm">
                <thead className="bg-muted/35 text-[11px] uppercase tracking-wider text-muted-foreground"><tr><th className="px-6 py-3 font-semibold">Participant</th><th className="px-5 py-3 font-semibold">Waiver</th><th className="px-5 py-3 font-semibold">Channel</th><th className="px-5 py-3 font-semibold">Status</th><th className="px-6 py-3 text-right font-semibold">Signed</th></tr></thead>
                <tbody className="divide-y divide-border">
                  {recent.map((signature) => (
                    <tr key={signature.id} className="transition-colors hover:bg-muted/25">
                      <td className="px-6 py-3.5"><Link href={`/signatures/${signature.id}`} className="flex items-center gap-3 font-semibold hover:underline"><Initials name={signature.signer_name} /><span className="max-w-48 truncate">{signature.signer_name}</span></Link></td>
                      <td className="max-w-56 truncate px-5 py-3.5 text-muted-foreground">{templateNames.get(signature.template_id) ?? "Waiver"}</td>
                      <td className="px-5 py-3.5"><Badge variant="secondary">{channelLabel(signature.signing_channel)}</Badge></td>
                      <td className="px-5 py-3.5"><StatusBadge flagged={signature.flagged} /></td>
                      <td className="whitespace-nowrap px-6 py-3.5 text-right text-muted-foreground" title={formatSignedAtFull(signature.signed_at, timeZone)}>{formatSignedAt(signature.signed_at, timeZone)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </section>
    </div>
  );
}

function Initials({ name }: { name: string }) {
  const initials = name.split(/\s+/).filter(Boolean).slice(0, 2).map((part) => part[0]).join("").toUpperCase() || "?";
  return <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-primary/10 text-xs font-bold text-primary">{initials}</span>;
}

function StatusBadge({ flagged }: { flagged: boolean }) {
  return flagged ? <span className="inline-flex rounded-full bg-amber-500/10 px-2.5 py-1 text-xs font-semibold text-amber-700 dark:text-amber-300">Flagged</span> : <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/10 px-2.5 py-1 text-xs font-semibold text-emerald-700 dark:text-emerald-300"><Check className="size-3" />Signed</span>;
}

function RecentSignatureCard({ signature, waiverName, timeZone }: { signature: { id: string; signer_name: string; flagged: boolean; signed_at: string; signing_channel: string }; waiverName?: string; timeZone: string }) {
  return (
    <Link href={`/signatures/${signature.id}`} className="block p-4 transition-colors hover:bg-muted/25">
      <div className="flex items-start gap-3"><Initials name={signature.signer_name} /><div className="min-w-0 flex-1"><div className="flex items-start justify-between gap-3"><p className="truncate font-semibold">{signature.signer_name}</p><StatusBadge flagged={signature.flagged} /></div><p className="mt-1 truncate text-sm text-muted-foreground">{waiverName ?? "Waiver"}</p><div className="mt-2 flex items-center justify-between gap-3 text-xs text-muted-foreground"><Badge variant="secondary">{channelLabel(signature.signing_channel)}</Badge><time dateTime={signature.signed_at} title={formatSignedAtFull(signature.signed_at, timeZone)}>{formatSignedAt(signature.signed_at, timeZone)}</time></div></div></div>
    </Link>
  );
}

/**
 * Chart range switcher. Plain links driven by ?range=, so the chart stays
 * server-rendered and each view can be linked to; scroll={false} keeps the
 * page where it is when switching.
 */
function RangeToggle({ active, thisMonth, allTime }: { active: ActivityRange; thisMonth: number; allTime: number }) {
  const items: { range: ActivityRange; label: React.ReactNode; name: string }[] = [
    { range: "30d", label: "Last 30 days", name: "Last 30 days" },
    { range: "month", label: <><strong className="font-semibold tabular-nums">{thisMonth.toLocaleString()}</strong> this month</>, name: `This month, ${thisMonth} signed` },
    { range: "all", label: <><strong className="font-semibold tabular-nums">{allTime.toLocaleString()}</strong> all time</>, name: `All time, ${allTime} signed` },
  ];
  return (
    <nav aria-label="Chart range" className="inline-flex rounded-full bg-muted p-0.5 text-xs">
      {items.map((item) => {
        const selected = item.range === active;
        return (
          <Link
            key={item.range}
            href={item.range === "30d" ? "/dashboard" : `/dashboard?range=${item.range}`}
            scroll={false}
            aria-label={item.name}
            aria-current={selected ? "true" : undefined}
            className={cn(
              "rounded-full px-3 py-1.5 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
              selected ? "bg-card text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground",
            )}
          >
            {item.label}
          </Link>
        );
      })}
    </nav>
  );
}
