"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Search, X } from "lucide-react";
import { Input } from "@/components/ui/input";
import {
  DATE_RANGES,
  DATE_RANGE_LABELS,
  filtersToParams,
  hasActiveFilters,
  type DateRange,
  type SignatureFilters,
} from "@/lib/signature-filters";
import { cn } from "@/lib/utils";

const DEBOUNCE_MS = 300;
const SELECT =
  "h-9 rounded-md border border-input bg-background px-3 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 dark:bg-input/30";

/**
 * Filters for /signatures. Every change is written to the URL (page reset to
 * 1) and the server re-queries; nothing is filtered in the browser. Text
 * fields are debounced; selects apply immediately.
 */
export function SignatureFilterBar({ filters, waivers }: { filters: SignatureFilters; waivers: { id: string; name: string }[] }) {
  const router = useRouter();
  const [, startTransition] = useTransition();
  const [name, setName] = useState(filters.name);
  const [email, setEmail] = useState(filters.email);
  const timer = useRef<number | undefined>(undefined);

  // Back/forward restores an older URL: mirror it into the text fields.
  useEffect(() => {
    const onPop = () => {
      const params = new URLSearchParams(window.location.search);
      setName(params.get("name") ?? "");
      setEmail(params.get("email") ?? "");
    };
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, []);

  useEffect(() => () => window.clearTimeout(timer.current), []);

  function apply(overrides: Partial<SignatureFilters>) {
    const query = filtersToParams(filters, { name: name.trim(), email: email.trim(), ...overrides, page: 1 }).toString();
    startTransition(() => router.replace(query ? `/signatures?${query}` : "/signatures", { scroll: false }));
  }

  function typed(field: "name" | "email", value: string) {
    if (field === "name") setName(value);
    else setEmail(value);
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => apply({ [field]: value.trim() }), DEBOUNCE_MS);
  }

  function clearAll() {
    window.clearTimeout(timer.current);
    setName("");
    setEmail("");
    startTransition(() => router.replace("/signatures", { scroll: false }));
  }

  const active = hasActiveFilters({ ...filters, name: name.trim(), email: email.trim() });

  return (
    <div role="search" aria-label="Filter signatures" className="mt-6 space-y-3">
      <div className="grid gap-3 sm:grid-cols-[minmax(0,2fr)_minmax(0,1.4fr)]">
        <label className="block">
          <span className="mb-1 block text-xs font-medium text-muted-foreground">Signer name</span>
          <span className="relative block">
            <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
            <Input
              type="search"
              name="name"
              value={name}
              onChange={(event) => typed("name", event.target.value)}
              placeholder="Search by signer name…"
              autoComplete="off"
              className="h-10 pl-9 text-base sm:text-sm"
            />
          </span>
        </label>
        <label className="block">
          <span className="mb-1 block text-xs font-medium text-muted-foreground">Signer email</span>
          <Input
            type="search"
            inputMode="email"
            name="email"
            value={email}
            onChange={(event) => typed("email", event.target.value)}
            placeholder="Search by email…"
            autoComplete="off"
            className="h-10 text-base sm:text-sm"
          />
        </label>
      </div>

      <div className="flex flex-wrap items-end gap-3">
        <label className="block">
          <span className="mb-1 block text-xs font-medium text-muted-foreground">Date</span>
          <select
            name="range"
            value={filters.range}
            onChange={(event) => apply({ range: event.target.value as DateRange, from: "", to: "" })}
            className={SELECT}
          >
            {DATE_RANGES.map((range) => (
              <option key={range} value={range}>
                {DATE_RANGE_LABELS[range]}
              </option>
            ))}
          </select>
        </label>
        {filters.range === "custom" && (
          <>
            <label className="block">
              <span className="mb-1 block text-xs font-medium text-muted-foreground">From</span>
              <input type="date" name="from" value={filters.from} max={filters.to || undefined} onChange={(event) => apply({ from: event.target.value })} className={SELECT} />
            </label>
            <label className="block">
              <span className="mb-1 block text-xs font-medium text-muted-foreground">To</span>
              <input type="date" name="to" value={filters.to} min={filters.from || undefined} onChange={(event) => apply({ to: event.target.value })} className={SELECT} />
            </label>
          </>
        )}
        <label className="block min-w-0">
          <span className="mb-1 block text-xs font-medium text-muted-foreground">Waiver</span>
          <select name="waiver" value={filters.waiver} onChange={(event) => apply({ waiver: event.target.value })} className={cn(SELECT, "max-w-64")}>
            <option value="">All waivers</option>
            {waivers.map((waiver) => (
              <option key={waiver.id} value={waiver.id}>
                {waiver.name || "Untitled waiver"}
              </option>
            ))}
          </select>
        </label>
        <label className="flex h-9 items-center gap-2 text-sm text-muted-foreground">
          <input
            type="checkbox"
            name="flagged"
            checked={filters.flagged}
            onChange={(event) => apply({ flagged: event.target.checked })}
            className="size-4 accent-warning"
          />
          Flagged only
        </label>
        {active && (
          <button type="button" onClick={clearAll} className="inline-flex h-9 items-center gap-1 text-sm text-muted-foreground underline underline-offset-4 hover:text-foreground">
            <X className="size-3.5" aria-hidden />
            Clear filters
          </button>
        )}
      </div>
    </div>
  );
}
