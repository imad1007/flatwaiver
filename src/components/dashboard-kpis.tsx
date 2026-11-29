import Link from "next/link";
import { cookies } from "next/headers";
import { CalendarDays, CircleCheck, ClipboardCheck, PenLine, type LucideIcon } from "lucide-react";
import { getOrgCaller } from "@/lib/auth";
import { computeDelta, isValidTimeZone, TIMEZONE_COOKIE, type DeltaTone } from "@/lib/dashboard-delta";
import { getDashboardKpis, type DashboardKpis as Kpis } from "@/lib/dashboard-kpis";
import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { TimezoneSync } from "@/components/timezone-sync";
import { cn } from "@/lib/utils";

const UNAVAILABLE: Kpis = {
  signedToday: null,
  signedYesterday: null,
  signed30d: null,
  signedPrev30d: null,
  checkedInToday: null,
  checkedInYesterday: null,
  liveWaivers: null,
};

const GRID = "grid gap-4 sm:grid-cols-2 lg:grid-cols-4";

interface Badge {
  label: string;
  tone: DeltaTone;
  tooltip?: string;
}

interface KpiCardProps {
  href: string;
  icon: LucideIcon;
  label: string;
  value: number | null;
  badge: Badge;
  accessibleName: string;
}

/** Four KPI cards under the dashboard header. Never throws: failed metrics render "—". */
export async function DashboardKpis() {
  const cookieZone = (await cookies()).get(TIMEZONE_COOKIE)?.value;
  const decoded = cookieZone ? safeDecode(cookieZone) : undefined;
  // No business timezone is stored, so "today" follows the browser's zone
  // (synced into a cookie by TimezoneSync); UTC until that cookie exists.
  const timeZone = isValidTimeZone(decoded) ? decoded : "UTC";

  let kpis = UNAVAILABLE;
  try {
    const caller = await getOrgCaller();
    if (caller) kpis = await getDashboardKpis(caller.orgId, timeZone);
  } catch (error) {
    console.error("Dashboard KPIs failed to load", error);
  }

  const cards: KpiCardProps[] = [
    comparedCard({ href: "/signatures", icon: PenLine, label: "Signed today", current: kpis.signedToday, previous: kpis.signedYesterday, comparison: "vs yesterday" }),
    comparedCard({ href: "/signatures", icon: CalendarDays, label: "Signed (30 days)", current: kpis.signed30d, previous: kpis.signedPrev30d, comparison: "vs previous 30 days" }),
    comparedCard({ href: "/checkin", icon: ClipboardCheck, label: "Checked in today", current: kpis.checkedInToday, previous: kpis.checkedInYesterday, comparison: "vs yesterday" }),
    {
      href: "/waivers",
      icon: CircleCheck,
      label: "Live waivers",
      value: kpis.liveWaivers,
      badge: kpis.liveWaivers === null ? { label: "—", tone: "neutral" } : { label: "Live", tone: "neutral", tooltip: "Published waivers ready to sign" },
      accessibleName: kpis.liveWaivers === null ? "Live waivers: unavailable" : `Live waivers: ${kpis.liveWaivers.toLocaleString()} published`,
    },
  ];

  return (
    <>
      <TimezoneSync serverTimeZone={timeZone} />
      <ul aria-label="Key metrics" className={GRID}>
        {cards.map((card) => (
          <li key={card.label}>
            <KpiCard {...card} />
          </li>
        ))}
      </ul>
    </>
  );
}

/** Same footprint as the loaded cards, shown while the counts stream in. */
export function DashboardKpisSkeleton() {
  return (
    <div role="status" aria-label="Loading key metrics" className={GRID}>
      {[0, 1, 2, 3].map((item) => (
        <Card key={item} className={CARD_CLASSES}>
          <div className="flex items-center justify-between gap-3">
            <Skeleton className="h-4 w-28" />
            <Skeleton className="h-5 w-12 rounded-full" />
          </div>
          <Skeleton className="h-9 w-16" />
        </Card>
      ))}
    </div>
  );
}

function comparedCard({
  href,
  icon,
  label,
  current,
  previous,
  comparison,
}: {
  href: string;
  icon: LucideIcon;
  label: string;
  current: number | null;
  previous: number | null;
  comparison: string;
}): KpiCardProps {
  if (current === null || previous === null) {
    return { href, icon, label, value: current, badge: { label: "—", tone: "neutral", tooltip: comparison }, accessibleName: `${label}: unavailable` };
  }
  const delta = computeDelta(current, previous);
  const value = current.toLocaleString();
  const accessibleName =
    delta.label === "—" ? `${label}: ${value}, no activity in either period` : `${label}: ${value}, ${delta.spoken} ${comparison}`;
  return { href, icon, label, value: current, badge: { label: delta.label, tone: delta.tone, tooltip: comparison }, accessibleName };
}

const CARD_CLASSES = "gap-3 px-4 shadow-sm ring-border sm:px-5 sm:py-5";

const TONE_CLASSES: Record<DeltaTone, string> = {
  positive: "bg-emerald-500/10 text-emerald-700 dark:bg-emerald-400/10 dark:text-emerald-300",
  negative: "bg-red-500/10 text-red-700 dark:bg-red-400/10 dark:text-red-300",
  // Lighter fill in light mode keeps muted text ≥ 4.5:1 (AA) at 12px.
  neutral: "bg-muted/60 text-muted-foreground dark:bg-muted",
};

function KpiCard({ href, icon: Icon, label, value, badge, accessibleName }: KpiCardProps) {
  return (
    <Link
      href={href}
      aria-label={accessibleName}
      className="group block rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
    >
      <Card className={cn(CARD_CLASSES, "h-full transition-shadow group-hover:ring-foreground/25")}>
        <div className="flex items-center justify-between gap-3">
          <span className="flex min-w-0 items-center gap-2 text-[13px] font-medium text-muted-foreground">
            <Icon className="size-4 shrink-0" aria-hidden />
            <span className="truncate">{label}</span>
          </span>
          <span
            title={badge.tooltip}
            className={cn("shrink-0 rounded-full px-2 py-0.5 text-xs font-medium tabular-nums", TONE_CLASSES[badge.tone])}
          >
            {badge.label}
          </span>
        </div>
        <p className="text-3xl font-semibold tracking-tight text-foreground tabular-nums">
          {value === null ? "—" : value.toLocaleString()}
        </p>
      </Card>
    </Link>
  );
}

function safeDecode(value: string): string | undefined {
  try {
    return decodeURIComponent(value);
  } catch {
    return undefined;
  }
}
