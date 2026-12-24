export type Severity = "block" | "review";
export type Verdict = "allow" | "review" | "block";
export type Preset = "relaxed" | "balanced" | "strict";

export type RuleName =
  | "syntax" | "denyList" | "disposableDomain" | "mailServer" | "tempGmailPool"
  | "plusTag" | "dotTrick" | "googlemailAlias" | "inboxTaken" | "phoneReuse";

/** A rule is off (false), on with the preset's severity (true), or on with a severity you choose. */
export type Toggle = boolean | Severity;

export interface RuleSettings {
  /** Not a usable email address at all. */
  syntax: Toggle;
  /** The domain (or a parent domain) is on a disposable-email list. */
  disposableDomain: Toggle;
  /** The domain's mail goes to a server known to serve only throwaway inboxes (needs DNS; server-side only). */
  mailServer: Toggle;
  /** A real Gmail inbox handed out by a "temporary Gmail" service, in any dot/+tag/googlemail.com spelling. */
  tempGmailPool: Toggle;
  /** The address has a +tag (name+anything@...). */
  plusTag: Toggle;
  /** Many dots before the @. maxDots: how many dots trigger it (default 4). gmailOnly: only check Gmail addresses (default true). */
  dotTrick: false | { severity?: Severity; maxDots?: number; gmailOnly?: boolean };
  /** The old googlemail.com spelling of Gmail, which real people rarely type any more. */
  googlemailAlias: Toggle;
  /** Another account already uses this inbox (needs the isInboxTaken option). */
  inboxTaken: Toggle;
  /** Too many accounts use this phone number (needs the accountsWithPhone option). max: allowed accounts per number (default 3). */
  phoneReuse: false | { severity?: Severity; max?: number };
}

export interface Resolver {
  resolveMx(domain: string): Promise<{ exchange: string; priority: number }[]>;
  resolve4(host: string): Promise<string[]>;
}

export interface GuardOptions {
  /** Starting point for the rules. Default "balanced". */
  preset?: Preset;
  /** Override single rules on top of the preset: { plusTag: "block", dotTrick: { maxDots: 3 }, mailServer: false }. */
  rules?: Partial<{ [K in keyof RuleSettings]: RuleSettings[K] | true }>;
  /** Domains (any subdomain matches) or full addresses that are always allowed. */
  allow?: string[];
  /** Domains (any subdomain matches) or full addresses that are always blocked. Full addresses match in any dot/+tag spelling. */
  deny?: string[];
  /** DNS for the mailServer rule. Default: Node's resolver. Pass your own (e.g. DNS-over-HTTPS on edge runtimes), or false to skip DNS. */
  dns?: Resolver | false;
  /** Time limit for one DNS lookup, in ms. Default 3000. On timeout the rule passes (fail open). */
  dnsTimeoutMs?: number;
  /** For inboxTaken: return true if an account already uses this normalized inbox (see normalizeEmail). */
  isInboxTaken?: (inbox: string) => boolean | Promise<boolean>;
  /** For phoneReuse: how many accounts already use this normalized phone (see normalizePhone). */
  accountsWithPhone?: (phone: string) => number | Promise<number>;
}

export interface Reason {
  rule: RuleName;
  severity: Severity;
  message: string;
}

export interface CheckResult {
  /** "block" if any reason blocks, "review" if any asks for review, otherwise "allow". */
  verdict: Verdict;
  /** Every rule that fired. Empty when the verdict is "allow". */
  reasons: Reason[];
  /** The address, trimmed and lower-cased. */
  email: string;
  domain: string;
  /** The inbox it delivers to (normalizeEmail). */
  inbox: string;
}
