import { inDomainSet, isBadMailHost, lists } from "./lists.js";
import { normalizeEmail, normalizePhone, splitEmail } from "./normalize.js";
import type { CheckResult, GuardOptions, Preset, Reason, Resolver, RuleName, RuleSettings, Severity } from "./types.js";

type Resolved = {
  [K in keyof RuleSettings]: null | ({ severity: Severity } & (K extends "dotTrick" ? { maxDots: number; gmailOnly: boolean } : K extends "phoneReuse" ? { max: number } : {}));
};

const B = "block", R = "review";
/** relaxed: only what is certain. balanced (default): certain things block, doubtful ones go to review. strict: everything blocks. */
export const PRESETS: Record<Preset, RuleSettings> = {
  relaxed: { syntax: B, disposableDomain: B, mailServer: false, tempGmailPool: B, plusTag: false, dotTrick: false, googlemailAlias: false, inboxTaken: false, phoneReuse: false },
  balanced: { syntax: B, disposableDomain: B, mailServer: B, tempGmailPool: B, plusTag: false, dotTrick: { severity: R }, googlemailAlias: R, inboxTaken: B, phoneReuse: { severity: R } },
  strict: { syntax: B, disposableDomain: B, mailServer: B, tempGmailPool: B, plusTag: B, dotTrick: { severity: B }, googlemailAlias: B, inboxTaken: B, phoneReuse: { severity: B } },
};

const MESSAGES: Record<RuleName, string> = {
  syntax: "This is not a valid email address.",
  denyList: "This email address is not allowed.",
  disposableDomain: "Temporary or disposable email addresses are not allowed.",
  mailServer: "This address uses a temporary email service.",
  tempGmailPool: "This Gmail address comes from a temporary-email service.",
  plusTag: "Email addresses with a + tag are not allowed.",
  dotTrick: "This address has an unusual number of dots.",
  googlemailAlias: "Please use your @gmail.com address.",
  inboxTaken: "An account already uses this email inbox.",
  phoneReuse: "Too many accounts use this phone number.",
};

function resolve(options: GuardOptions): Resolved {
  const preset = PRESETS[options.preset ?? "balanced"];
  if (!preset) throw new Error(`realinbox: unknown preset ${JSON.stringify(options.preset)}`);
  const out = {} as Record<string, unknown>;
  for (const key of Object.keys(preset) as (keyof RuleSettings)[]) {
    const base = preset[key];
    const over = options.rules?.[key];
    const v = over === undefined ? base : over;
    const baseSev: Severity | undefined = typeof base === "string" ? base : base && typeof base === "object" ? base.severity : undefined;
    if (v === false) { out[key] = null; continue; }
    // true: on, with the preset's severity (or block). An object without a severity: the preset's, or review.
    const sev: Severity = v === true ? baseSev ?? B : typeof v === "string" ? v : v?.severity ?? baseSev ?? R;
    const obj = typeof v === "object" && v ? v : typeof base === "object" && base ? base : {};
    if (key === "dotTrick") {
      const o = obj as { maxDots?: number; gmailOnly?: boolean };
      out[key] = { severity: sev, maxDots: o.maxDots ?? 4, gmailOnly: o.gmailOnly ?? true };
    } else if (key === "phoneReuse") out[key] = { severity: sev, max: (obj as { max?: number }).max ?? 3 };
    else out[key] = { severity: sev };
  }
  return out as Resolved;
}

