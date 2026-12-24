import { DATA_VERSION, DISPOSABLE_DOMAINS, EXTRA_DOMAINS, MAIL_HOSTS, MAIL_IPS, NEVER_BLOCK, TEMP_GMAIL_INBOXES } from "./data.generated.js";

const set = (s: string) => new Set(s ? s.split("\n") : []);

// Built on first use, not at import, so importing the package stays cheap.
let cache: { domains: Set<string>; hosts: string[]; ips: Set<string>; inboxes: Set<string>; never: Set<string> } | undefined;
export function lists() {
  return (cache ??= {
    domains: new Set([...set(DISPOSABLE_DOMAINS), ...set(EXTRA_DOMAINS)]),
    hosts: MAIL_HOSTS ? MAIL_HOSTS.split("\n") : [],
    ips: set(MAIL_IPS),
    inboxes: set(TEMP_GMAIL_INBOXES),
    never: set(NEVER_BLOCK),
  });
}

/** True if the domain or any parent of it is in the set: "a.b.tempmail.com" matches "tempmail.com". */
export function inDomainSet(domain: string, s: Set<string>): boolean {
  const p = domain.split(".");
  for (let i = 0; i < p.length - 1; i++) if (s.has(p.slice(i).join("."))) return true;
  return false;
}

/** True if a mail host is, or is under, a known throwaway mail server: "mx2.mail.wabblywabble.com" matches "wabblywabble.com". */
export function isBadMailHost(host: string): boolean {
  const h = host.toLowerCase().replace(/\.$/, "");
  return lists().hosts.some((b) => h === b || h.endsWith("." + b));
}

/** Which data the package carries, for logs and debugging. */
export function dataInfo() {
  const l = lists();
  return { version: DATA_VERSION, domains: l.domains.size, mailHosts: l.hosts.length, mailIps: l.ips.size, tempGmailInboxes: l.inboxes.size };
}
