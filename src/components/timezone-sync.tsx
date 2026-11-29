"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { TIMEZONE_COOKIE } from "@/lib/dashboard-delta";

/**
 * Stores the browser's IANA timezone in a cookie so server components can
 * compute "today" in the user's local time. Refreshes once when the zone the
 * server used differs from the browser's; never loops, because it only
 * refreshes after writing a cookie value that wasn't already set.
 */
export function TimezoneSync({ serverTimeZone }: { serverTimeZone: string }) {
  const router = useRouter();

  useEffect(() => {
    let browserZone: string | undefined;
    try {
      browserZone = Intl.DateTimeFormat().resolvedOptions().timeZone;
    } catch {
      return;
    }
    if (!browserZone || browserZone === serverTimeZone) return;

    const encoded = encodeURIComponent(browserZone);
    const alreadySet = document.cookie.split("; ").includes(`${TIMEZONE_COOKIE}=${encoded}`);
    if (alreadySet) return;

    document.cookie = `${TIMEZONE_COOKIE}=${encoded}; path=/; max-age=31536000; samesite=lax`;
    router.refresh();
  }, [router, serverTimeZone]);

  return null;
}
