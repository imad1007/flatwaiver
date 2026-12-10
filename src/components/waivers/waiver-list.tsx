"use client";

import { useEffect, useEffectEvent, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowDown, ArrowUp, ArrowUpDown, ChevronLeft, ChevronRight, Search, X } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { cn } from "@/lib/utils";
import type { Role } from "@/lib/permissions";
import {
  SORT_LABEL,
  WAIVER_PAGE_SIZE,
  WAIVER_SORTS,
  hasActiveFilters,
  pageList,
  waiverListHref,
  type TemplateStatus,
  type WaiverListParams,
  type WaiverListRow,
  type WaiverSort,
  type WaiverStatusCounts,
  type WaiverStatusFilter,
} from "@/lib/waiver-list";

export interface WaiverListProps {
  rows: WaiverListRow[];
  total: number;
  counts: WaiverStatusCounts;
  params: WaiverListParams;
  role: Role;
  appUrl: string;
}

const STATUS_LABEL: Record<TemplateStatus, string> = {
  published: "Published",
  draft: "Draft",
  archived: "Archived",
};

const STATUS_CLASS: Record<TemplateStatus, string> = {
  published: "bg-success/15 text-success",
  draft: "border-border bg-transparent text-foreground/80",
  archived: "bg-muted text-muted-foreground",
};

const TABS: { value: WaiverStatusFilter; label: string }[] = [
  { value: "all", label: "All" },
  { value: "published", label: "Published" },
  { value: "draft", label: "Drafts" },
  { value: "archived", label: "Archived" },
];

export function StatusBadge({ status }: { status: TemplateStatus }) {
  return (
    <Badge variant="outline" className={STATUS_CLASS[status]}>
      {STATUS_LABEL[status]}
    </Badge>
  );
}

export function versionLabel(row: WaiverListRow): string {
  const parts = [row.versionNumber ? `v${row.versionNumber}` : "Not published yet"];
  if (row.groupSigning) parts.push("Group");
  return parts.join(" · ");
}

