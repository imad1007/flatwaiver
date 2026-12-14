import { createAdminClient } from "@/lib/supabase/admin";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// Transfers run on the VPS worker, which Vercel cannot observe directly. A job
// the worker could claim (the same predicate as claim_data_job) that has been
// waiting longer than this means the worker is stopped, crashed or cut off.
// Large uploads stay in "uploading" until complete, so they do not count.
const STALL_MINUTES = 30;

// Public on purpose so an external scheduler can probe it without secrets: it
// returns one word and no tenant data. The CDN cache bounds database load.
export async function GET() {
  const now = new Date();
  const cutoff = new Date(now.getTime() - STALL_MINUTES * 60_000).toISOString();
  const { count, error } = await createAdminClient({ noStore: true })
    .from("data_jobs")
    .select("id", { count: "exact", head: true })
    .in("status", ["queued", "ready", "processing"])
    .gt("expires_at", now.toISOString())
    .lt("attempts", 5)
    .or(`leased_until.is.null,leased_until.lt.${now.toISOString()}`)
    .lt("created_at", cutoff)
    .or(`confirmed_at.is.null,confirmed_at.lt.${cutoff}`);
  const status = error ? "unknown" : count ? "stalled" : "ok";
  if (error) console.error("Transfer health check failed", { code: error.code });
  return Response.json(
    { status },
    {
      status: status === "ok" ? 200 : 503,
      headers: { "Cache-Control": "public, s-maxage=60" },
    },
  );
}
