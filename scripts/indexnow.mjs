#!/usr/bin/env node
// Submit URLs to IndexNow (Bing, Yandex, Seznam, Naver, ...).
//
//   npm run indexnow                                   # every URL in the live sitemap
//   node scripts/indexnow.mjs https://www.flatwaiver.com/blog/x [...]   # only these
//
// The key file must be live at https://www.flatwaiver.com/<key>.txt first.

const HOST = "www.flatwaiver.com";
const SITEMAP_URL = `https://${HOST}/sitemap.xml`;
const ENDPOINT = "https://api.indexnow.org/indexnow";
const KEY = process.env.INDEXNOW_KEY || "85c461cc418b4967a68bd70a74c0feab";
const KEY_LOCATION = `https://${HOST}/${KEY}.txt`;

async function sitemapUrls() {
  const res = await fetch(SITEMAP_URL);
  if (!res.ok) throw new Error(`Sitemap fetch failed: HTTP ${res.status} ${SITEMAP_URL}`);
  const xml = await res.text();
  const urls = [...xml.matchAll(/<loc>\s*([^<\s]+)\s*<\/loc>/g)].map((m) =>
    m[1].replace(/&amp;/g, "&")
  );
  return [...new Set(urls)];
}

async function main() {
  const args = process.argv.slice(2);
  const urlList = args.length ? args : await sitemapUrls();

  if (!urlList.length) throw new Error("No URLs to submit.");
  const foreign = urlList.filter((u) => {
    try { return new URL(u).host !== HOST; } catch { return true; }
  });
  if (foreign.length) throw new Error(`URLs must be absolute and on ${HOST}:\n  ${foreign.join("\n  ")}`);

  const res = await fetch(ENDPOINT, {
    method: "POST",
    headers: { "Content-Type": "application/json; charset=utf-8" },
    body: JSON.stringify({ host: HOST, key: KEY, keyLocation: KEY_LOCATION, urlList }),
  });

  console.log(`IndexNow: HTTP ${res.status} — submitted ${urlList.length} URL(s)`);
  if (res.status !== 200 && res.status !== 202) {
    const body = await res.text().catch(() => "");
    console.error(body || "(empty response body)");
    process.exit(1);
  }
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
