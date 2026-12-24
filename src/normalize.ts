/** Providers that deliver name+anything@host to name@host (Gmail also ignores dots). */
export const PLUS_DOMAINS = ["gmail.com", "googlemail.com", "outlook.com", "hotmail.com", "live.com", "msn.com", "icloud.com", "me.com", "mac.com", "proton.me", "protonmail.com", "pm.me", "fastmail.com"];

/** Lower-cased local part and domain of an address. Never throws: anything without an @ gives an empty domain. */
export function splitEmail(email: string): { local: string; domain: string } {
  const e = String(email ?? "").trim().toLowerCase();
  const at = e.lastIndexOf("@");
  return at < 0 ? { local: e, domain: "" } : { local: e.slice(0, at), domain: e.slice(at + 1) };
}

/**
 * The inbox an address really delivers to. Store this next to each account to enforce "one inbox, one account":
 *   normalizeEmail("A.B.C+vote@googlemail.com") === normalizeEmail("abc@gmail.com") === "abc@gmail.com"
 * Gmail ignores dots and +tags (and googlemail.com is Gmail); the other PLUS_DOMAINS ignore +tags only. Anything else is just lower-cased.
 */
export function normalizeEmail(email: string): string {
  const { local, domain } = splitEmail(email);
  if (domain === "gmail.com" || domain === "googlemail.com") return `${local.split("+")[0].replace(/\./g, "")}@gmail.com`;
  return PLUS_DOMAINS.includes(domain) ? `${local.split("+")[0]}@${domain}` : `${local}@${domain}`;
}

/** Digits only, last 10 kept, so "+91 98765 43210", "098765 43210" and "9876543210" compare equal. Use the same key when you count accounts per phone. */
export function normalizePhone(phone: string): string {
  return String(phone ?? "").replace(/\D/g, "").slice(-10);
}