export function WaiverList({ rows, total, counts, params }: WaiverListProps) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [search, setSearch] = useState(params.q);

  const navigate = (next: Partial<WaiverListParams>, replace = false) => {
    const href = waiverListHref({ ...params, page: 1, ...next });
    startTransition(() => {
      if (replace) router.replace(href, { scroll: false });
      else router.push(href, { scroll: false });
    });
  };

  // Debounced server-side search; replace() so each keystroke isn't a history entry.
  const commitSearch = useEffectEvent((value: string) => {
    if (value !== params.q) navigate({ q: value }, true);
  });
  useEffect(() => {
    const timer = window.setTimeout(() => commitSearch(search.trim()), 300);
    return () => window.clearTimeout(timer);
  }, [search]);

  const clearFilters = () => {
    setSearch("");
    navigate({ q: "", status: "all", sort: "updated" });
  };

  const from = total === 0 ? 0 : (params.page - 1) * WAIVER_PAGE_SIZE + 1;
  const to = Math.min(params.page * WAIVER_PAGE_SIZE, total);
  const lastPage = Math.max(1, Math.ceil(total / WAIVER_PAGE_SIZE));
  const filtered = hasActiveFilters(params);

  return (
    <div className="mt-6">
      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <Tabs value={params.status} onValueChange={(value) => navigate({ status: value as WaiverStatusFilter })}>
          <TabsList variant="line" className="max-w-full overflow-x-auto">
            {TABS.map((tab) => (
              <TabsTrigger key={tab.value} value={tab.value} className="px-2.5">
                {tab.label}
                <span className="rounded-full bg-muted px-1.5 text-xs tabular-nums text-muted-foreground">
                  {counts[tab.value]}
                </span>
              </TabsTrigger>
            ))}
          </TabsList>
        </Tabs>
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative min-w-0 flex-1 sm:w-64 sm:flex-none">
            <Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
            <Input
              type="search"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Search waivers…"
              aria-label="Search waivers"
              className="pl-8"
            />
          </div>
          <SortMenu sort={params.sort} onChange={(sort) => navigate({ sort })} />
          {filtered && (
            <Button variant="ghost" size="sm" onClick={clearFilters}>
              <X className="size-4" /> Clear filters
            </Button>
          )}
        </div>
      </div>

      {rows.length === 0 && !isPending ? (
        <div className="mt-6 rounded-xl border border-border bg-card px-6 py-12 text-center shadow-card">
          {params.status === "archived" && !params.q ? (
            <p className="font-medium">No archived waivers.</p>
          ) : (
            <>
              <p className="font-medium">No waivers match these filters.</p>
              <Button className="mt-4" variant="outline" size="sm" onClick={clearFilters}>
                Clear filters
              </Button>
            </>
          )}
        </div>
      ) : (
        <>
          <MobileCards rows={rows} pending={isPending} />
          <div className="mt-4 hidden overflow-x-auto rounded-xl border border-border md:block">
            <table className="w-full min-w-[720px] text-left text-sm" aria-busy={isPending}>
              <thead className="border-b border-border bg-muted/50 text-muted-foreground">
                <tr>
                  <SortHeader label="Name" sort={params.sort} active={["name_asc", "name_desc"]} onSort={() => navigate({ sort: params.sort === "name_asc" ? "name_desc" : "name_asc" })} />
                  <th className="px-4 py-3 font-medium">Status</th>
                  <SortHeader label="Signatures" sort={params.sort} active={["signed"]} onSort={() => navigate({ sort: "signed" })} />
                  <SortHeader label="Last signed" sort={params.sort} active={["last_signed"]} onSort={() => navigate({ sort: "last_signed" })} />
                  <SortHeader label="Updated" sort={params.sort} active={["updated"]} onSort={() => navigate({ sort: "updated" })} />
                  <th className="px-4 py-3 font-medium"><span className="sr-only">Actions</span></th>
                </tr>
              </thead>
              <tbody>
                {isPending
                  ? Array.from({ length: Math.max(rows.length, 5) }, (_, i) => <SkeletonRow key={i} />)
                  : rows.map((row) => (
                      <tr
                        key={row.id}
                        className="cursor-pointer border-b border-border/60 transition-colors last:border-0 hover:bg-muted/40"
                        onClick={(event) => {
                          const target = event.target as HTMLElement;
                          if (!event.currentTarget.contains(target) || target.closest("a,button,input,[role=checkbox],[role=menuitem]")) return;
                          router.push(`/waivers/${row.id}`);
                        }}
                      >
                        <td className="h-16 px-4 py-2.5">
                          <Link href={`/waivers/${row.id}`} className="font-semibold hover:underline focus-visible:underline">
                            {row.name}
                          </Link>
                          <p className="mt-0.5 text-xs text-muted-foreground">{versionLabel(row)}</p>
                        </td>
                        <td className="px-4 py-2.5"><StatusBadge status={row.status} /></td>
                        <td className="px-4 py-2.5 tabular-nums">
                          {row.recordCount > 0 ? (
                            <>
                              {row.signedCount.toLocaleString("en-US")}
                              {row.recordCount > row.signedCount && (
                                <span className="ml-1 text-xs text-muted-foreground">
                                  +{(row.recordCount - row.signedCount).toLocaleString("en-US")} imported
                                </span>
                              )}
                            </>
                          ) : (
                            <span className="text-muted-foreground">Never signed</span>
                          )}
                        </td>
                        <td className="px-4 py-2.5 text-muted-foreground">
                          {row.lastSignedLabel ? <span title={row.lastSignedTitle ?? undefined}>{row.lastSignedLabel}</span> : "—"}
                        </td>
                        <td className="px-4 py-2.5 text-muted-foreground">{row.updatedLabel}</td>
                        <td className="px-4 py-2.5 text-right">
                          {row.status === "published" && (
                            <Button variant="outline" size="sm" render={<Link href={`/waivers/${row.id}/share`} />}>
                              Share
                            </Button>
                          )}
                        </td>
                      </tr>
                    ))}
              </tbody>
            </table>
          </div>
          <div className="mt-4 flex flex-col items-center justify-between gap-3 sm:flex-row">
            <p className="text-sm text-muted-foreground tabular-nums">
              Showing {from}–{to} of {total}
            </p>
            {lastPage > 1 && (
              <nav aria-label="Pagination" className="flex items-center gap-1">
                <Button variant="outline" size="sm" disabled={params.page <= 1} onClick={() => navigate({ page: params.page - 1 })}>
                  <ChevronLeft className="size-4" /> Previous
                </Button>
                {pageList(params.page, lastPage).map((p, i) =>
                  p === "…" ? (
                    <span key={`gap-${i}`} className="px-1.5 text-muted-foreground" aria-hidden>…</span>
                  ) : (
                    <Button
                      key={p}
                      variant={p === params.page ? "secondary" : "ghost"}
                      size="sm"
                      className="hidden min-w-8 tabular-nums sm:inline-flex"
                      aria-current={p === params.page ? "page" : undefined}
                      onClick={() => navigate({ page: p })}
                    >
                      {p}
                    </Button>
                  ),
                )}
                <Button variant="outline" size="sm" disabled={params.page >= lastPage} onClick={() => navigate({ page: params.page + 1 })}>
                  Next <ChevronRight className="size-4" />
                </Button>
              </nav>
            )}
          </div>
        </>
      )}
    </div>
  );
}

