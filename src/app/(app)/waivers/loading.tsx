import { Skeleton } from "@/components/ui/skeleton";

export default function WaiversLoading() {
  return (
    <div role="status" aria-live="polite" aria-label="Loading waivers">
      <span className="sr-only">Loading waivers…</span>
      <div className="flex items-center justify-between">
        <Skeleton className="h-8 w-32" />
        <Skeleton className="h-9 w-28" />
      </div>
      <div className="mt-6 flex flex-col gap-3 lg:flex-row lg:justify-between">
        <Skeleton className="h-8 w-80 max-w-full" />
        <Skeleton className="h-8 w-72 max-w-full" />
      </div>
      <div className="mt-4 space-y-3 md:hidden">
        {[0, 1, 2].map((i) => (
          <Skeleton key={i} className="h-[92px] rounded-xl" />
        ))}
      </div>
      <div className="mt-4 hidden overflow-hidden rounded-xl border border-border md:block">
        <div className="h-11 border-b border-border bg-muted/50" />
        {[0, 1, 2, 3, 4, 5].map((i) => (
          <div key={i} className="flex h-16 items-center gap-6 border-b border-border/60 px-4 last:border-0">
            <div className="flex-1">
              <Skeleton className="h-4 w-48" />
              <Skeleton className="mt-2 h-3 w-20" />
            </div>
            <Skeleton className="h-5 w-20 rounded-full" />
            <Skeleton className="h-4 w-12" />
            <Skeleton className="h-4 w-20" />
            <Skeleton className="h-4 w-24" />
            <Skeleton className="h-7 w-16" />
          </div>
        ))}
      </div>
    </div>
  );
}
