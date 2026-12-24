import { test } from "node:test";
import assert from "node:assert/strict";
import { check, checkSync, createGuard, dataInfo, normalizeEmail, normalizePhone, PRESETS } from "../dist/index.js";

const rules = (r) => r.reasons.map((x) => x.rule).sort();
const noDns = { dns: false };

test("normalizeEmail: Gmail dots, +tags and googlemail.com are one inbox; other domains keep dots", () => {
  assert.equal(normalizeEmail(" A.B.C+vote@GoogleMail.com "), "abc@gmail.com");
  assert.equal(normalizeEmail("abc@gmail.com"), normalizeEmail("a.b.c+x@gmail.com"));
  assert.equal(normalizeEmail("name+shop@outlook.com"), "name@outlook.com");
  assert.equal(normalizeEmail("first.last@college.ac.in"), "first.last@college.ac.in");
  assert.equal(normalizeEmail("a+b@example.com"), "a+b@example.com");
});

test("normalizePhone keeps the last 10 digits", () => {
  assert.equal(normalizePhone("+91 98765-43210"), "9876543210");
  assert.equal(normalizePhone("098765 43210"), "9876543210");
});

test("ordinary addresses are allowed", () => {
  for (const e of ["john.smith@gmail.com", "someone@yahoo.com", "a.b.c@gmail.com", "teacher@school.edu.in", "x@outlook.com"]) {
    const r = createGuard(noDns).checkSync(e);
    assert.equal(r.verdict, "allow", `${e}: ${rules(r)}`);
  }
});

test("syntax: junk is blocked", () => {
  for (const e of ["", "nope", "a@b", "a b@gmail.com", "@gmail.com", "a@@gmail.com", `${"x".repeat(65)}@gmail.com`]) {
    assert.deepEqual(rules(checkSync(e)), ["syntax"], JSON.stringify(e));
  }
});

test("disposableDomain: public list, extra list and subdomains", () => {
  assert.deepEqual(rules(checkSync("x@mailinator.com")), ["disposableDomain"]);
  assert.deepEqual(rules(checkSync("x@kezmail.com")), ["disposableDomain"]); // extra-domains.txt
  assert.deepEqual(rules(checkSync("x@sandbox.zazamail.link")), ["disposableDomain"]); // subdomain of an extra entry
  assert.equal(checkSync("x@mailinator.com").verdict, "block");
});

test("never-block providers are never flagged by a list, even for subdomains the public list carries", () => {
  assert.equal(checkSync("x@g.mail.com").verdict, "allow");
  assert.equal(checkSync("x@gmail.com").verdict, "allow");
});

test("tempGmailPool: every spelling of a known temp-Gmail inbox", () => {
  const g = createGuard({ ...noDns, preset: "relaxed" });
  for (const e of ["sin.pyl.a.nel@gmail.com", "SinPylaNel+abc12@gmail.com", "wipetmp+p9aj8@gmail.com"]) assert.deepEqual(rules(g.checkSync(e)), ["tempGmailPool"], e);
  assert.equal(g.checkSync("sinpylanel@yahoo.com").verdict, "allow");
  assert.equal(g.checkSync("sinpylanell@gmail.com").verdict, "allow");
});

test("balanced: doubtful shapes go to review, not block", () => {
  const g = createGuard(noDns);
  assert.deepEqual(rules(g.checkSync("a.b.c.d.e@gmail.com")), ["dotTrick"]);
  assert.equal(g.checkSync("a.b.c.d.e@gmail.com").verdict, "review");
  assert.equal(g.checkSync("sudhansu.sekhar.mohapatra.78@gmail.com").verdict, "allow"); // 3 dots is fine by default
  assert.equal(g.checkSync("a.b.c.d.e@company.com").verdict, "allow"); // dotTrick checks Gmail only by default
  assert.equal(g.checkSync("someone@googlemail.com").verdict, "review");
  assert.equal(g.checkSync("me+shop@gmail.com").verdict, "allow"); // plusTag is off in balanced
});

test("strict: every rule blocks", () => {
  const g = createGuard({ ...noDns, preset: "strict" });
  assert.equal(g.checkSync("me+shop@gmail.com").verdict, "block");
  assert.equal(g.checkSync("a.b.c.d.e@gmail.com").verdict, "block");
  assert.equal(g.checkSync("someone@googlemail.com").verdict, "block");
});

test("relaxed: only the sure cases", () => {
  const g = createGuard({ preset: "relaxed" });
  assert.equal(g.checkSync("a.b.c.d.e@googlemail.com").verdict, "allow");
  assert.equal(g.checkSync("x@mailinator.com").verdict, "block");
});

test("rules can be switched and tuned on top of a preset", () => {
  const g = createGuard({ ...noDns, rules: { plusTag: "block", dotTrick: { maxDots: 3, severity: "block", gmailOnly: false }, googlemailAlias: false } });
  assert.deepEqual(rules(g.checkSync("me+x@gmail.com")), ["plusTag"]);
  assert.equal(g.checkSync("a.b.c.d@company.com").verdict, "block");
  assert.equal(g.checkSync("someone@googlemail.com").verdict, "allow");
  const off = createGuard({ ...noDns, rules: { disposableDomain: false } });
  assert.equal(off.checkSync("x@mailinator.com").verdict, "allow");
  const on = createGuard({ ...noDns, preset: "relaxed", rules: { plusTag: true } }); // true with the preset off: block
  assert.equal(on.checkSync("me+x@gmail.com").verdict, "block");
  assert.throws(() => createGuard({ preset: "nope" }), /unknown preset/);
});

