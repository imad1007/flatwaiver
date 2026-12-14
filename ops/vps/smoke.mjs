// Feed on stdin to Node in the isolated image. No client or queue is created.
import assert from "node:assert/strict";
import { randomBytes, createHash } from "node:crypto";
import { writeFileSync, statfsSync, statSync } from "node:fs";
import { makeZip, extractZip } from "./scripts/lib/data-transfer-io.mjs";
import { processNextTransfer } from "./scripts/lib/data-transfer-worker.mjs";
import { createClient } from "@supabase/supabase-js";
import env from "@next/env";
assert.equal(typeof processNextTransfer, "function");
assert.equal(typeof createClient, "function");
assert.equal(typeof env.loadEnvConfig, "function");
assert.ok(process.getuid() !== 0);
assert.ok(!process.env.SUPABASE_SERVICE_ROLE_KEY);
const used = () => {
  const s = statfsSync("/scratch");
  return (s.blocks - s.bavail) * s.bsize;
};
const initial = used();
const files = new Map();
const expected = new Map();
for (let i = 0; i < 500; i++) {
  const data = randomBytes(128 * 1024);
  const name = i + ".pdf";
  data.write("%PDF-1.7");
  writeFileSync("/scratch/" + name, data);
  files.set(name, "/scratch/" + name);
  expected.set(name, createHash("sha256").update(data).digest("hex"));
}
const input = used() - initial;
const zip = "/scratch/test.zip";
await makeZip(files, zip);
const exported = used() - initial;
const extracted = await extractZip(zip, "/scratch");
assert.equal(extracted.size, 500);
for (const [name, item] of extracted) assert.equal(item.hash, expected.get(name));
console.log({ input, zip: statSync(zip).size, exported, imported: used() - initial - input,
  combined: used() - initial, verified: extracted.size });
