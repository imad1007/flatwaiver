"use client";

import { createContext, useContext } from "react";
import { DEFAULT_TIME_ZONE } from "@/lib/time";

const OrgTimeZoneContext = createContext<string>(DEFAULT_TIME_ZONE);

/**
 * Makes the org's business timezone available to client components, so staff
 * in different places see the same business-local times (not their browser's).
 * Provided once by the (app) layout.
 */
export function OrgTimeZoneProvider({ timeZone, children }: { timeZone: string; children: React.ReactNode }) {
  return <OrgTimeZoneContext.Provider value={timeZone}>{children}</OrgTimeZoneContext.Provider>;
}

/** The current org's IANA timezone (UTC outside the app layout). */
export function useOrgTimeZone(): string {
  return useContext(OrgTimeZoneContext);
}
