// Add entries to a data file, from arguments or piped in (one per line, or separated by spaces/commas):
//   node scripts/add.mjs domains tempmail.example other.example
//   node scripts/add.mjs hosts mx.throwaway.example
//   node scripts/add.mjs ips 203.0.113.7
//   pbpaste | node scripts/add.mjs inboxes        # full Gmail addresses are fine: dots, +tags and googlemail.com are stripped
// Invalid entries are skipped and listed; nothing odd is ever written.
import { readFileSync } from "node:fs";
import { KINDS, readList, writeList, gmailInbox } from "./lib.mjs";

const [kind, ...args] = process.argv.slice(2);
if (!["domains", "hosts", "ips", "inboxes", "never"].includes(kind)) {
  console.error("usage: node scripts/add.mjs <domains|hosts|ips|inboxes|never> [entries...]   (or pipe entries in)");
  process.exit(1);
}

const input = args.length ? args : readFileSync(0, "utf8").split(/[\s,;]+/);
const items = input.map((s) => s.trim()).filter(Boolean).map((s) => {
  if (kind === "inboxes") return s.includes("@") ? gmailInbox(s) ?? s : s.toLowerCase();
  return s.toLowerCase().replace(/^.*@/, ""); // a full address is reduced to its domain
});

const have = new Set(readList(kind));
const bad = items.filter((s) => !KINDS[kind].valid(s));
const fresh = [...new Set(items.filter((s) => KINDS[kind].valid(s) && !have.has(s)))];
if (bad.length) console.log(`skipped ${bad.length} invalid: ${bad.slice(0, 10).join(", ")}${bad.length > 10 ? ", ..." : ""}`);
if (!fresh.length) { console.log("nothing new"); process.exit(0); }
writeList(kind, [...have, ...fresh]);
console.log(`added ${fresh.length} to ${KINDS[kind].file} (now ${have.size + fresh.length}): ${fresh.slice(0, 10).join(", ")}${fresh.length > 10 ? ", ..." : ""}`);
