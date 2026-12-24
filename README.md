# realinbox

**Stop fake signups.** One check tells you whether an email address belongs to a real person or to a throwaway: disposable domains, temp-mail servers, "temporary Gmail" services, dot and `+tag` tricks, and phones used on too many accounts.

- **Zero dependencies.** Works in Node, Bun and Deno. `checkSync` also works in browsers and edge runtimes.
- **Rules you control.** Pick a preset, then switch single rules on or off.
- **Never hard-blocks a doubtful case by default.** Sure things are `block`. Doubtful things are `review`, so you decide.
- **Fails open.** If a DNS lookup breaks or times out, the address passes. A network hiccup never locks people out.

```sh
npm install realinbox
```

## Quick start

```ts
import { check } from "realinbox";

const result = await check("someone@mailinator.com");
// {
//   verdict: "block",
//   reasons: [{ rule: "disposableDomain", severity: "block", message: "Temporary or disposable email addresses are not allowed." }],
//   email: "someone@mailinator.com", domain: "mailinator.com", inbox: "someone@mailinator.com"
// }

if (result.verdict === "block") throw new Error(result.reasons[0].message);
```

`verdict` is one of:

| verdict | meaning | what most apps do |
|---|---|---|
| `allow` | nothing found | let them in |
| `review` | looks unusual, not certain | let them in but flag the account, ask for more proof, or hold their actions for a human |
| `block` | certain enough to refuse | refuse the signup and show `reasons[0].message` |

## Choose your rules

```ts
import { createGuard } from "realinbox";

const guard = createGuard({
  preset: "balanced",                          // "relaxed" | "balanced" (default) | "strict"
  rules: {
    plusTag: "block",                          // switch a rule on, with a severity
    dotTrick: { maxDots: 3, severity: "block" },
    googlemailAlias: false,                    // switch a rule off
  },
  allow: ["partner-school.edu"],               // never block these (domains match subdomains too)
  deny: ["annoying.example", "spammer@gmail.com"], // always block these (addresses match in any Gmail spelling)
});

const result = await guard.check(email, { phone });
```

Create the guard once and reuse it. It caches DNS answers for an hour.

### Rules

| rule | catches | relaxed | balanced | strict |
|---|---|---|---|---|
| `syntax` | not an email address at all | block | block | block |
| `disposableDomain` | ~150,000 known throwaway domains, and any subdomain of them | block | block | block |
| `tempGmailPool` | real Gmail inboxes handed out by "temporary Gmail" sites (Emailnator and similar), in any dot, `+tag` or googlemail.com spelling | block | block | block |
| `mailServer` | brand-new throwaway domains whose mail goes to a known temp-mail server or IP (DNS lookup, server only) | off | block | block |
| `dotTrick` | Gmail addresses with 4 or more dots (`a.b.c.d.e@gmail.com`) | off | review | block |
| `googlemailAlias` | the old `@googlemail.com` spelling, which real people rarely type now | off | review | block |
| `plusTag` | `name+anything@...` | off | off | block |
| `inboxTaken` | another account already uses this inbox (needs `isInboxTaken`) | off | block | block |
| `phoneReuse` | too many accounts on one phone number (needs `accountsWithPhone`) | off | review | block |
| `denyList` | anything in your `deny` option | always | always | always |

How the switches work:
- `false` turns a rule off. `"block"` or `"review"` turns it on with that severity.
- `true` turns it on with the preset's severity, or `block` if the preset had it off.
- `dotTrick` takes `{ maxDots, gmailOnly, severity }`. The defaults are 4 dots and Gmail only.
- `phoneReuse` takes `{ max, severity }`. The default is 3 accounts.

Big real providers (gmail.com, outlook.com, yahoo.com, icloud.com, proton.me and others) are never flagged by a list rule, even if a public list adds them by mistake.

### One inbox, one account

Gmail delivers `a.b.c@gmail.com`, `abc+vote@gmail.com` and `abc@googlemail.com` to the same inbox, so one person can sign up again and again. `normalizeEmail` gives you the real inbox:

