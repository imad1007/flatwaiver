"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import type { KeyboardEvent, MouseEvent } from "react";
import { ArrowDown, ArrowUp, ArrowUpDown, Copy, Download, Eye, Flag, MoreHorizontal } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { filtersToParams, nextSort, sortParts, type SignatureFilters, type SortField } from "@/lib/signature-filters";
import { cn } from "@/lib/utils";

export interface SignatureRowView {
  id: string;
  name: string;
  email: string | null;
  guardianName: string | null;
  minor: boolean;
  flagged: boolean;
  waiverTitle: string | null;
  channel: string;
  signedLabel: string;
  signedFull: string;
  pdfPath: string;
}

const FLAG_HINT = "Flagged: an answer matched this waiver's flag rules. Open the record to review.";

async function downloadPdf(path: string) {
  try {
    const res = await fetch("/api/files/sign-url", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ bucket: "signed-pdfs", path }),
    });
    const body = await res.json().catch(() => null);
    if (!res.ok || typeof body?.url !== "string") {
      toast.error(body?.error ?? "Could not generate the download link.");
      return;
    }
    const link = document.createElement("a");
    link.href = body.url;
    link.target = "_blank";
    link.rel = "noopener noreferrer";
    link.click();
  } catch {
    toast.error("We couldn't reach the download service. Check your connection and try again.");
  }
}

async function copyId(id: string) {
  try {
    await navigator.clipboard.writeText(id);
    toast.success("Signature ID copied");
  } catch {
    toast.error("Couldn't copy the ID. Your browser blocked clipboard access.");
  }
}

/** Clicks and keys inside the actions menu must not open the row. */
const stop = (event: MouseEvent | KeyboardEvent) => event.stopPropagation();

function RowActions({ row }: { row: SignatureRowView }) {
  return (
    <div onClick={stop} onKeyDown={stop}>
      <DropdownMenu>
        <DropdownMenuTrigger render={<Button variant="ghost" size="icon-sm" aria-label={`Actions for ${row.name}`} />}>
          <MoreHorizontal className="size-4" />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-48">
          <DropdownMenuItem render={<Link href={`/signatures/${row.id}`} />}>
            <Eye className="size-4" />
            View details
          </DropdownMenuItem>
          <DropdownMenuItem onClick={() => downloadPdf(row.pdfPath)}>
            <Download className="size-4" />
            Download PDF
          </DropdownMenuItem>
          <DropdownMenuItem onClick={() => copyId(row.id)}>
            <Copy className="size-4" />
            Copy signature ID
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  );
}

function FlagMark() {
  return (
    <span title={FLAG_HINT} className="inline-flex shrink-0 text-amber-600 dark:text-amber-400">
      <Flag className="size-3.5" aria-label="Flagged" />
    </span>
  );
}

function MinorBadge() {
  return (
    <Badge className="bg-amber-500/10 text-amber-700 dark:text-amber-300">Minor</Badge>
  );
}

function WaiverTitle({ title }: { title: string | null }) {
  return title ? <>{title}</> : <span className="italic text-muted-foreground">Untitled waiver</span>;
}

/** Date and time each stay on one line, but may wrap onto two in narrow columns. */
function SignedAt({ row }: { row: SignatureRowView }) {
  const [date, time] = row.signedLabel.split(" · ");
  return (
    <time title={row.signedFull}>
      <span className="whitespace-nowrap">{date}</span>
      {time && (
        <>
          {" "}
          <span className="whitespace-nowrap">· {time}</span>
        </>
      )}
    </time>
  );
}

function SortHeader({ field, label, filters, className }: { field: SortField; label: string; filters: SignatureFilters; className?: string }) {
  const { field: active, ascending } = sortParts(filters.sort);
  const isActive = active === field;
  const href = `/signatures?${filtersToParams(filters, { sort: nextSort(filters.sort, field), page: 1 }).toString()}`;
  const Icon = !isActive ? ArrowUpDown : ascending ? ArrowUp : ArrowDown;
  return (
    <th scope="col" aria-sort={isActive ? (ascending ? "ascending" : "descending") : "none"} className={cn("px-4 py-3 font-medium", className)}>
      <Link href={href} scroll={false} className={cn("inline-flex items-center gap-1 rounded-sm hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring", isActive && "text-foreground")}>
        {label}
        <Icon className={cn("size-3.5", !isActive && "opacity-50")} aria-hidden />
      </Link>
    </th>
  );
}

