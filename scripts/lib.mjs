// Shared by the build and the data scripts: how each data file is read and what a valid line looks like.
import { readFileSync, writeFileSync } from "node:fs";

export const DATA = new URL("../data/", import.meta.url);

export const KINDS = {
  disposable: { file: "disposable-domains.txt", valid: (s) => isDomain(s) },
  domains: { file: "extra-domains.txt", valid: (s) => isDomain(s) },
  hosts: { file: "mail-hosts.txt", valid: (s) => isDomain(s) },
  ips: { file: "mail-ips.txt", valid: (s) => isIPv4(s) },
  inboxes: { file: "temp-gmail-inboxes.txt", valid: (s) => /^[a-z0-9]{1,64}$/.test(s) },
  never: { file: "never-block.txt", valid: (s) => isDomain(s) },
};

export function isDomain(s) {
  return s.length <= 253 && /^(?!-)[a-z0-9-]{1,63}(?<!-)(\.(?!-)[a-z0-9-]{1,63}(?<!-))+$/.test(s);
}

export function isIPv4(s) {
  const p = s.split(".");
  return p.length === 4 && p.every((x) => /^\d{1,3}$/.test(x) && Number(x) <= 255);
}

/** Lines of a data file: comments (#) and blank lines dropped, lower-cased. Throws on a line that isn't valid for its kind. */
export function readList(kind) {
  const { file, valid } = KINDS[kind];
  const out = [];
  readFileSync(new URL(file, DATA), "utf8").split("\n").forEach((raw, i) => {
    const s = raw.replace(/#.*/, "").trim().toLowerCase();
    if (!s) return;
    if (!valid(s)) throw new Error(`${file}:${i + 1}: not a valid ${kind} entry: ${JSON.stringify(raw)}`);
    out.push(s);
  });
  return [...new Set(out)];
}

/** Rewrites a data file: keeps its leading comment block, then the entries sorted and unique. */
export function writeList(kind, entries) {
  const url = new URL(KINDS[kind].file, DATA);
  let head = "";
  try { head = readFileSync(url, "utf8").split("\n").filter((l, i, a) => a.slice(0, i + 1).every((x) => x.startsWith("#"))).join("\n"); } catch {}
  writeFileSync(url, (head ? head + "\n" : "") + [...new Set(entries)].sort().join("\n") + "\n");
}

/** The Gmail inbox an address delivers to, without dots or +tag: "Sin.Pyl.a.nel+x@googlemail.com" -> "sinpylanel". */
export function gmailInbox(email) {
  const m = /^([a-z0-9.]+)(\+[a-z0-9._-]*)?@(gmail|googlemail)\.com$/i.exec(email.trim());
  return m ? m[1].replace(/\./g, "").toLowerCase() : null;
}
