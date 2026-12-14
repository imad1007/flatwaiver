// Offline only. No Supabase client, production secrets or network.
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { writeFileSync, statSync, statfsSync, mkdtempSync, rmSync } from "node:fs";
import { requireScratch } from "./scripts/lib/worker-scratch.mjs";
import { makeZip, extractZip } from "./scripts/lib/data-transfer-io.mjs";
import { LIMITS } from "./src/lib/data-transfer-core.mjs";
process.umask(0o077);
requireScratch({ empty: true });
const available = () => {
  const s = statfsSync("/scratch");
  return s.bavail * s.bsize;
};
const initial = available();
const dir = mkdtempSync("/scratch/synthetic-");
try {
  const files = new Map(), hashes = new Map();
  const zip = dir + "/max.zip";
  // Measure actual ZIP64 overhead with identical names, then adjust payload.
  const count = Math.ceil(LIMITS.zip / LIMITS.file);
  for (let i = 0; i < count; i++) {
    const name = i + ".pdf";
    files.set(name, dir + "/" + name);
    writeFileSync(dir + "/" + name, "");
  }
  await makeZip(files, dir + "/probe.zip");
  // yazl adds a 56-byte record and 20-byte locator. Each entry past
  // 4 GiB has a 28-byte ZIP64 extra field and 8 more descriptor bytes.
  const largeOffsets = count - Math.ceil(2 ** 32 / LIMITS.file);
  let remaining = LIMITS.zip - statSync(dir + "/probe.zip").size - 76 - 36 * largeOffsets;
  const payload = Buffer.alloc(LIMITS.file, 65);
  payload.write("%PDF-1.7");
  for (const [name, local] of files) {
    const block = payload.subarray(0, Math.min(remaining, LIMITS.file));
    writeFileSync(local, block);
    remaining -= block.length;
    assert.equal(statSync(local).mode & 0o777, 0o600);
    hashes.set(name, createHash("sha256").update(block).digest("hex"));
  }
  await makeZip(files, zip);
  assert.equal(statSync(zip).size, LIMITS.zip);
  console.log("Export bytes", statSync(zip).size, "allocated", initial - available());
  for (const path of files.values()) rmSync(path);
  const extracted = await extractZip(zip, dir);
  assert.equal(extracted.size, count);
  for (const [name, file] of extracted) assert.equal(file.hash, hashes.get(name));
  console.log("Import hashes", count, "allocated", initial - available(), "remaining", available());
} finally {
  rmSync(dir, {recursive:true});
}
requireScratch({ empty: true });
