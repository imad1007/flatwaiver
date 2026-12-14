"use client";

import { useEffect, useEffectEvent, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import {
  Archive,
  ArchiveRestore,
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  ChevronLeft,
  ChevronRight,
  Search,
  Trash2,
  X,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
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
import {
  WaiverDialogs,
  WaiverRowMenu,
  deleteSummary,
  signingUrl,
  type WaiverDialog,
  type WaiverTarget,
} from "@/components/waivers/waiver-actions";
import {
  archiveTemplates,
  deleteTemplates,
  duplicateTemplate,
  listMatchingWaivers,
  publishTemplateFromList,
  renameTemplate,
  restoreTemplates,
} from "@/app/(app)/waivers/actions";
import { cn } from "@/lib/utils";
import { roleAtLeast, type Role } from "@/lib/permissions";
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

const toTarget = (row: WaiverListRow): WaiverTarget => ({
  id: row.id,
  name: row.name,
  status: row.status,
  deletable: row.deletable,
  recordCount: row.recordCount,
});

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

export function WaiverList({ rows, total, counts, params, role, appUrl }: WaiverListProps) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [actionPending, startAction] = useTransition();
  const [search, setSearch] = useState(params.q);
  const [dialog, setDialog] = useState<WaiverDialog>(null);
  const [selectMode, setSelectMode] = useState(false);

  // Selection belongs to one filter/page combination; changing either clears it.
  const selectionKey = waiverListHref(params);
  const [selection, setSelectionState] = useState<{ key: string; items: Map<string, WaiverTarget>; allMatching: boolean }>(
    { key: selectionKey, items: new Map(), allMatching: false },
  );
  const selected = selection.key === selectionKey ? selection.items : new Map<string, WaiverTarget>();
  const allMatching = selection.key === selectionKey && selection.allMatching;
  const setSelected = (items: Map<string, WaiverTarget>, all = false) =>
    setSelectionState({ key: selectionKey, items, allMatching: all });
  const clearSelection = () => setSelected(new Map());

  const canBulk = roleAtLeast(role, "admin");
  const showCheckboxes = canBulk;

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

  // ── selection ────────────────────────────────────────────────────────────
  const pageSelected = rows.filter((r) => selected.has(r.id)).length;
  const headerState = pageSelected === 0 ? false : pageSelected === rows.length ? true : "mixed";
  const toggleRow = (row: WaiverListRow, on: boolean) => {
    const next = new Map(selected);
    if (on) next.set(row.id, toTarget(row));
    else next.delete(row.id);
    setSelected(next);
  };
  const togglePage = (on: boolean) => {
    const next = new Map(selected);
    for (const row of rows) {
      if (on) next.set(row.id, toTarget(row));
      else next.delete(row.id);
    }
    setSelected(next);
  };
  const selectAllMatching = () =>
    startAction(async () => {
      const result = await listMatchingWaivers(params.q, params.status);
      if (!result.ok) return void toast.error(result.error);
      setSelected(new Map(result.rows.map((r) => [r.id, r])), true);
    });

  // ── actions ──────────────────────────────────────────────────────────────
  const archive = (targets: WaiverTarget[]) =>
    startAction(async () => {
      const result = await archiveTemplates(targets.filter((t) => t.status !== "archived").map((t) => t.id));
      if (!result.ok) return void toast.error(result.error);
      setDialog(null);
      clearSelection();
      const ids = result.ids;
      toast.success(ids.length === 1 ? "Waiver archived" : `${plural(ids.length, "waiver")} archived`, {
        action: { label: "Undo", onClick: () => restore(ids.map((id) => targets.find((t) => t.id === id)!), true) },
      });
    });

  const restore = (targets: WaiverTarget[], isUndo = false) =>
    startAction(async () => {
      const result = await restoreTemplates(targets.filter((t) => isUndo || t.status === "archived").map((t) => t.id));
      if (!result.ok) return void toast.error(result.error);
      clearSelection();
      const ids = result.ids;
      if (isUndo) return void toast.success("Archive undone");
      toast.success(ids.length === 1 ? "Waiver restored" : `${plural(ids.length, "waiver")} restored`, {
        action: {
          label: "Undo",
          onClick: () =>
            startAction(async () => {
              const undo = await archiveTemplates(ids);
              if (undo.ok) toast.success("Restore undone");
              else toast.error(undo.error);
            }),
        },
      });
    });

  const remove = (targets: WaiverTarget[]) =>
    startAction(async () => {
      const result = await deleteTemplates(targets.filter((t) => t.deletable).map((t) => t.id));
      if (!result.ok) return void toast.error(result.error);
      setDialog(null);
      clearSelection();
      const skippedSigned = result.skippedSigned + targets.filter((t) => !t.deletable && t.recordCount > 0).length;
      const skippedPublished = result.skippedPublished + targets.filter((t) => !t.deletable && t.recordCount === 0).length;
      toast.success(deleteSummary(result.deleted, skippedSigned, skippedPublished));
    });

  const duplicate = (target: WaiverTarget) =>
    startAction(async () => {
      const result = await duplicateTemplate(target.id);
      if (!result.ok) return void toast.error(result.error);
      toast.success(`Created “${result.name}”`, {
        action: { label: "Open", onClick: () => router.push(`/waivers/${result.templateId}`) },
      });
    });

  const publish = (target: WaiverTarget) =>
    startAction(async () => {
      const result = await publishTemplateFromList(target.id);
      if (!result.ok) {
        return void toast.error(result.error, {
          action: { label: "Open editor", onClick: () => router.push(`/waivers/${target.id}`) },
        });
      }
      toast.success(`“${target.name}” published as v${result.versionNumber}`);
    });

  const rename = (target: WaiverTarget, name: string) =>
    startAction(async () => {
      const result = await renameTemplate(target.id, name);
      if (!result.ok) return void toast.error(result.error);
      setDialog(null);
      toast.success("Waiver renamed");
    });

  const copyLink = async (slug: string) => {
    try {
      await navigator.clipboard.writeText(signingUrl(appUrl, slug));
      toast.success("Signing link copied");
    } catch {
      toast.error("Couldn't copy the link. Open Share to copy it manually.");
    }
  };

  const downloadQr = async (slug: string) => {
    try {
      const QRCode = (await import("qrcode")).default;
      const dataUrl = await QRCode.toDataURL(signingUrl(appUrl, slug), { width: 512, margin: 2 });
      const link = document.createElement("a");
      link.href = dataUrl;
      link.download = `${slug}-qr.png`;
      link.click();
    } catch {
      toast.error("Couldn't create the QR code. Try again.");
    }
  };

  const menuProps = {
    role,
    appUrl,
    onDialog: setDialog,
    onDuplicate: duplicate,
    onPublish: publish,
    onRestore: restore,
    onArchiveNow: archive,
    onCopyLink: copyLink,
    onDownloadQr: downloadQr,
  };

  // ── bulk bar ─────────────────────────────────────────────────────────────
  const selectedList = [...selected.values()];
  const bulkArchivable = selectedList.filter((t) => t.status !== "archived");
  const bulkRestorable = selectedList.filter((t) => t.status === "archived");
  const bulkDeletable = selectedList.some((t) => t.deletable);
  const requestArchive = (targets: WaiverTarget[]) =>
    targets.some((t) => t.status === "published") ? setDialog({ kind: "archive", targets }) : archive(targets);

  const from = total === 0 ? 0 : (params.page - 1) * WAIVER_PAGE_SIZE + 1;
  const to = Math.min(params.page * WAIVER_PAGE_SIZE, total);
  const lastPage = Math.max(1, Math.ceil(total / WAIVER_PAGE_SIZE));
  const filtered = hasActiveFilters(params);

  return (
    <div className="mt-6">
      {selected.size > 0 ? (
        <div
          role="toolbar"
          aria-label="Bulk actions"
          className="flex min-h-10 flex-wrap items-center gap-2 rounded-lg border border-border bg-muted/50 px-3 py-1.5"
        >
          <span className="mr-1 text-sm font-semibold tabular-nums">{selected.size} selected</span>
          {bulkArchivable.length > 0 && (
            <Button variant="outline" size="sm" disabled={actionPending} onClick={() => requestArchive(bulkArchivable)}>
              <Archive className="size-4" /> Archive
            </Button>
          )}
          {bulkRestorable.length > 0 && (
            <Button variant="outline" size="sm" disabled={actionPending} onClick={() => restore(bulkRestorable)}>
              <ArchiveRestore className="size-4" /> Restore
            </Button>
          )}
          {bulkDeletable && (
            <Button
              variant="outline"
              size="sm"
              className="text-destructive hover:text-destructive"
              disabled={actionPending}
              onClick={() => setDialog({ kind: "delete", targets: selectedList })}
            >
              <Trash2 className="size-4" /> Delete
            </Button>
          )}
          <Button variant="ghost" size="sm" className="ml-auto" onClick={clearSelection}>
            <X className="size-4" /> Clear
          </Button>
        </div>
      ) : (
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
            {canBulk && rows.length > 0 && (
              <Button variant="outline" size="sm" className="md:hidden" aria-pressed={selectMode} onClick={() => setSelectMode((on) => !on)}>
                {selectMode ? "Done" : "Select"}
              </Button>
            )}
            {filtered && (
              <Button variant="ghost" size="sm" onClick={clearFilters}>
                <X className="size-4" /> Clear filters
              </Button>
            )}
          </div>
        </div>
      )}

      {canBulk && rows.length > 0 && pageSelected === rows.length && total > rows.length && (
        <div className="mt-3 flex flex-wrap items-center justify-center gap-x-2 gap-y-1 rounded-lg bg-primary/5 px-3 py-2 text-sm">
          {allMatching ? (
            <span>All {selected.size} matching waivers selected.</span>
          ) : (
            <>
              <span>All {rows.length} on this page selected.</span>
              <button type="button" className="font-semibold underline underline-offset-2" disabled={actionPending} onClick={selectAllMatching}>
                Select all {total} matching waivers
              </button>
            </>
          )}
          <button type="button" className="font-semibold underline underline-offset-2" onClick={clearSelection}>
            Clear selection
          </button>
        </div>
      )}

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
          {/* Mobile cards (< 768px) */}
          <div className="mt-4 space-y-3 md:hidden" aria-busy={isPending}>
            {isPending
              ? Array.from({ length: Math.max(rows.length, 3) }, (_, i) => <Skeleton key={i} className="h-[92px] rounded-xl" />)
              : rows.map((row) => (
                  <article key={row.id} className="flex items-start gap-3 rounded-xl border border-border bg-card p-4 shadow-card">
                    {showCheckboxes && selectMode && (
                      <Checkbox
                        className="mt-1"
                        checked={selected.has(row.id)}
                        onCheckedChange={(on) => toggleRow(row, on)}
                        aria-label={`Select ${row.name}`}
                      />
                    )}
                    <div className="min-w-0 flex-1">
                      <div className="flex items-start justify-between gap-2">
                        <Link href={`/waivers/${row.id}`} className="min-w-0 font-semibold break-words hover:underline">
                          {row.name}
                        </Link>
                        <div className="-mt-1 -mr-2 flex shrink-0 items-center gap-1">
                          <StatusBadge status={row.status} />
                          <WaiverRowMenu target={toTarget(row)} slug={row.slug} {...menuProps} />
                        </div>
                      </div>
                      <p className="mt-1.5 text-sm text-muted-foreground">
                        {row.recordCount > 0 ? `${row.recordCount.toLocaleString("en-US")} signed` : "Never signed"} · Updated {row.updatedLabel}
                      </p>
                    </div>
                  </article>
                ))}
          </div>

          {/* Table (>= 768px) */}
          <div className="mt-4 hidden overflow-x-auto rounded-xl border border-border md:block">
            <table className="w-full min-w-[760px] text-left text-sm" aria-busy={isPending}>
              <thead className="border-b border-border bg-muted/50 text-muted-foreground">
                <tr>
                  {showCheckboxes && (
                    <th className="w-10 py-3 pl-4">
                      <Checkbox
                        checked={headerState === true}
                        indeterminate={headerState === "mixed"}
                        onCheckedChange={(on) => togglePage(on)}
                        aria-label="Select all waivers on this page"
                        disabled={rows.length === 0}
                      />
                    </th>
                  )}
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
                  ? Array.from({ length: Math.max(rows.length, 5) }, (_, i) => <SkeletonRow key={i} checkbox={showCheckboxes} />)
                  : rows.map((row) => (
                      <tr
                        key={row.id}
                        data-state={selected.has(row.id) ? "selected" : undefined}
                        className="cursor-pointer border-b border-border/60 transition-colors last:border-0 hover:bg-muted/40 data-[state=selected]:bg-primary/5"
                        onClick={(event) => {
                          const target = event.target as HTMLElement;
                          // Menus and dialogs are portaled: ignore clicks that bubble from them.
                          if (!event.currentTarget.contains(target) || target.closest("a,button,input,label,[role=checkbox],[role=menuitem]")) return;
                          router.push(`/waivers/${row.id}`);
                        }}
                      >
                        {showCheckboxes && (
                          <td className="w-10 py-2.5 pl-4">
                            <Checkbox
                              checked={selected.has(row.id)}
                              onCheckedChange={(on) => toggleRow(row, on)}
                              aria-label={`Select ${row.name}`}
                            />
                          </td>
                        )}
                        <td className="h-16 max-w-[22rem] px-4 py-2.5">
                          <Link href={`/waivers/${row.id}`} className="font-semibold break-words hover:underline focus-visible:underline">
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
                        <td className="px-4 py-2.5 whitespace-nowrap text-muted-foreground">
                          {row.lastSignedLabel ? <span title={row.lastSignedTitle ?? undefined}>{row.lastSignedLabel}</span> : "—"}
                        </td>
                        <td className="px-4 py-2.5 whitespace-nowrap text-muted-foreground">{row.updatedLabel}</td>
                        <td className="px-4 py-2.5">
                          <div className="flex items-center justify-end gap-1">
                            {row.status === "published" && (
                              <Button variant="outline" size="sm" render={<Link href={`/waivers/${row.id}/share`} />}>
                                Share
                              </Button>
                            )}
                            <WaiverRowMenu target={toTarget(row)} slug={row.slug} {...menuProps} />
                          </div>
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
                    <span key={`gap-${i}`} className="hidden px-1.5 text-muted-foreground sm:inline" aria-hidden>…</span>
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

      <WaiverDialogs
        dialog={dialog}
        pending={actionPending}
        onClose={() => setDialog(null)}
        onConfirmDelete={remove}
        onConfirmArchive={archive}
        onConfirmRename={rename}
      />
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
        className={cn(
          "inline-flex items-center gap-1 rounded whitespace-nowrap hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none",
          isActive && "text-foreground",
        )}
      >
        {label}
        <Icon className={cn("size-3.5", !isActive && "opacity-40")} aria-hidden />
      </button>
    </th>
  );
}

function SkeletonRow({ checkbox }: { checkbox: boolean }) {
  return (
    <tr className="border-b border-border/60 last:border-0">
      {checkbox && <td className="w-10 py-2.5 pl-4"><Skeleton className="size-4" /></td>}
      <td className="h-16 px-4 py-2.5"><Skeleton className="h-4 w-48" /><Skeleton className="mt-2 h-3 w-20" /></td>
      <td className="px-4 py-2.5"><Skeleton className="h-5 w-20 rounded-full" /></td>
      <td className="px-4 py-2.5"><Skeleton className="h-4 w-12" /></td>
      <td className="px-4 py-2.5"><Skeleton className="h-4 w-20" /></td>
      <td className="px-4 py-2.5"><Skeleton className="h-4 w-24" /></td>
      <td className="px-4 py-2.5"><Skeleton className="ml-auto h-7 w-24" /></td>
    </tr>
  );
}
