// Guards the data itself: valid lines only, and no real provider in any block list.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readList, gmailInbox } from "../scripts/lib.mjs";

test("every data file parses (readList throws on a bad line)", () => {
  for (const k of ["disposable", "domains", "hosts", "ips", "inboxes", "never"]) assert.ok(readList(k).length > 0, k);
});

test("no block list contains a never-block provider or a parent of one", () => {
  const never = readList("never");
  for (const k of ["disposable", "domains", "hosts"]) {
    const clash = readList(k).filter((d) => never.some((n) => n === d || n.endsWith("." + d)));
    assert.deepEqual(clash, [], `${k} contains real providers`);
  }
});

test("gmailInbox strips dots, +tags and googlemail, and rejects anything else", () => {
  assert.equal(gmailInbox("Sin.Pyl.a.nel+x1@googlemail.com"), "sinpylanel");
  assert.equal(gmailInbox('evil"]);//@gmail.com'), null);
  assert.equal(gmailInbox("x@yahoo.com"), null);
});
