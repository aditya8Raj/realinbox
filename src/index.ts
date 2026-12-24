import { createGuard, type Guard } from "./guard.js";
import type { CheckResult } from "./types.js";

export { createGuard, PRESETS, type Guard } from "./guard.js";
export { normalizeEmail, normalizePhone, PLUS_DOMAINS } from "./normalize.js";
export { dataInfo } from "./lists.js";
export type * from "./types.js";

let shared: Guard | undefined;
/** check() with the "balanced" preset. Use createGuard() to change the rules. */
export const check = (email: string, extra?: { phone?: string }): Promise<CheckResult> => (shared ??= createGuard()).check(email, extra);
/** checkSync() with the "balanced" preset: no network, safe in browsers and edge runtimes. */
export const checkSync = (email: string): CheckResult => (shared ??= createGuard()).checkSync(email);