test("allow and deny lists: domains with subdomains, and full addresses in any Gmail spelling", () => {
  const g = createGuard({ ...noDns, allow: ["mailinator.com", "VIP+x@googlemail.com"], deny: ["annoying.example", "bad.guy@gmail.com"] });
  assert.equal(g.checkSync("x@mailinator.com").verdict, "allow");
  assert.equal(g.checkSync("v.i.p@gmail.com").verdict, "allow"); // allowed although googlemail would go to review
  assert.deepEqual(rules(g.checkSync("x@sub.annoying.example")), ["denyList"]);
  assert.deepEqual(rules(g.checkSync("badguy+new@gmail.com")), ["denyList"]);
  assert.equal(createGuard({ allow: ["ok.com"] }).checkSync("not an email").verdict, "block"); // syntax still applies
});

const fakeDns = (mx, a = {}) => ({
  resolveMx: async (d) => { if (!(d in mx)) throw Object.assign(new Error("ENOTFOUND"), { code: "ENOTFOUND" }); return mx[d]; },
  resolve4: async (h) => a[h] ?? [],
});

test("mailServer: MX host or MX IP of a throwaway service blocks; failures pass", async () => {
  const dns = fakeDns(
    { "fresh-throwaway.example": [{ exchange: "mail.wabblywabble.com", priority: 10 }], "ip-throwaway.example": [{ exchange: "mail.ip-throwaway.example", priority: 10 }], "real.example": [{ exchange: "mx.real.example", priority: 10 }] },
    { "mail.ip-throwaway.example": ["138.197.231.202"], "mx.real.example": ["203.0.113.5"] },
  );
  const g = createGuard({ dns });
  assert.deepEqual(rules(await g.check("x@fresh-throwaway.example")), ["mailServer"]);
  assert.deepEqual(rules(await g.check("x@ip-throwaway.example")), ["mailServer"]);
  assert.equal((await g.check("x@real.example")).verdict, "allow");
  assert.equal((await g.check("x@no-such-domain.example")).verdict, "allow"); // lookup error: fail open
  const slow = createGuard({ dnsTimeoutMs: 50, dns: { resolveMx: () => new Promise(() => {}), resolve4: async () => [] } });
  assert.equal((await slow.check("x@slow.example")).verdict, "allow"); // timeout: fail open
  assert.equal(createGuard({ dns }).checkSync("x@fresh-throwaway.example").verdict, "allow"); // checkSync never does DNS
});

test("mailServer skips real providers and already-blocked addresses", async () => {
  let lookups = 0;
  const dns = { resolveMx: async () => { lookups++; return []; }, resolve4: async () => [] };
  const g = createGuard({ dns });
  await g.check("x@gmail.com");
  await g.check("x@mailinator.com");
  assert.equal(lookups, 0);
});

test("inboxTaken and phoneReuse use your callbacks with normalized keys", async () => {
  const seen = [];
  const g = createGuard({
    dns: false,
    isInboxTaken: (inbox) => { seen.push(inbox); return inbox === "abc@gmail.com"; },
    accountsWithPhone: (phone) => { seen.push(phone); return phone === "9876543210" ? 3 : 0; },
  });
  assert.deepEqual(rules(await g.check("a.b.c+new@gmail.com")), ["inboxTaken"]);
  const r = await g.check("fresh@gmail.com", { phone: "+91 98765 43210" });
  assert.deepEqual(rules(r), ["phoneReuse"]);
  assert.equal(r.verdict, "review"); // phoneReuse is review in balanced
  assert.ok(seen.includes("abc@gmail.com") && seen.includes("9876543210"));
  assert.equal((await createGuard({ dns: false }).check("a.b.c@gmail.com", { phone: "1" })).verdict, "allow"); // no callbacks: rules skipped
});

test("result shape", async () => {
  const r = await check("  Some.One+X@GoogleMail.com ", {});
  assert.equal(r.email, "some.one+x@googlemail.com");
  assert.equal(r.domain, "googlemail.com");
  assert.equal(r.inbox, "someone@gmail.com");
  assert.ok(r.reasons.every((x) => x.message && x.severity));
});

test("presets cover every rule and the shipped data is loaded", () => {
  const keys = Object.keys(PRESETS.balanced).sort();
  assert.deepEqual(Object.keys(PRESETS.relaxed).sort(), keys);
  assert.deepEqual(Object.keys(PRESETS.strict).sort(), keys);
  const d = dataInfo();
  assert.ok(d.domains > 100_000 && d.mailHosts > 10 && d.mailIps > 10 && d.tempGmailInboxes > 100, JSON.stringify(d));
  assert.match(d.version, /^\d{4}-\d{2}-\d{2}$/);
});
