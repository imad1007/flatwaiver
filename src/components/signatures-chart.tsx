"use client";

import { useEffect, useId, useRef, useState, type PointerEvent } from "react";
import Link from "next/link";
import type { DayCount, Granularity } from "@/lib/daily-counts";

export type { DayCount, Granularity };

/** Plot padding inside the SVG, in px (left leaves room for y labels). */
const PAD = { top: 12, right: 8, bottom: 26, left: 30 };
const MAX_Y_TICKS = 4;
/** Below this 30-day total the chart shows the "fills in" overlay. */
const SPARSE_TOTAL = 3;

const asDate = (iso: string) => new Date(`${iso}T00:00:00Z`);
const formatDay = (iso: string) => asDate(iso).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
const formatMonth = (iso: string) => asDate(iso).toLocaleDateString("en-US", { month: "short", year: "numeric", timeZone: "UTC" });

/** Axis label for a bucket start: "Nov 30" for days/weeks, "Nov '26" for months. */
function axisLabel(iso: string, granularity: Granularity) {
  if (granularity !== "month") return formatDay(iso);
  return `${asDate(iso).toLocaleDateString("en-US", { month: "short", timeZone: "UTC" })} ’${iso.slice(2, 4)}`;
}

/** Tooltip / summary name for a bucket: "Nov 30", "Week of Nov 24", "Nov 2026". */
function bucketName(iso: string, granularity: Granularity) {
  if (granularity === "week") return `Week of ${formatDay(iso)}`;
  if (granularity === "month") return formatMonth(iso);
  return formatDay(iso);
}

const peakPhrase = (iso: string, granularity: Granularity) =>
  granularity === "week" ? `in the week of ${formatDay(iso)}` : granularity === "month" ? `in ${formatMonth(iso)}` : `on ${formatDay(iso)}`;

/** Integer y-axis from 0 with at most MAX_Y_TICKS ticks (1/2/5 × 10ⁿ steps). */
function yAxis(maxCount: number) {
  const dataMax = Math.max(1, maxCount);
  const raw = dataMax / (MAX_Y_TICKS - 1);
  const pow = 10 ** Math.floor(Math.log10(raw));
  const step = Math.max(1, [1, 2, 5, 10].map((m) => m * pow).find((v) => v >= raw) ?? raw);
  const top = step * Math.ceil(dataMax / step);
  const ticks: number[] = [];
  for (let v = 0; v <= top; v += step) ticks.push(v);
  return { top, ticks };
}

/**
 * Monotone cubic interpolation (Fritsch–Carlson, as d3.curveMonotoneX): the
 * curve never overshoots between points, so it can't dip below 0.
 */
function monotonePath(points: readonly [number, number][]): string {
  const n = points.length;
  if (n === 0) return "";
  if (n === 1) return `M${points[0][0]},${points[0][1]}`;
  const tangents = new Array<number>(n).fill(0);
  for (let i = 1; i < n - 1; i++) {
    const [x0, y0] = points[i - 1];
    const [x1, y1] = points[i];
    const [x2, y2] = points[i + 1];
    const h0 = x1 - x0;
    const h1 = x2 - x1;
    const s0 = (y1 - y0) / h0;
    const s1 = (y2 - y1) / h1;
    const p = (s0 * h1 + s1 * h0) / (h0 + h1);
    tangents[i] = (Math.sign(s0) + Math.sign(s1)) * Math.min(Math.abs(s0), Math.abs(s1), 0.5 * Math.abs(p)) || 0;
  }
  const end = (a: [number, number], b: [number, number], t: number) => {
    const h = b[0] - a[0];
    return h ? (3 * (b[1] - a[1])) / h / 2 - t / 2 : t;
  };
  tangents[0] = n > 2 ? end(points[0], points[1], tangents[1]) : (points[1][1] - points[0][1]) / (points[1][0] - points[0][0]);
  tangents[n - 1] = n > 2 ? end(points[n - 2], points[n - 1], tangents[n - 2]) : tangents[0];

  let d = `M${points[0][0]},${points[0][1]}`;
  for (let i = 0; i < n - 1; i++) {
    const [x0, y0] = points[i];
    const [x1, y1] = points[i + 1];
    const dx = (x1 - x0) / 3;
    d += `C${x0 + dx},${y0 + dx * tangents[i]},${x1 - dx},${y1 - dx * tangents[i + 1]},${x1},${y1}`;
  }
  return d;
}

/**
 * Signing activity as a single-series area chart (custom SVG, no chart
 * library). `days` holds one entry per bucket (day, week or month start),
 * oldest first. Brand line + soft gradient, dashed horizontal grid, integer
 * y-axis, ~5 labels with the current bucket always shown. Hover or tap shows
 * one dot and a tooltip. No animation, so reduced-motion needs no special case.
 */
