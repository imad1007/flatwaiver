import Link from "next/link";
import { redirect } from "next/navigation";
import { FileUp } from "lucide-react";
import { createClient } from "@/lib/supabase/server";
import { getOrgCaller } from "@/lib/auth";
import { EmptyState } from "@/components/empty-state";
import { DataLoadError } from "@/components/data-load-error";
import { Button } from "@/components/ui/button";
import { WaiverList } from "@/components/waivers/waiver-list";
import { getViewerOrgTimezone } from "@/lib/org-timezone";
import { formatDate, formatDateTime } from "@/lib/time";
import { roleAtLeast } from "@/lib/permissions";
import { APP } from "@/lib/config";
import {
  SORT_ORDER,
  WAIVER_PAGE_SIZE,
  escapeLike,
  parseWaiverListParams,
  relativeTime,
  waiverListHref,
  type WaiverListParams,
  type WaiverListRow,
  type WaiverStatusCounts,
} from "@/lib/waiver-list";

interface OverviewRow {
  id: string;
  name: string;
  slug: string;
  status: WaiverListRow["status"];
  current_version_number: number | null;
  group_signing_enabled: boolean;
  version_count: number;
  signed_count: number;
  imported_count: number;
  last_signed_at: string | null;
  deletable: boolean;
  updated_at: string;
}

type Supabase = Awaited<ReturnType<typeof createClient>>;

/** waiver_template_overview() (migration 0034): one org-scoped aggregate query. */
function overview(supabase: Supabase, q: string, opts: { head?: boolean } = {}) {
  let query = supabase.rpc("waiver_template_overview", undefined, { count: "exact", head: opts.head });
  if (q) query = query.ilike("name", `%${escapeLike(q)}%`);
  return query;
}

async function loadWaivers(params: WaiverListParams) {
  const supabase = await createClient();
  let page = overview(supabase, params.q);
  page = params.status === "all" ? page.neq("status", "archived") : page.eq("status", params.status);
  for (const { column, ascending } of SORT_ORDER[params.sort]) {
    page = page.order(column, { ascending, nullsFirst: false });
  }
  const from = (params.page - 1) * WAIVER_PAGE_SIZE;
  const [rows, published, draft, archived] = await Promise.all([
    page.order("id").range(from, from + WAIVER_PAGE_SIZE - 1),
    overview(supabase, params.q, { head: true }).eq("status", "published"),
    overview(supabase, params.q, { head: true }).eq("status", "draft"),
    overview(supabase, params.q, { head: true }).eq("status", "archived"),
  ]);
  const error = rows.error ?? published.error ?? draft.error ?? archived.error;
  const counts: WaiverStatusCounts = {
    published: published.count ?? 0,
    draft: draft.count ?? 0,
    archived: archived.count ?? 0,
    all: (published.count ?? 0) + (draft.count ?? 0),
  };
  return { error, rows: (rows.data ?? []) as OverviewRow[], total: rows.count ?? 0, counts };
}

export default async function WaiversPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = parseWaiverListParams(await searchParams);
  const [timeZone, caller, result] = await Promise.all([
    getViewerOrgTimezone(),
    getOrgCaller(),
    loadWaivers(params),
  ]);

  const { error, rows, total, counts } = result;
  const lastPage = Math.max(1, Math.ceil(total / WAIVER_PAGE_SIZE));
  if (!error && params.page > lastPage) redirect(waiverListHref({ ...params, page: lastPage }));

  const nothingYet = !error && !params.q && counts.all + counts.archived === 0;
  const now = new Date();
  const list: WaiverListRow[] = rows.map((r) => ({
    id: r.id,
    name: r.name,
    slug: r.slug,
    status: r.status,
    versionNumber: r.current_version_number,
    groupSigning: r.group_signing_enabled,
    signedCount: r.signed_count,
    recordCount: r.signed_count + r.imported_count,
    lastSignedLabel: r.last_signed_at ? relativeTime(r.last_signed_at, now) : null,
    lastSignedTitle: r.last_signed_at ? formatDateTime(r.last_signed_at, timeZone) : null,
    updatedLabel: formatDate(r.updated_at, timeZone),
    deletable: r.deletable,
    hasVersions: r.version_count > 0,
  }));
  const role = caller?.role ?? "viewer";

  return (
    <div>
      <div className="flex items-center justify-between gap-3">
        <h1 className="text-2xl font-bold">Waivers</h1>
        {roleAtLeast(role, "staff") && (
          <Link
            href="/waivers/new"
            className="rounded-md bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground hover:bg-primary/90"
          >
            New waiver
          </Link>
        )}
      </div>

      {error ? (
        <DataLoadError
          className="mt-8"
          retryHref="/waivers"
          title="We couldn't load your waivers"
          description="Your waivers are still safe. Try loading the list again."
        />
      ) : nothingYet ? (
        <EmptyState
          className="mt-8"
          icon={FileUp}
          title="The waiver you already use, made digital"
          description="Upload your PDF and AI converts it into a signable form — wording preserved exactly, live in about five minutes."
          action={
            <div className="flex flex-wrap justify-center gap-2">
              <Button size="lg" render={<Link href="/waivers/new" />}>
                Create your first waiver
              </Button>
              <Button size="lg" variant="outline" render={<Link href="/waivers/new?method=upload" />}>
                Upload a PDF
              </Button>
            </div>
          }
        />
      ) : (
        <WaiverList
          rows={list}
          total={total}
          counts={counts}
          params={params}
          role={role}
          appUrl={(APP.url ?? "").replace(/\/$/, "")}
        />
      )}
    </div>
  );
}
