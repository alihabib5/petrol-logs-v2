// The browser side of the email links: js/core/account.js run with a fake browser and a fake Supabase.
import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";

const read = (f) => readFileSync(new URL("../js/core/" + f, import.meta.url), "utf8");
const code = read("platform.js") + read("account.js") + ";Account";
let calls, passwordReply, verifyOk;

/* one browser: its own storage */
function browser() {
  const store = new Map(), S = {}, started = [];
  const kv = { get: (k) => store.has(k) ? JSON.parse(store.get(k)) : null, set: (k, v) => store.set(k, JSON.stringify(v)), del: (k) => store.delete(k) };
  const user = { id: "u1", email: "me@example.com", user_metadata: { name: "Me" } };
  const fetch = async (url, o) => {
    const path = url.replace("https://sb.example", ""), body = o.body ? JSON.parse(o.body) : null;
    calls.push({ path, method: o.method, body });
    if (path === "/api/auth-email") return Response.json({ ok: true });
    if (path === "/auth/v1/verify") return verifyOk ? Response.json({ access_token: "a", refresh_token: "r", user }) : Response.json({}, { status: 403 });
    if (o.method === "PUT") return passwordReply();
    return Response.json(user);
  };
  const Account = vm.runInNewContext(code, {
    PETROL_CONFIG: { SUPABASE_URL: "https://sb.example", SUPABASE_PUBLISHABLE_KEY: "k" }, S, kv, fetch, crypto, TextEncoder, TextDecoder, Uint8Array, Date,
    Auth: { startAccount: (u) => started.push(u.email) },
  });
  return { Account, S, kv, started, stored: () => [...store.values()].join() };
}
const signUp = async (b, password) => {
  await b.Account.signup({ name: "Me", email: "me@example.com", password });
  return { type: "signup", code: "c", key: calls.at(-1).body.key };
};
const savedPasswords = () => calls.filter((c) => c.method === "PUT").map((c) => c.body.password);
beforeEach(() => { calls = []; verifyOk = true; passwordReply = () => Response.json({}); });

test("sign-up neither sends nor stores the typed password in readable form", async () => {
  const b = browser();
  await signUp(b, "correct horse");
  assert.doesNotMatch(JSON.stringify(calls) + b.stored(), /correct horse/);
  assert.ok(!b.stored().includes(calls[0].body.key));
});
test("Verify Email in the same browser saves the typed password and signs in", async () => {
  const b = browser(), link = await signUp(b, "correct hörse");
  assert.equal(await b.Account.followLink(link), true);
  assert.deepEqual(savedPasswords(), ["correct hörse"]);
  assert.deepEqual(b.started, ["me@example.com"]);
  assert.equal(b.kv.get("petrol-signup"), null);
});
test("in another browser, or with a stranger's link, it asks for a password and signs nobody in", async () => {
  const mine = browser(), stranger = browser();
  await signUp(mine, "my own password");
  const link = await signUp(stranger, "stranger password");
  for (const b of [mine, browser()]) {
    assert.equal(await b.Account.followLink(link), false);
    assert.deepEqual([savedPasswords(), b.started, b.S.rec.email], [[], [], "me@example.com"]);
  }
  await mine.Account.finishReset("chosen by owner", "chosen by owner");
  assert.deepEqual(savedPasswords(), ["chosen by owner"]);
  assert.deepEqual(mine.started, ["me@example.com"]);
});
test("a refused password leads to the form, where another one can be tried", async () => {
  const b = browser(), link = await signUp(b, "leaked password");
  passwordReply = () => Response.json({ error_code: "weak_password", msg: "Too weak" }, { status: 422 });
  assert.equal(await b.Account.followLink(link), false);
  assert.equal(b.S.sync, "Too weak");
  await assert.rejects(b.Account.finishReset("another weak one", "another weak one"), /Too weak/);
  passwordReply = () => Response.json({ error_code: "same_password" }, { status: 422 });
  await b.Account.finishReset("a strong password", "a strong password");
  assert.deepEqual(b.started, ["me@example.com"]);
});
test("an expired link says so and keeps the waiting password for a newer link", async () => {
  const b = browser(), link = await signUp(b, "correct horse");
  verifyOk = false;
  await assert.rejects(b.Account.followLink(link), /expired or was already used/);
  assert.ok(b.kv.get("petrol-signup"));
});
test("leaving the password form ends the session the link opened", async () => {
  const b = browser();
  await b.Account.followLink({ type: "recovery", code: "c", key: "" });
  b.Account.dropLink();
  assert.equal(b.S.rec, null);
  assert.equal(calls.at(-1).path, "/auth/v1/logout?scope=local");
});
test("a waiting password is removed after a day", async () => {
  const b = browser();
  await signUp(b, "correct horse");
  b.Account.dropOldSignup();
  assert.ok(b.kv.get("petrol-signup"));
  b.kv.set("petrol-signup", { ...b.kv.get("petrol-signup"), at: Date.now() - 864e5 - 1 });
  b.Account.dropOldSignup();
  assert.equal(b.kv.get("petrol-signup"), null);
});
