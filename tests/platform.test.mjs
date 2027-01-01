// The switch between website and phone app, and deleting an account from the app's side. Fake browser, fake phone.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";

const read = (f) => readFileSync(new URL("../js/" + f, import.meta.url), "utf8");
class Box extends Map { getItem(k) { return this.has(k) ? this.get(k) : null; } setItem(k, v) { this.set(k, String(v)); this[k] = v; } removeItem(k) { this.delete(k); delete this[k]; } }

function start({ phone = false, server = () => Response.json({ ok: true }) } = {}) {
  const calls = [], localStorage = new Box(), secrets = new Box(), said = [];
  const native = { secrets, isSecret: (k) => /^petrol-(acct|token|gtoken)/.test(k), googleToken: async (o) => { said.push(o); return { token: "g", expiresIn: 3600 }; }, googleRevoke: async (t) => { said.push("revoked " + t); }, forget: async () => { said.push("forgot"); } };
  const ctx = vm.createContext({
    window: phone ? { SafriNative: native } : {}, localStorage, Gs: {}, S: {}, render() {}, setTimeout, crypto, TextEncoder, TextDecoder, URLSearchParams,
    PETROL_CONFIG: { APP_ORIGIN: "https://safri.vercel.app", SUPABASE_URL: "https://sb.example", SUPABASE_PUBLISHABLE_KEY: "k", GOOGLE_CLIENT_ID: "x" },
    fetch: async (url, o) => { calls.push({ url, body: o.body && JSON.parse(o.body) }); return server(url); },
  });
  for (const f of ["core/platform", "core/storage", "core/auth", "core/account"]) vm.runInContext(read(f + ".js"), ctx);
  const run = (code) => vm.runInContext(code, ctx);
  const signIn = (sub = "u1") => run(`Account.save({access_token:"acc",refresh_token:"ref",expires_in:3600,user:{id:"${sub}",email:"me@example.com"}});Auth.startAccount({sub:"${sub}",email:"me@example.com"});DB.v=[{id:"A"}];DB.save()`);
  return { run, calls, localStorage, secrets, said, signIn };
}

test("the website calls its own address, the phone app the full one", () => {
  assert.equal(start().run(`Platform.api("/api/x")`), "/api/x");
  assert.equal(start({ phone: true }).run(`Platform.api("/api/x")`), "https://safri.vercel.app/api/x");
});
test("phone: tokens go to encrypted storage only; website: as before", () => {
  const phone = start({ phone: true }); phone.signIn();
  assert.match(phone.secrets.getItem("petrol-acct"), /ref/);
  assert.doesNotMatch([...phone.localStorage.values()].join(), /ref|acc"/);
  const web = start(); web.signIn();
  assert.match(web.localStorage.getItem("petrol-acct"), /ref/);
});
test("phone: Google sign-in goes through the phone and keeps its time limit", async () => {
  const a = start({ phone: true }); a.signIn();
  assert.equal(await a.run(`Auth.request(true)`), "g");
  assert.equal(a.said[0].silent, true);
  assert.ok(a.run("Auth.exp") > Date.now() + 3500e3);
});
test("deleting an account clears this person from the device and nobody else", async () => {
  const a = start({ phone: true }); a.signIn();
  for (const k of ["petrol-tut:u1", "petrol-rfolder:u1", "petrol-tut:u11", "petrol-db:local", "petrol-prefs"]) a.localStorage.setItem(k, "1");
  await a.run("Account.remove()");
  assert.deepEqual({ ...a.calls.at(-1) }, { url: "https://safri.vercel.app/api/delete-account", body: { account_token: "acc" } });
  assert.deepEqual([...a.localStorage.keys()].sort(), ["petrol-db:local", "petrol-prefs", "petrol-tut:u11"]);
  assert.equal(a.secrets.size, 0);
  assert.equal(a.run("Auth.mode"), null);
  assert.ok(a.said.includes("forgot"));
});
test("a refused deletion changes nothing on the device", async () => {
  const a = start({ server: () => Response.json({ error: "Try later" }, { status: 500 }) }); a.signIn();
  await assert.rejects(a.run("Account.remove()"), /Try later/);
  assert.equal(a.run("Auth.mode"), "account");
  assert.ok(a.localStorage.getItem("petrol-db:u1"));
});
test("the offline file holds the new script, and the page loads it before everything that uses it", () => {
  const order = [...readFileSync(new URL("../app.html", import.meta.url), "utf8").matchAll(/<script src="(js\/[^"]+)"/g)].map((m) => m[1]);
  assert.equal(order.indexOf("js/core/platform.js"), 1);
  assert.equal(new Set(order).size, order.length);
  assert.match(readFileSync(new URL("../sw.js", import.meta.url), "utf8"), /"\/js\/core\/platform\.js"/);
});