function SortMenu({ sort, onChange }: { sort: WaiverSort; onChange: (sort: WaiverSort) => void }) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger render={<Button variant="outline" size="sm" />}>
        <ArrowUpDown className="size-4" /> {SORT_LABEL[sort]}
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-44">
        <DropdownMenuRadioGroup value={sort} onValueChange={(value) => onChange(value as WaiverSort)}>
          {WAIVER_SORTS.map((value) => (
            <DropdownMenuRadioItem key={value} value={value}>
              {SORT_LABEL[value]}
            </DropdownMenuRadioItem>
          ))}
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function SortHeader({
  label,
  sort,
  active,
  onSort,
}: {
  label: string;
  sort: WaiverSort;
  active: WaiverSort[];
  onSort: () => void;
}) {
  const isActive = active.includes(sort);
  const ascending = sort === "name_asc";
  const Icon = !isActive ? ArrowUpDown : ascending ? ArrowUp : ArrowDown;
  return (
    <th className="px-4 py-3 font-medium" aria-sort={isActive ? (ascending ? "ascending" : "descending") : "none"}>
      <button
        type="button"
        onClick={onSort}
        className={cn("inline-flex items-center gap-1 rounded hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none", isActive && "text-foreground")}
      >
        {label}
        <Icon className={cn("size-3.5", !isActive && "opacity-40")} aria-hidden />
      </button>
    </th>
  );
}

function SkeletonRow() {
  return (
    <tr className="border-b border-border/60 last:border-0">
      <td className="h-16 px-4 py-2.5"><Skeleton className="h-4 w-48" /><Skeleton className="mt-2 h-3 w-20" /></td>
      <td className="px-4 py-2.5"><Skeleton className="h-5 w-20 rounded-full" /></td>
      <td className="px-4 py-2.5"><Skeleton className="h-4 w-12" /></td>
      <td className="px-4 py-2.5"><Skeleton className="h-4 w-20" /></td>
      <td className="px-4 py-2.5"><Skeleton className="h-4 w-24" /></td>
      <td className="px-4 py-2.5"><Skeleton className="ml-auto h-7 w-16" /></td>
    </tr>
  );
}

function MobileCards({ rows, pending }: { rows: WaiverListRow[]; pending: boolean }) {
  if (pending) {
    return (
      <div className="mt-4 space-y-3 md:hidden" aria-busy>
        {Array.from({ length: Math.max(rows.length, 3) }, (_, i) => (
          <Skeleton key={i} className="h-[92px] rounded-xl" />
        ))}
      </div>
    );
  }
  return (
    <div className="mt-4 space-y-3 md:hidden">
      {rows.map((row) => (
        <article key={row.id} className="rounded-xl border border-border bg-card p-4 shadow-card">
          <div className="flex items-start justify-between gap-3">
            <Link href={`/waivers/${row.id}`} className="min-w-0 font-semibold break-words hover:underline">
              {row.name}
            </Link>
            <StatusBadge status={row.status} />
          </div>
          <p className="mt-2 text-sm text-muted-foreground">
            {row.recordCount > 0 ? `${row.recordCount.toLocaleString("en-US")} signed` : "Never signed"} · Updated {row.updatedLabel}
          </p>
        </article>
      ))}
    </div>
  );
}