export function SignaturesChart({
  days,
  emptyHref,
  granularity = "day",
  rangeLabel = "last 30 days",
}: {
  days: DayCount[];
  emptyHref: string;
  granularity?: Granularity;
  rangeLabel?: string;
}) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ width: 0, height: 0 });
  const [active, setActive] = useState<number | null>(null);
  const gradientId = `fw-activity-${useId().replace(/[^a-zA-Z0-9_-]/g, "")}`;

  useEffect(() => {
    const el = wrapRef.current;
    if (!el) return;
    const observer = new ResizeObserver(([entry]) => {
      const { width, height } = entry.contentRect;
      setSize({ width: Math.round(width), height: Math.round(height) });
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const n = days.length;
  const total = days.reduce((sum, d) => sum + d.count, 0);
  const peakIndex = days.reduce((best, d, i) => (d.count >= days[best].count && d.count > 0 ? i : best), 0);
  const peak = days[peakIndex];
  const summary =
    total === 0
      ? `Signing activity, ${rangeLabel}: no waivers signed`
      : `Signing activity, ${rangeLabel}: ${total} waiver${total === 1 ? "" : "s"} signed, peak ${peak.count} ${peakPhrase(peak.date, granularity)}`;

  const { top, ticks } = yAxis(Math.max(0, ...days.map((d) => d.count)));
  const plotW = Math.max(0, size.width - PAD.left - PAD.right);
  const plotH = Math.max(0, size.height - PAD.top - PAD.bottom);
  const baseY = PAD.top + plotH;
  const xAt = (i: number) => PAD.left + (n > 1 ? (i / (n - 1)) * plotW : plotW / 2);
  const yAt = (v: number) => PAD.top + plotH - (v / top) * plotH;
  const points = days.map((d, i) => [xAt(i), yAt(d.count)] as [number, number]);
  const line = monotonePath(points);
  const area = n ? `${line}L${xAt(n - 1)},${baseY}L${xAt(0)},${baseY}Z` : "";

  // ~5 evenly spaced labels, counted back from the current bucket so it is
  // always shown (weekly steps for daily data).
  const labelStep = granularity === "day" ? 7 : Math.max(1, Math.ceil((n - 1) / 4));
  const labelIndexes = Array.from({ length: 5 }, (_, k) => n - 1 - k * labelStep).filter((i) => i >= 0);

  const pickDay = (event: PointerEvent<SVGRectElement>) => {
    const rect = event.currentTarget.getBoundingClientRect();
    const x = event.clientX - rect.left;
    const index = n > 1 ? Math.round((x / rect.width) * (n - 1)) : 0;
    setActive(Math.min(n - 1, Math.max(0, index)));
  };

  const activeDay = active === null ? null : days[active];
  const tooltipLeft = active === null ? 0 : Math.min(size.width - 64, Math.max(64, xAt(active)));

  return (
    <div className="relative">
      <div ref={wrapRef} role="img" aria-label={summary} className="relative h-[200px] w-full sm:h-[240px]">
        {size.width > 0 && (
          <svg width={size.width} height={size.height} className="block text-primary" aria-hidden>
            <defs>
              <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="currentColor" stopOpacity={0.2} />
                <stop offset="100%" stopColor="currentColor" stopOpacity={0} />
              </linearGradient>
            </defs>

            {/* y gridlines + labels */}
            {ticks.map((tick) => (
              <g key={tick}>
                <line x1={PAD.left} x2={PAD.left + plotW} y1={yAt(tick)} y2={yAt(tick)} className="stroke-border" strokeWidth={1} strokeDasharray="3 4" />
                <text x={PAD.left - 8} y={yAt(tick)} textAnchor="end" dominantBaseline="middle" className="fill-muted-foreground text-[10px] tabular-nums">
                  {tick}
                </text>
              </g>
            ))}

            {/* x labels */}
            {labelIndexes.map((i) => {
              const x = xAt(i);
              const anchor = i === n - 1 ? "end" : x - PAD.left < 24 ? "start" : "middle";
              return (
                <text key={days[i].date} x={x} y={baseY + 16} textAnchor={anchor} className="fill-muted-foreground text-[10px]">
                  {axisLabel(days[i].date, granularity)}
                </text>
              );
            })}

            <path d={area} fill={`url(#${gradientId})`} />
            <path d={line} fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" />
            {/* A single bucket has no line to draw: always mark the point. */}
            {n === 1 && active === null && <circle cx={xAt(0)} cy={yAt(days[0].count)} r={4.5} className="fill-primary stroke-card" strokeWidth={2} />}

            {activeDay && active !== null && (
              <>
                <line x1={xAt(active)} x2={xAt(active)} y1={PAD.top} y2={baseY} className="stroke-border" strokeWidth={1} />
                <circle cx={xAt(active)} cy={yAt(activeDay.count)} r={4.5} className="fill-primary stroke-card" strokeWidth={2} />
              </>
            )}

            {/* hit area for hover / tap */}
            <rect
              x={PAD.left}
              y={0}
              width={plotW}
              height={size.height}
              fill="transparent"
              style={{ touchAction: "pan-y" }}
              onPointerMove={pickDay}
              onPointerDown={pickDay}
              onPointerLeave={(event) => {
                if (event.pointerType === "mouse") setActive(null);
              }}
            />
          </svg>
        )}

        {activeDay && active !== null && (
          <div
            aria-hidden
            className="pointer-events-none absolute z-10 -translate-x-1/2 -translate-y-full whitespace-nowrap rounded-md border border-border bg-popover px-2.5 py-1.5 text-xs text-popover-foreground shadow-md"
            style={{ left: tooltipLeft, top: Math.max(0, yAt(activeDay.count) - 10) }}
          >
            <span className="font-medium">{bucketName(activeDay.date, granularity)}</span>
            <span className="text-muted-foreground"> · {activeDay.count} signed</span>
          </div>
        )}
      </div>

      {total < SPARSE_TOTAL && (
        <div className="pointer-events-none absolute inset-x-0 top-0 flex h-[200px] items-center justify-center pb-6 sm:h-[240px]">
          <div className="pointer-events-auto rounded-lg border border-border bg-card/90 px-4 py-2.5 text-center shadow-sm backdrop-blur-sm">
            <p className="text-sm text-muted-foreground">Your chart fills in as waivers get signed.</p>
            <Link href={emptyHref} className="mt-1 inline-block text-xs font-semibold text-primary hover:underline">
              Get your signing link
            </Link>
          </div>
        </div>
      )}
    </div>
  );
}
