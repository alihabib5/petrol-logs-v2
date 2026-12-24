import { test, before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { startMail, setEnv, fakeSupabase, call } from "./helpers.mjs";

let mail, db, POST;
const signup = { action: "signup", name: "Ali", email: "New@Example.com", key: "a1".repeat(16) };
const until = async (ok) => { for (let i = 0; i < 100 && !ok(); i++) await new Promise((r) => setTimeout(r, 20)); };
const settle = () => new Promise((r) => setTimeout(r, 150));

before(async () => {
  mail = await startMail();
  setEnv(mail.port);
  globalThis.fetch = (...a) => db.handle(...a);
  console.error = () => {};
  ({ POST } = await import("../api/auth-email.mjs"));
});
after(() => mail.stop());
beforeEach(() => { mail.sent = []; mail.refuse = false; db = fakeSupabase(); setEnv(mail.port); });

test("sign-up creates the account and emails a confirm link to that address over TLS", async () => {
  const r = await call(POST, signup);
  assert.equal(r.status, 200);
  assert.deepEqual(mail.sent[0].to, ["new@example.com"]);
  assert.ok(mail.sent[0].secure);
  assert.match(mail.sent[0].body, new RegExp(`https://safri\\.vercel\\.app/app#token_hash=${db.users["new@example.com"].code}&type=signup&k=${signup.key}`));
  assert.match(mail.sent[0].raw, /^Subject: Verify Email\r$/m);
  assert.match(mail.sent[0].body, />Verify Email<\/a>/);
  assert.equal(mail.sent.length, 1);
  assert.equal(db.users["new@example.com"].name, "Ali");
});
test("the reply never contains the link or its code", async () => {
  assert.deepEqual((await call(POST, signup)).body, { ok: true });
});
test("an account that is not verified never keeps a password someone else chose, whichever link is asked for", async () => {
  for (const body of [signup, { action: "recover", email: signup.email }]) {
    db.users["new@example.com"] = { id: "x", password: "stranger's" };
    mail.sent = [];
    await call(POST, { ...body, password: "typed by caller" });
    await until(() => mail.sent.length);
    assert.doesNotMatch(db.users["new@example.com"].password, /stranger|caller/);
    assert.ok(mail.sent[0].body.includes("token_hash=" + db.users["new@example.com"].code + "&"));
  }
});
test("no link is sent when that password cannot be replaced", async () => {
  db.failPassword = true;
  assert.equal((await call(POST, signup)).status, 500);
  assert.equal(mail.sent.length, 0);
});
test("sign-up without a key still works: the link then asks for a password", async () => {
  assert.equal((await call(POST, { ...signup, key: undefined })).status, 200);
  assert.doesNotMatch(mail.sent[0].body, /&k=/);
});
test("sign-up for a confirmed account looks the same, sends no confirm link and keeps the password", async () => {
  db.users["new@example.com"] = { id: "x", password: "original", confirmed: true };
  assert.deepEqual(await call(POST, signup), { status: 200, body: { ok: true } });
  assert.match(mail.sent[0].body, /already have/i);
  assert.doesNotMatch(mail.sent[0].body, /token_hash/);
  assert.equal(db.users["new@example.com"].password, "original");
});
test("reset emails a link to a known address", async () => {
  db.users["a@example.com"] = { id: "a", confirmed: true };
  assert.equal((await call(POST, { action: "recover", email: "a@example.com" })).status, 200);
  await until(() => mail.sent.length);
  assert.match(mail.sent[0].body, new RegExp(`#token_hash=${db.users["a@example.com"].code}&type=recovery`));
  assert.ok(!db.calls.some((c) => c.url.includes("/admin/users/")));      // a verified account keeps its password until the link is used
});
test("reset for an unknown address looks the same and sends nothing", async () => {
  assert.deepEqual(await call(POST, { action: "recover", email: "nobody@example.com" }), { status: 200, body: { ok: true } });
  await settle();
  assert.equal(mail.sent.length, 0);
});
test("reset answers before Gmail does, and a failure looks the same, so nobody can tell which addresses have accounts", async () => {
  db.users["a@example.com"] = { id: "a", confirmed: true };
  mail.refuse = true;
  assert.deepEqual(await call(POST, { action: "recover", email: "a@example.com" }), { status: 200, body: { ok: true } });
  await settle();
  db.failAdmin = true;
  assert.equal((await call(POST, { action: "recover", email: "a@example.com" })).status, 200);
  await settle();
});
test("bad input is refused before anything is counted, created or sent", async () => {
  const bad = [null, {}, { action: "other", email: "a@example.com" }, { ...signup, email: "x" }, { ...signup, email: "a@example.com\r\nBcc: b@example.com" },
    { ...signup, email: "a@example.com,b@example.com" }, { ...signup, email: "x".repeat(250) + "@example.com" }, { ...signup, name: " " }, { ...signup, name: "x".repeat(61) },
    { ...signup, key: "https://evil.example" }, { ...signup, key: 5 }, { ...signup, key: "A1".repeat(16) }];
  for (const b of bad) assert.equal((await call(POST, b)).status, 400, JSON.stringify(b));
  assert.equal(db.calls.length, 0);
});
test("over the limit: 429, and nothing is created or sent", async () => {
  db.limit = "email";
  assert.equal((await call(POST, signup)).status, 429);
  assert.equal(mail.sent.length, 0);
  assert.deepEqual(db.users, {});
});
test("the limits get hashes, never the plain email or address", async () => {
  await call(POST, signup, { "x-real-ip": "203.0.113.9" });
  const sent = JSON.stringify(db.calls[0].body);
  assert.doesNotMatch(sent, /example\.com|203\.0\.113/);
  assert.match(db.calls[0].body.p_ip, /^[0-9a-f]{64}$/);
});
test("a name cannot put a link or a new line in the email", async () => {
  await call(POST, { ...signup, name: "Win at https://evil.example\r\nnow" });
  assert.doesNotMatch(mail.sent[0].raw, /evil/);
});
test("address variants and one IPv6 network share a limit", async () => {
  const claimed = async (email, ip) => { await call(POST, { ...signup, email }, { "x-real-ip": ip }); return db.calls.findLast((c) => c.url.endsWith("claim_auth_email")).body; };
  const a = await claimed("jo.hn+1@gmail.com", "2001:db8:1:2::1"), b = await claimed("john@gmail.com", "2001:db8:1:2:ffff::9"), c = await claimed("jo.hn@example.com", "2001:db8:1:3::1");
  assert.deepEqual(a, b);
  assert.notEqual(c.p_ip, a.p_ip);
  assert.notEqual(c.p_email, (await claimed("john@example.com", "203.0.113.1")).p_email);
});
test("Gmail or Supabase failing gives an error without details", async () => {
  mail.refuse = true;
  const r = await call(POST, signup);
  assert.equal(r.status, 502);
  assert.doesNotMatch(JSON.stringify(r.body), /login|smtp|token_hash/i);
  db.failAdmin = true;
  assert.equal((await call(POST, signup)).status, 500);
});
test("missing settings give 500 and send nothing", async () => {
  delete process.env.SMTP_PASSWORD;
  assert.equal((await call(POST, signup)).status, 500);
  assert.equal(db.calls.length, 0);
});
test("Safri's own key setting is used before the one Vercel's Supabase connection manages, in either case", async () => {
  for (const name of ["SAFRI_SUPABASE_KEY", "safri_supabase_key"]) {
    process.env[name] = " own-key ";
    await call(POST, signup);
    delete process.env[name];
    assert.equal(db.calls.at(-1).key, "own-key");
  }
  await call(POST, signup);
  assert.equal(db.calls.at(-1).key, "test-secret");
});
test("a request from another website is refused", async () => {
  assert.equal((await call(POST, signup, { Origin: "https://evil.example" })).status, 403);
  assert.equal((await call(POST, signup, { Origin: "https://safri.vercel.app" })).status, 200);
});
