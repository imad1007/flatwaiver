import { Suspense } from "react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { ChevronLeft, ChevronRight, FileSignature } from "lucide-react";
import { createClient } from "@/lib/supabase/server";
import { getOrgCaller } from "@/lib/auth";
import { getRequestTimeZone } from "@/lib/dashboard-kpis";
import { channelLabel, formatSignedAt, formatSignedAtFull, signatureHasMinor } from "@/lib/signature-format";
import {
  PAGE_SIZE,
  exportParams,
  filtersToParams,
  hasActiveFilters,
  pageItems,
  parseSignatureFilters,
  showingRange,
  type SignatureFilters,
} from "@/lib/signature-filters";
import { listSignatures } from "@/lib/signatures-list";
import { EmptyState } from "@/components/empty-state";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { DataLoadError } from "@/components/data-load-error";
import { SignatureExportButtons } from "@/components/signature-export-buttons";
import { SignatureFilterBar } from "@/components/signatures/signature-filter-bar";
import { SignaturesTable, type SignatureRowView } from "@/components/signatures/signatures-table";
import { TimezoneSync } from "@/components/timezone-sync";
import { cn } from "@/lib/utils";

type SearchParams = Record<string, string | string[] | undefined>;

export default async function SignaturesPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const [params, supabase, timeZone, caller] = await Promise.all([searchParams, createClient(), getRequestTimeZone(), getOrgCaller()]);
  if (!caller) redirect("/login?next=/signatures");
  const filters = parseSignatureFilters(params);

  const { data: waivers, error: waiversError } = await supabase
    .from("waiver_templates")
    .select("id, name")
    .eq("org_id", caller.orgId)
    .order("name");

  return (
    <div>
      <TimezoneSync serverTimeZone={timeZone} />
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-bold">Signatures</h1>
        <Link href="/signatures/renewals" className="rounded-md border border-input px-4 py-2 text-sm font-semibold hover:border-ring">
          Renewals
        </Link>
      </div>

      <SignatureFilterBar filters={filters} waivers={waiversError ? [] : (waivers ?? [])} />

      {/* Keyed by the filters, so every change shows the skeleton while the server re-queries. */}
      <Suspense key={filtersToParams(filters).toString()} fallback={<ResultsSkeleton />}>
        <SignatureResults orgId={caller.orgId} filters={filters} timeZone={timeZone} />
      </Suspense>
    </div>
  );
}

async function SignatureResults({ orgId, filters, timeZone }: { orgId: string; filters: SignatureFilters; timeZone: string }) {
  const supabase = await createClient();
  const { rows, total, error } = await listSignatures(supabase, orgId, filters, timeZone);

  if (error) {
    console.error("Signatures list query failed", error);
    return (
      <DataLoadError
        className="mt-6"
        retryHref="/signatures"
        title="We couldn't load your signatures"
        description="Your records are still safe. Try loading the list again."
      />
    );
  }

  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  // Out-of-range page (e.g. after filters shrank the set): go to the last page.
  if (total > 0 && filters.page > totalPages) {
    redirect(`/signatures?${filtersToParams(filters, { page: totalPages }).toString()}`);
  }

  const filtered = hasActiveFilters(filters);
  if (total === 0) {
    return filtered ? (
      <div className="mt-6 rounded-xl border border-border px-4 py-12 text-center">
        <p className="text-sm text-muted-foreground">No signatures match these filters.</p>
        <Link href="/signatures" className="mt-2 inline-block text-sm font-semibold text-primary underline underline-offset-4">
          Clear filters
        </Link>
      </div>
    ) : (
      <EmptyState
        className="mt-8"
        icon={FileSignature}
        title="No signatures yet"
        description="Share your waiver link to start collecting."
        action={<Button size="lg" render={<Link href="/waivers" />}>Get your signing link</Button>}
      />
    );
  }

  const view: SignatureRowView[] = rows.map((row) => ({
    id: row.id,
    name: row.signer_name,
    email: row.signer_email,
    guardianName: row.guardian_name ?? row.participants?.find((p) => p.is_minor && p.guardian_name)?.guardian_name ?? null,
    minor: signatureHasMinor(row),
    flagged: row.flagged,
    waiverTitle: row.waiver?.name?.trim() || null,
    channel: channelLabel(row.signing_channel),
    signedLabel: formatSignedAt(row.signed_at, timeZone),
    signedFull: formatSignedAtFull(row.signed_at, timeZone),
    pdfPath: row.pdf_path,
  }));
  const { start, end } = showingRange(filters.page, total);

  return (
    <>
      <div className="mt-6 flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm font-medium text-muted-foreground" aria-live="polite">
          {total.toLocaleString()} {filtered ? "matching " : ""}signature{total === 1 ? "" : "s"}
        </p>
        <SignatureExportButtons query={exportParams(filters)} count={total} />
      </div>
      <div className="mt-3">
        <SignaturesTable rows={view} filters={filters} />
      </div>
      <nav aria-label="Pagination" className="mt-4 flex flex-col gap-3 text-sm sm:flex-row sm:items-center sm:justify-between">
        <p className="text-muted-foreground">
          Showing {start.toLocaleString()}–{end.toLocaleString()} of {total.toLocaleString()}
        </p>
        {totalPages > 1 && <Pagination filters={filters} totalPages={totalPages} />}
      </nav>
    </>
  );
}