export function SignaturesTable({ rows, filters }: { rows: SignatureRowView[]; filters: SignatureFilters }) {
  const router = useRouter();
  const open = (id: string) => router.push(`/signatures/${id}`);

  return (
    <>
      {/* Mobile: stacked cards, signer name as the title. */}
      <ul className="space-y-3 md:hidden">
        {rows.map((row) => (
          <li key={row.id}>
            <div
              role="link"
              tabIndex={0}
              aria-label={`Open signature of ${row.name}`}
              onClick={() => open(row.id)}
              onKeyDown={(event) => event.key === "Enter" && open(row.id)}
              className={cn(
                "cursor-pointer rounded-xl border bg-card p-4 transition-colors hover:border-ring focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                row.flagged ? "border-amber-500/30" : "border-border",
              )}
            >
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="flex items-center gap-1.5 text-base font-semibold text-foreground">
                    <span className="wrap-break-word">{row.name}</span>
                    {row.flagged && <FlagMark />}
                  </p>
                  {row.minor && row.guardianName && <p className="text-xs text-muted-foreground">Guardian: {row.guardianName}</p>}
                  <p className="mt-0.5 truncate text-sm text-muted-foreground">{row.email ?? "No email provided"}</p>
                </div>
                <RowActions row={row} />
              </div>
              <p className="mt-3 truncate text-sm"><WaiverTitle title={row.waiverTitle} /></p>
              <div className="mt-2 flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                {row.minor && <MinorBadge />}
                <Badge variant="secondary">{row.channel}</Badge>
                <SignedAt row={row} />
              </div>
            </div>
          </li>
        ))}
      </ul>

      {/* Desktop table */}
      <div className="hidden overflow-hidden rounded-xl border border-border md:block">
        <table className="w-full table-fixed text-left text-sm">
          {/* Badge/date columns are fixed (they can't shrink); name, email and waiver share the rest and truncate. Email gets its own column from xl; below that it sits under the name. */}
          <thead className="border-b border-border bg-muted/50 text-muted-foreground">
            <tr>
              <SortHeader field="name" label="Signer name" filters={filters} />
              <th scope="col" className="hidden px-4 py-3 font-medium xl:table-cell">Email</th>
              <SortHeader field="waiver" label="Waiver" filters={filters} />
              <th scope="col" className="w-22 px-4 py-3 font-medium">Minor</th>
              <th scope="col" className="w-28 px-4 py-3 font-medium">Channel</th>
              <SortHeader field="signed" label="Signed" filters={filters} className="w-36 xl:w-48" />
              <th scope="col" className="w-14 px-2 py-3 font-medium"><span className="sr-only">Actions</span></th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr
                key={row.id}
                tabIndex={0}
                aria-label={`Open signature of ${row.name}`}
                onClick={() => open(row.id)}
                onKeyDown={(event) => event.key === "Enter" && open(row.id)}
                className={cn(
                  "h-16 cursor-pointer border-b border-border/60 transition-colors last:border-0 hover:bg-muted/40 focus-visible:bg-muted/40 focus-visible:outline-none",
                  row.flagged && "bg-amber-500/5",
                )}
              >
                <td className="px-4 py-2.5">
                  <div className="flex min-w-0 items-center gap-1.5">
                    <Link href={`/signatures/${row.id}`} onClick={stop} tabIndex={-1} className="truncate font-semibold text-foreground hover:underline">
                      {row.name}
                    </Link>
                    {row.flagged && <FlagMark />}
                  </div>
                  {row.minor && row.guardianName && <p className="truncate text-xs text-muted-foreground">Guardian: {row.guardianName}</p>}
                  <p className="truncate text-xs text-muted-foreground xl:hidden" title={row.email ?? undefined}>{row.email ?? "No email"}</p>
                </td>
                <td className="hidden truncate px-4 py-2.5 text-muted-foreground xl:table-cell" title={row.email ?? undefined}>{row.email ?? "—"}</td>
                <td className="truncate px-4 py-2.5" title={row.waiverTitle ?? undefined}><WaiverTitle title={row.waiverTitle} /></td>
                <td className="px-4 py-2.5">{row.minor ? <MinorBadge /> : <span className="text-muted-foreground">—</span>}</td>
                <td className="px-4 py-2.5"><Badge variant="secondary">{row.channel}</Badge></td>
                <td className="px-4 py-2.5 text-muted-foreground"><SignedAt row={row} /></td>
                <td className="px-2 py-2.5 text-right"><RowActions row={row} /></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}
