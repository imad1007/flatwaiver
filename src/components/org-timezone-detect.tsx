"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { detectOrgTimezone } from "@/lib/org-timezone-actions";
import { browserTimeZone, DEFAULT_TIME_ZONE } from "@/lib/time";

/**
 * One-time backfill for organizations created before timezones existed (or via
 * OAuth, which carries no browser zone). Rendered by the app layout only for an
 * owner/admin whose org is still on the untouched UTC default; the server
 * action re-checks role and the default, so a manual choice is never replaced.
 */
export function OrgTimezoneDetect() {
  const router = useRouter();
  useEffect(() => {
    const zone = browserTimeZone();
    if (!zone || zone === DEFAULT_TIME_ZONE) return;
    let cancelled = false;
    detectOrgTimezone(zone)
      .then((result) => {
        if (!cancelled && result.updated) router.refresh();
      })
      .catch(() => {
        /* best effort: the org keeps UTC until Settings or the next visit */
      });
    return () => {
      cancelled = true;
    };
  }, [router]);
  return null;
}
