import { test, before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { startMail, setEnv, fakeSupabase, call } from "./helpers.mjs";

let mail, db, POST;
const due = {
  vehicle: { plate: "LEC-1", name: "Civic\r\nBcc: evil@example.com" }, odometer: 15200, email: "victim@example.com",
  items: [{ key: "a", label: "Engine oil", dueKm: 15000 }, { key: "b", label: "Tyre", dueKm: 15200 }, { key: "c", label: "Coolant", dueKm: 20000 }],
};
const mine = { ...due, account_token: "good" };

before(async () => {
  mail = await startMail();
  setEnv(mail.port);
  globalThis.fetch = (...a) => db.handle(...a);
  console.error = () => {};
  ({ POST } = await import("../api/service-reminder.mjs"));
});
after(() => mail.stop());
beforeEach(() => { mail.sent = []; mail.refuse = false; db = fakeSupabase(); setEnv(mail.port); });

test("emails what is due, only to the signed-in address", async () => {
  assert.deepEqual((await call(POST, mine)).body, { ok: true, sent: 2 });
  assert.deepEqual(mail.sent[0].to, ["me@example.com"]);
  assert.match(mail.sent[0].body, /Engine oil: due at 15,000 km \(200 km over\)/);
  assert.match(mail.sent[0].body, /Tyre: due at 15,200 km \(due now\)/);
  assert.doesNotMatch(mail.sent[0].body, /Coolant/);
  assert.doesNotMatch(mail.sent[0].raw, /^Bcc:/m);
});
test("works for a Google sign-in", async () => {
  await call(POST, { ...due, google_token: "ok" });
  assert.deepEqual(mail.sent[0].to, ["g@example.com"]);
});
test("each reminder is sent once", async () => {
  await call(POST, mine);
  assert.deepEqual((await call(POST, mine)).body, { ok: true, sent: 0 });
  assert.equal(mail.sent.length, 1);
});
test("a failed send can be tried again", async () => {
  mail.refuse = true;
  assert.equal((await call(POST, mine)).status, 502);
  mail.refuse = false;
  assert.equal((await call(POST, mine)).body.sent, 2);
});
test("refuses callers it cannot identify", async () => {
  for (const t of [{}, { account_token: "no" }, { account_token: "unconfirmed" }, { google_token: "bad" }]) assert.equal((await call(POST, { ...due, ...t })).status, 401);
  assert.equal(mail.sent.length, 0);
});
test("refuses when nothing is due or the request is broken", async () => {
  for (const b of [null, { ...mine, items: [due.items[2]] }, { ...mine, odometer: "x" }, { ...mine, items: "x" }]) assert.equal((await call(POST, b)).status, 400);
});
test("daily limit and missing settings", async () => {
  db.reminderLimit = true;
  assert.equal((await call(POST, mine)).status, 429);
  delete process.env.SUPABASE_SECRET_KEY;
  assert.equal((await call(POST, mine)).status, 500);
});