const SYNTAX = /^[^\s@"(),:;<>[\]\\]+@[a-z0-9-]+(\.[a-z0-9-]+)+$/;
const isGmail = (d: string) => d === "gmail.com" || d === "googlemail.com";

function matcher(entries: string[] = []) {
  const domains = new Set<string>(), inboxes = new Set<string>();
  for (const e of entries) {
    const s = String(e).trim().toLowerCase();
    if (s.includes("@")) inboxes.add(normalizeEmail(s));
    else if (s) domains.add(s.replace(/^\.+/, ""));
  }
  return (inbox: string, domain: string) => inboxes.has(inbox) || inDomainSet(domain, domains);
}

let nodeDns: Promise<Resolver | null> | undefined;
const defaultResolver = () => (nodeDns ??= import("node:dns/promises").then((m) => m as unknown as Resolver, () => null));

function withTimeout<T>(p: Promise<T>, ms: number): Promise<T> {
  let t: ReturnType<typeof setTimeout>;
  return Promise.race([p, new Promise<T>((_, no) => { t = setTimeout(() => no(new Error("timeout")), ms); })]).finally(() => clearTimeout(t));
}

export interface Guard {
  /** Every rule, including DNS and your callbacks. Use this on the server, before creating an account or sending a code. */
  check(email: string, extra?: { phone?: string }): Promise<CheckResult>;
  /** Only the rules that need no network or callbacks: lists, shapes, allow/deny. Safe in browsers and edge runtimes. */
  checkSync(email: string): CheckResult;
}

export function createGuard(options: GuardOptions = {}): Guard {
  const rules = resolve(options);
  const allowed = matcher(options.allow), denied = matcher(options.deny);
  const timeout = options.dnsTimeoutMs ?? 3000;
  const mxCache = new Map<string, { at: number; bad: boolean }>();

  function base(email: string) {
    const { local, domain } = splitEmail(email);
    const reasons: Reason[] = [];
    const add = (rule: RuleName, severity: Severity) => reasons.push({ rule, severity, message: MESSAGES[rule] });
    return { email: `${local}@${domain}`, local, domain, inbox: normalizeEmail(email), reasons, add };
  }

  function runSync(email: string) {
    const c = base(email);
    const { local, domain, inbox, add } = c;
    const valid = local.length >= 1 && local.length <= 64 && c.email.length <= 254 && SYNTAX.test(c.email);
    if (!valid) { if (rules.syntax) add("syntax", rules.syntax.severity); return { c, done: true }; }
    if (allowed(inbox, domain)) return { c, done: true };
    if (denied(inbox, domain)) add("denyList", B);
    const l = lists();
    const real = inDomainSet(domain, l.never);
    if (rules.disposableDomain && !real && inDomainSet(domain, l.domains)) add("disposableDomain", rules.disposableDomain.severity);
    if (rules.tempGmailPool && isGmail(domain) && l.inboxes.has(inbox.split("@")[0])) add("tempGmailPool", rules.tempGmailPool.severity);
    if (rules.plusTag && local.includes("+")) add("plusTag", rules.plusTag.severity);
    if (rules.dotTrick && (!rules.dotTrick.gmailOnly || isGmail(domain)) && local.split(".").length - 1 >= rules.dotTrick.maxDots) add("dotTrick", rules.dotTrick.severity);
    if (rules.googlemailAlias && domain === "googlemail.com") add("googlemailAlias", rules.googlemailAlias.severity);
    return { c, done: false };
  }

  function finish(c: ReturnType<typeof base>): CheckResult {
    const verdict = c.reasons.some((r) => r.severity === B) ? "block" : c.reasons.length ? "review" : "allow";
    return { verdict, reasons: c.reasons, email: c.email, domain: c.domain, inbox: c.inbox };
  }

  async function badMailServer(domain: string): Promise<boolean> {
    if (options.dns === false || inDomainSet(domain, lists().never)) return false;
    const hit = mxCache.get(domain);
    if (hit && Date.now() - hit.at < 3_600_000) return hit.bad;
    const dns = options.dns ?? (await defaultResolver());
    if (!dns) return false; // no DNS here (browser, edge): pass
    try {
      const mx = (await withTimeout(dns.resolveMx(domain), timeout)).sort((a, b) => a.priority - b.priority).map((m) => m.exchange);
      let bad = mx.some(isBadMailHost);
      if (!bad) {
        const ips = (await Promise.all(mx.slice(0, 2).map((h) => withTimeout(dns.resolve4(h), timeout).catch(() => [] as string[])))).flat();
        bad = ips.some((ip) => lists().ips.has(ip));
      }
      if (mxCache.size >= 5000) mxCache.delete(mxCache.keys().next().value!);
      mxCache.set(domain, { at: Date.now(), bad });
      return bad;
    } catch {
      return false; // no MX, lookup failed or timed out: fail open, and don't cache it
    }
  }

  return {
    checkSync(email) {
      return finish(runSync(email).c);
    },
    async check(email, extra = {}) {
      const { c, done } = runSync(email);
      // Once something blocks, skip the slow lookups: the answer can't change.
      if (!done && !c.reasons.some((r) => r.severity === B)) {
        if (rules.mailServer && (await badMailServer(c.domain))) c.add("mailServer", rules.mailServer.severity);
        if (rules.inboxTaken && options.isInboxTaken && (await options.isInboxTaken(c.inbox))) c.add("inboxTaken", rules.inboxTaken.severity);
        const phone = extra.phone ? normalizePhone(extra.phone) : "";
        if (rules.phoneReuse && options.accountsWithPhone && phone && (await options.accountsWithPhone(phone)) >= rules.phoneReuse.max) c.add("phoneReuse", rules.phoneReuse.severity);
      }
      return finish(c);
    },
  };
}
