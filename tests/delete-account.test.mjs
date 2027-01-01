// Account deletion and the phone app's access to the server. A fake Supabase and Google; nothing leaves this computer.
import { test, before, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { setEnv, fakeSupabase, call } from "./helpers.mjs";

const PHONES = ["https://localhost", "capacitor://localhost"];
let db, api, errors;
before(async () => {
  globalThis.fetch = (...a) => db.handle(...a);
  console.error = (...a) => errors.push(a.join(" "));
  api = { remove: await import("../api/delete-account.mjs"), reminder: await import("../api/service-reminder.mjs"), email: await import("../api/auth-email.mjs") };
});
beforeEach(() => { db = fakeSupabase(); errors = []; setEnv(1); });

test("deletes an email account: reminders first, then the sign-in", async () => {
  assert.deepEqual(await call(api.remove.POST, { account_token: "good" }), { status: 200, body: { ok: true } });
  assert.deepEqual(db.deleted, ["/rest/v1/service_reminders?user_key=eq.account:u1", "/auth/v1/admin/users/u1"]);
});
test("deletes a Google sign-in record", async () => {
  assert.equal((await call(api.remove.POST, { google_token: "ok" })).status, 200);
  assert.deepEqual(db.deleted, ["/rest/v1/service_reminders?user_key=eq.google:9", "/rest/v1/app_users?google_sub=eq.9"]);
});
test("only the caller can be deleted, whatever the request says", async () => {
  await call(api.remove.POST, { account_token: "good", id: "account:victim", user_key: "account:victim" });
  assert.ok(!db.deleted.join().includes("victim"));
});
test("refuses callers it cannot identify, and other websites", async () => {
  for (const b of [null, {}, { account_token: "no" }, { google_token: "bad" }]) assert.equal((await call(api.remove.POST, b)).status, 401);
  assert.equal((await call(api.remove.POST, { account_token: "good" }, { origin: "https://evil.example" })).status, 403);
  assert.deepEqual(db.deleted, []);
});
test("a failed step says so without details, and trying again is safe", async () => {
  db.failDelete = "/admin/users/";
  const r = await call(api.remove.POST, { account_token: "good" });
  assert.equal(r.status, 500);
  assert.doesNotMatch(JSON.stringify(r.body), /secret|u1/);
  assert.doesNotMatch(errors.join(), /u1/);
  db.failDelete = ""; db.gone = true;
  assert.equal((await call(api.remove.POST, { account_token: "good" })).status, 200);
});
test("missing settings stop it before anything is deleted", async () => {
  delete process.env.SUPABASE_SECRET_KEY;
  assert.equal((await call(api.remove.POST, { account_token: "good" })).status, 500);
  assert.deepEqual(db.deleted, []);
});

test("the phone app may call every function, and can read refusals too", async () => {
  for (const f of Object.values(api)) {
    const ask = (origin, method = "POST") => new Request("https://safri.vercel.app/api/x", { method, headers: { origin, "Content-Type": "application/json" }, ...(method === "POST" ? { body: "{}" } : {}) });
    const allowed = (r) => r.headers.get("access-control-allow-origin");
    for (const phone of PHONES) {
      const pre = f.OPTIONS(ask(phone, "OPTIONS"));
      assert.equal(pre.status, 204);
      assert.equal(allowed(pre), phone);
      const refused = await f.POST(ask(phone));
      assert.ok(refused.status === 400 || refused.status === 401);
      assert.equal(allowed(refused), phone);
    }
    for (const evil of ["https://evil.example", "http://localhost", "https://localhost.evil.example"]) {
      assert.equal(allowed(f.OPTIONS(ask(evil, "OPTIONS"))), null);
      const r = await f.POST(ask(evil));
      assert.equal(r.status, 403);
      assert.equal(allowed(r), null);
    }
  }
});
