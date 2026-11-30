"use client";

import { useId, useState } from "react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { ZIP_MAX_FILES } from "@/lib/signature-filters";

type ExportKind = "csv" | "pdfs";

const EXPORTS: Record<
  ExportKind,
  { path: string; label: string; busyLabel: string; fallbackName: string }
> = {
  csv: {
    path: "/api/signatures/export",
    label: "Export CSV",
    busyLabel: "Preparing CSV…",
    fallbackName: "flatwaiver-signatures.csv",
  },
  pdfs: {
    path: "/api/signatures/export-pdfs",
    label: "Download PDFs (ZIP)",
    busyLabel: "Preparing ZIP…",
    fallbackName: "flatwaiver-signed-pdfs.zip",
  },
};

/**
 * CSV / ZIP exports of the CURRENT FILTERED set (all pages). `count` is the
 * filtered total shown on the page, so the labels match what gets exported.
 */
export function SignatureExportButtons({ query, count }: { query: string; count: number }) {
  const errorId = useId();
  const [busy, setBusy] = useState<ExportKind | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [zipLimitOpen, setZipLimitOpen] = useState(false);

  async function download(kind: ExportKind) {
    if (busy || count === 0) return;
    // The ZIP is assembled in memory and the route refuses more than
    // ZIP_MAX_FILES; explain that up front instead of failing after a wait.
    if (kind === "pdfs" && count > ZIP_MAX_FILES) {
      setZipLimitOpen(true);
      return;
    }
    const config = EXPORTS[kind];
    setBusy(kind);
    setError(null);

    try {
      const response = await fetch(`${config.path}${query ? `?${query}` : ""}`);
      if (!response.ok) {
        const body = await response.json().catch(() => null);
        setError(
          body?.error ??
            "The export could not be prepared. Narrow your filters and try again.",
        );
        return;
      }

      const blob = await response.blob();
      if (blob.size === 0) {
        setError("The export was empty. Try again before relying on this file.");
        return;
      }

      const disposition = response.headers.get("content-disposition") ?? "";
      const suppliedName = disposition.match(/filename="?([^";]+)"?/i)?.[1];
      const filename = suppliedName?.split(/[\\/]/).pop() || config.fallbackName;
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = filename;
      link.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 1_000);
    } catch {
      setError(
        "We couldn't reach the export service. Check your connection and try again.",
      );
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="flex flex-wrap justify-end gap-2">
      {(Object.keys(EXPORTS) as ExportKind[]).map((kind) => {
        const config = EXPORTS[kind];
        return (
          <button
            key={kind}
            type="button"
            onClick={() => download(kind)}
            disabled={busy !== null || count === 0}
            aria-describedby={error ? errorId : undefined}
            className="rounded-md border border-input px-4 py-2 text-sm font-semibold hover:border-ring disabled:cursor-not-allowed disabled:opacity-60"
          >
            {busy === kind ? config.busyLabel : `${config.label} (${count.toLocaleString()})`}
          </button>
        );
      })}
      {error && (
        <p id={errorId} role="alert" className="basis-full text-right text-sm text-destructive">
          {error}
        </p>
      )}
      <Dialog open={zipLimitOpen} onOpenChange={setZipLimitOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Too many PDFs for one ZIP</DialogTitle>
            <DialogDescription>
              {count.toLocaleString()} signatures match these filters. A ZIP can hold up to{" "}
              {ZIP_MAX_FILES.toLocaleString()} signed PDFs, so it doesn&apos;t time out. Narrow the
              date range or waiver and download in batches. The CSV export has no limit.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <DialogClose render={<Button variant="outline" />}>Got it</DialogClose>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