```ts
import { createGuard, normalizeEmail, normalizePhone } from "realinbox";

normalizeEmail("A.B.C+vote@googlemail.com"); // "abc@gmail.com"

// Store normalizeEmail(email) and normalizePhone(phone) on each user, then:
const guard = createGuard({
  isInboxTaken: async (inbox) => !!(await db.user.findFirst({ where: { inbox } })),
  accountsWithPhone: async (phone) => db.user.count({ where: { phone } }),
});
await guard.check(email, { phone });
```

## Examples

### Better Auth

```ts
import { betterAuth } from "better-auth";
import { APIError } from "better-auth/api";
import { createGuard } from "realinbox";

const guard = createGuard();

export const auth = betterAuth({
  // ...your config
  databaseHooks: {
    user: {
      create: {
        before: async (user) => {
          const r = await guard.check(user.email);
          if (r.verdict === "block") throw new APIError("BAD_REQUEST", { message: r.reasons[0].message });
        },
      },
    },
  },
});
```

This runs for every new account, whatever the sign-in method. To refuse before an email code is even sent, run the same check in a `hooks.before` middleware on the send-code route.

### Next.js server action

```ts
"use server";
import { check } from "realinbox";

export async function signUp(formData: FormData) {
  const email = String(formData.get("email"));
  const r = await check(email);
  if (r.verdict === "block") return { error: r.reasons[0].message };
  // ...create the account; if r.verdict === "review", mark it for a look
}
```

### Express

```ts
import express from "express";
import { createGuard } from "realinbox";

const guard = createGuard({ preset: "strict" });
const app = express().use(express.json());

app.post("/signup", async (req, res, next) => {
  const r = await guard.check(req.body.email, { phone: req.body.phone });
  if (r.verdict === "block") return res.status(400).json({ error: r.reasons[0].message });
  next();
});
```

### In the browser (instant feedback only)

```ts
import { checkSync } from "realinbox";

const r = checkSync(input.value); // lists and shapes only, no network
if (r.verdict === "block") showError(r.reasons[0].message);
```

A browser check can be skipped by anyone, so always run `check` on the server too. The package carries about 2.6 MB of lists, so think twice before putting it in a client bundle.

## Edge runtimes and DNS

`check` uses Node's DNS for the `mailServer` rule. Where that isn't available (Cloudflare Workers, Vercel Edge, browsers), the rule passes quietly. You can bring your own resolver, for example DNS over HTTPS:

```ts
createGuard({
  dns: {
    resolveMx: async (domain) => {
      const r = await fetch(`https://cloudflare-dns.com/dns-query?name=${domain}&type=MX`, { headers: { accept: "application/dns-json" } }).then((x) => x.json());
      return (r.Answer ?? []).map((a: { data: string }) => { const [priority, exchange] = a.data.split(" "); return { priority: Number(priority), exchange }; });
    },
    resolve4: async (host) => {
      const r = await fetch(`https://cloudflare-dns.com/dns-query?name=${host}&type=A`, { headers: { accept: "application/dns-json" } }).then((x) => x.json());
      return (r.Answer ?? []).filter((a: { type: number }) => a.type === 1).map((a: { data: string }) => a.data);
    },
  },
});
```

Pass `dns: false` to switch DNS off completely. `dnsTimeoutMs` sets the time limit for one lookup (default 3000).

## Where the data comes from

| list | file | updated |
|---|---|---|
| public disposable domains (~150,000) | `data/disposable-domains.txt` | weekly, automatically |
| extra domains seen in real abuse | `data/extra-domains.txt` | by hand |
| temp-mail servers (MX host names) | `data/mail-hosts.txt` | by hand |
| temp-mail server IPs | `data/mail-ips.txt` | by hand |
| temporary-Gmail inboxes | `data/temp-gmail-inboxes.txt` | by hand |
| providers never to block | `data/never-block.txt` | by hand |

A GitHub Action refreshes the public list every week and publishes a new patch version when it changes, so `npm update realinbox` keeps you current. `dataInfo()` tells you which data version you have.

## Found a fake that got through, or a real person who got blocked?

Open an issue with the domain or address. Leave out the person's name and anything else private. Pull requests that add entries are welcome too: see [CONTRIBUTING.md](CONTRIBUTING.md).

## License

MIT. The public disposable-domain list is collected from community lists. See [CONTRIBUTING.md](CONTRIBUTING.md#data-sources).
