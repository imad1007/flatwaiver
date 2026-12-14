import nextEnv from "@next/env";
import { z } from "zod";
import { readFileSync, writeFileSync } from "node:fs";
import { requireScratch, clearScratch } from "./lib/worker-scratch.mjs";
import { createClient } from "@supabase/supabase-js";
import {
  processNextTransfer,
  cleanupTransfers,
} from "./lib/data-transfer-worker.mjs";
import { workerFetch, runWorkerLoop } from "./lib/data-transfer-runtime.mjs";

const isolated = process.env.FLATWAIVER_WORKER_MODE === "vps";
const args = process.argv.slice(2);
const smoke = args[0] === "--smoke"
  ? z.tuple([z.uuid(), z.uuid()]).parse(args.slice(1))
  : null;
if (!smoke && args.length && !(args.length === 1 && args[0] === "--once"))
  throw new Error("Invalid worker arguments");
if (isolated) {
  process.umask(0o077);
  // A smoke run never deletes files; only the activated worker clears orphans.
  if (smoke) requireScratch({ empty: true });
  else if (process.env.FLATWAIVER_ACTIVATED !== "yes")
    throw new Error("Worker activation disabled");
  else clearScratch();
} else nextEnv.loadEnvConfig(process.cwd());
const key = isolated
  ? readFileSync("/run/secrets/service_role", "utf8").trim()
  : process.env.SUPABASE_SERVICE_ROLE_KEY;
const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
if (!url || !key)
  throw new Error("Worker needs Supabase URL and service role key");
if (isolated && url !== "https://uyzmhibyegdkacpouqvx.supabase.co")
  throw new Error("Unexpected worker endpoint");
const db = createClient(
  url,
  key,
  {
    auth: { persistSession: false, autoRefreshToken: false },
    global: {
      fetch: isolated ? async (input, init) => {
        const response = await workerFetch(input, { ...init, redirect: "error" });
        if (response.ok) writeFileSync("/tmp/heartbeat", "");
        return response;
      } : workerFetch,
    },
  },
);
const shutdown = new AbortController();
for (const event of ["SIGINT", "SIGTERM"])
  process.on(event, () =>
    shutdown.abort(
      new Error("Worker stopped; retry this transfer to resume safely."),
    ),
  );
if (smoke) {
  const [org, job] = smoke;
  if (!await processNextTransfer(db, { signal: shutdown.signal, smoke: { org, job } }))
    throw new Error("Test job unavailable");
  const result = await db.from("data_jobs").select("status").eq("org_id", org).eq("id", job).single();
  if (!["completed", "preview"].includes(result.data?.status))
    throw new Error("Test job did not finish");
} else await runWorkerLoop({
  db,
  signal: shutdown.signal,
  once: process.argv.includes("--once"),
  processJob: async (...args) => {
    if (isolated) clearScratch();
    return processNextTransfer(...args);
  },
  cleanup: async (client) => {
    if (isolated) clearScratch();
    return cleanupTransfers(client);
  },
});
