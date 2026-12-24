// Refreshes data/disposable-domains.txt from the public lists. Used by the weekly GitHub Action and by hand:
//   node scripts/update-upstream.mjs
// Sources can be overridden with UPSTREAM_URLS (space-separated). Each must be plain text, one domain per line.
// Never shrinks the list by more than 10% in one go: a broken or truncated download is far likelier than a real mass removal.
import { readList, writeList, isDomain } from "./lib.mjs";

const urls = (process.env.UPSTREAM_URLS ?? "https://raw.githubusercontent.com/aditya8Raj/disposable-email/main/disposable_email.txt").split(/\s+/).filter(Boolean);

const fresh = new Set();
for (const url of urls) {
  const res = await fetch(url, { signal: AbortSignal.timeout(60_000) });
  if (!res.ok) throw new Error(`${url}: HTTP ${res.status}`);
  let n = 0;
  for (const line of (await res.text()).split("\n")) {
    const d = line.replace(/#.*/, "").trim().toLowerCase();
    if (d && isDomain(d)) { fresh.add(d); n++; }
  }
  console.log(`${url}: ${n} domains`);
}

const old = readList("disposable");
if (fresh.size < old.length * 0.9) throw new Error(`upstream gave ${fresh.size} domains, down from ${old.length}: refusing (more than 10% smaller)`);
writeList("disposable", [...fresh]);
console.log(`disposable-domains.txt: ${old.length} -> ${fresh.size}`);
