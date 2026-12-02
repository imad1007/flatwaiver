"use client";

import { useMemo, useState, useTransition } from "react";
import { ChevronsUpDown, Globe } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from "@/components/ui/command";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { updateOrgTimezone } from "@/lib/org-timezone-actions";
import type { TimeZoneGroup } from "@/lib/time";

/**
 * Settings → Timezone. The option list (with current UTC offsets) is built on
 * the server and passed in, so server and client render identical markup.
 */
export function TimezoneSetting({
  timeZone,
  groups,
  canEdit,
}: {
  timeZone: string;
  groups: TimeZoneGroup[];
  canEdit: boolean;
}) {
  const [saved, setSaved] = useState(timeZone);
  const [selected, setSelected] = useState(timeZone);
  const [open, setOpen] = useState(false);
  const [isPending, startTransition] = useTransition();

  const labels = useMemo(() => {
    const map = new Map<string, string>();
    for (const group of groups) for (const zone of group.zones) map.set(zone.value, zone.label);
    return map;
  }, [groups]);
  const labelFor = (zone: string) => labels.get(zone) ?? zone;

  function save() {
    startTransition(async () => {
      try {
        const result = await updateOrgTimezone(selected);
        setSaved(result.timezone);
        toast.success("Timezone saved");
      } catch (err) {
        toast.error(err instanceof Error ? err.message : "Couldn't save the timezone.");
      }
    });
  }

  return (
    <section className="rounded-xl border border-border p-5">
      <h2 className="font-bold">Timezone</h2>
      <p className="mt-1 text-sm text-muted-foreground">
        Used for &lsquo;today&rsquo; on your dashboard, daily charts, exports, and dates on signed PDFs.
      </p>
      <div className="mt-3 flex flex-wrap gap-2">
        {canEdit ? (
          <Popover open={open} onOpenChange={setOpen}>
            <PopoverTrigger
              render={
                <button
                  type="button"
                  aria-label={`Timezone: ${labelFor(selected)}`}
                  className="inline-flex min-w-56 flex-1 items-center justify-between gap-2 rounded-md border border-input bg-card px-3 py-2 text-left text-sm focus-visible:border-ring focus-visible:outline-none"
                />
              }
            >
              <span className="flex min-w-0 items-center gap-2">
                <Globe className="size-4 shrink-0 text-muted-foreground" aria-hidden />
                <span className="truncate">{labelFor(selected)}</span>
              </span>
              <ChevronsUpDown className="size-4 shrink-0 text-muted-foreground" aria-hidden />
            </PopoverTrigger>
            <PopoverContent align="start" className="w-(--anchor-width) min-w-72 p-0">
              <Command>
                <CommandInput placeholder="Search timezones…" />
                <CommandList>
                  <CommandEmpty>No timezone found.</CommandEmpty>
                  {groups.map((group) => (
                    <CommandGroup key={group.region} heading={group.region}>
                      {group.zones.map((zone) => (
                        <CommandItem
                          key={zone.value}
                          value={zone.label}
                          data-checked={zone.value === selected}
                          onSelect={() => {
                            setSelected(zone.value);
                            setOpen(false);
                          }}
                        >
                          {zone.label}
                        </CommandItem>
                      ))}
                    </CommandGroup>
                  ))}
                </CommandList>
              </Command>
            </PopoverContent>
          </Popover>
        ) : (
          <p className="w-full rounded-md border border-input bg-muted px-3 py-2 text-sm">{labelFor(saved)}</p>
        )}
        {canEdit && (
          <Button type="button" onClick={save} disabled={isPending || selected === saved}>
            {isPending ? "Saving…" : "Save timezone"}
          </Button>
        )}
      </div>
      {!canEdit && (
        <p className="mt-2 text-xs text-muted-foreground">Ask an account owner or admin to change the timezone.</p>
      )}
    </section>
  );
}