function Pagination({ filters, totalPages }: { filters: SignatureFilters; totalPages: number }) {
  const href = (page: number) => `/signatures?${filtersToParams(filters, { page }).toString()}`;
  const step = "inline-flex h-8 min-w-8 items-center justify-center gap-1 rounded-md border border-input px-2.5 text-sm";
  const edge = (page: number, enabled: boolean, label: string, children: React.ReactNode) =>
    enabled ? (
      <Link href={href(page)} scroll={false} aria-label={label} className={cn(step, "hover:border-ring")}>{children}</Link>
    ) : (
      <span aria-disabled="true" className={cn(step, "cursor-not-allowed opacity-50")}>{children}</span>
    );
  return (
    <div className="flex flex-wrap items-center gap-1">
      {edge(filters.page - 1, filters.page > 1, "Previous page", <><ChevronLeft className="size-4" aria-hidden />Previous</>)}
      {pageItems(filters.page, totalPages).map((item, index) =>
        item === "…" ? (
          <span key={`gap-${index}`} className="px-1 text-muted-foreground" aria-hidden>…</span>
        ) : item === filters.page ? (
          <span key={item} aria-current="page" className={cn(step, "border-primary bg-primary font-semibold text-primary-foreground")}>{item}</span>
        ) : (
          <Link key={item} href={href(item)} scroll={false} aria-label={`Page ${item}`} className={cn(step, "hover:border-ring")}>{item}</Link>
        ),
      )}
      {edge(filters.page + 1, filters.page < totalPages, "Next page", <>Next<ChevronRight className="size-4" aria-hidden /></>)}
    </div>
  );
}

function ResultsSkeleton() {
  return (
    <div role="status" aria-label="Loading signatures" className="mt-6">
      <div className="flex items-center justify-between gap-3">
        <Skeleton className="h-5 w-32" />
        <div className="flex gap-2">
          <Skeleton className="h-9 w-32" />
          <Skeleton className="h-9 w-44" />
        </div>
      </div>
      <div className="mt-3 space-y-3 md:hidden">
        {Array.from({ length: 5 }, (_, i) => <Skeleton key={i} className="h-36 rounded-xl" />)}
      </div>
      <div className="mt-3 hidden overflow-hidden rounded-xl border border-border md:block">
        <div className="h-11 border-b border-border bg-muted/50" />
        {Array.from({ length: 8 }, (_, i) => (
          <div key={i} className="flex h-16 items-center gap-4 border-b border-border/60 px-4 last:border-0">
            <Skeleton className="h-4 w-[18%]" />
            <Skeleton className="h-4 w-[16%]" />
            <Skeleton className="h-4 w-[14%]" />
            <Skeleton className="h-4 w-[6%]" />
            <Skeleton className="h-5 w-[8%] rounded-full" />
            <Skeleton className="h-4 w-[14%]" />
          </div>
        ))}
      </div>
    </div>
  );
}
