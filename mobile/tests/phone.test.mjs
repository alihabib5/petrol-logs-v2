// The phone side without a phone: fake files, fake Keystore, fake Google.
import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createVault } from "../src/vault.js";
import { createSecrets, isSecret } from "../src/secrets.js";
import { createGoogle } from "../src/google.js";
import { createIphoneGoogle } from "../src/google-iphone.js";
import { buildWeb, makePage } from "../scripts/build-web.mjs";

class Store extends Map { get length() { return this.size; } key(i) { return [...this.keys()][i]; } getItem(k) { return this.get(k) ?? null; } setItem(k, v) { this.set(k, String(v)); } removeItem(k) { this.delete(k); } }
const phone = () => {
  const files = new Map(), errors = [], io = { fail: false };
  const open = (storage) => createVault({ storage, onError: (e) => errors.push(e.message), delay: 1, read: async (p) => files.get(p), write: async (p, d) => { if (io.fail) throw new Error("full"); files.set(p, d); } });
  return { files, errors, io, open };
};
const all = (files) => [...files.values()].join();

test("records come back after the phone cleared web storage", async () => {
  const p = phone(), s = new Store([["petrol-db:u", "fills"], ["safri-ride-app", "x"], ["other", "no"]]);
  await p.open(s).flush();
  const empty = new Store();
  assert.equal(await p.open(empty).restore(), true);
  assert.equal(empty.getItem("petrol-db:u"), "fills");
  assert.equal(empty.getItem("safri-ride-app"), "x");
  assert.equal(empty.getItem("other"), null);
});
test("a copy never replaces web storage that is still there", async () => {
  const p = phone(), s = new Store([["petrol-db:u", "old"]]);
  await p.open(s).flush();
  s.setItem("petrol-db:u", "newer");
  assert.equal(await p.open(s).restore(), false);
  assert.equal(s.getItem("petrol-db:u"), "newer");
});
test("one damaged file is survived, and a failed write is reported and not fatal", async () => {
  const p = phone(), s = new Store([["petrol-db:u", "1"]]), v = p.open(s);
  await v.flush();
  s.setItem("petrol-db:u", "2"); await v.flush();
  p.files.set("safri-a.json", "{half");
  const empty = new Store(); await p.open(empty).restore();
  assert.equal(empty.getItem("petrol-db:u"), "1");
  p.io.fail = true; await v.flush(); assert.deepEqual(p.errors, ["full"]);
  p.io.fail = false; s.setItem("petrol-db:u", "3"); await v.flush();
  assert.match(all(p.files), /"3"/);
});
test("something deleted leaves both files", async () => {
  const p = phone(), s = new Store([["petrol-db:u", "private"]]), v = p.open(s);
  await v.flush(); await v.flush();
  s.removeItem("petrol-db:u"); v.touch("petrol-db:u", true); await v.flush();
  assert.equal(p.files.size, 2);
  assert.doesNotMatch(all(p.files), /private/);
});
test("tokens never reach a record file", async () => {
  const p = phone(), s = new Store(["petrol-acct", "petrol-token", "petrol-gtoken:u", "petrol-signup"].map((k) => [k, "TOKEN"]));
  s.setItem("petrol-db:u", "x");
  await p.open(s).flush();
  assert.doesNotMatch(all(p.files), /TOKEN/);
  assert.ok(!isSecret("petrol-db:u") && !isSecret("petrol-user"));
});

test("tokens: saved after every change, read back at the next start", async () => {
  let box = "{}"; const make = () => createSecrets({ load: async () => box, save: async (j) => { box = j; }, onError: assert.fail });
  const a = make(); await a.open(); a.setItem("petrol-acct", "one"); a.setItem("petrol-token", "two"); a.removeItem("petrol-token"); await a.settled();
  const b = make(); await b.open();
  assert.equal(b.getItem("petrol-acct"), "one");
  assert.equal(b.getItem("petrol-token"), null);
});
test("tokens that cannot be read mean signing in again, not a crash", async () => {
  const said = [], s = createSecrets({ load: async () => { throw new Error("key gone"); }, save: async () => {}, onError: (e) => said.push(e.message) });
  await s.open();
  assert.equal(s.getItem("petrol-acct"), null);
  assert.deepEqual(said, ["key gone"]);
});

const google = (replies, tokens = ["t1", "t2"]) => {
  const log = [];
  return { log, g: createGoogle({
    plugin: { googleToken: async () => { const t = tokens.shift(); if (t instanceof Error) throw t; return { token: t }; }, googleForget: async ({ token }) => { log.push("forgot " + token); } },
    fetch: async (url, o) => { log.push(o?.method || "GET"); const r = replies.shift(); if (r instanceof Error) throw r; return r ? Response.json(r) : new Response("", { status: 400 }); },
  }) };
};
const SCOPE = "openid https://www.googleapis.com/auth/drive.file";
test("Google: gives the token and how long it lasts", async () => assert.deepEqual(await google([{ scope: SCOPE, expires_in: "1200" }]).g.token({}), { token: "t1", expiresIn: 1200 }));
test("Google: a remembered token that stopped working is forgotten and asked for again", async () => {
  const { g, log } = google([null, { scope: SCOPE, expires_in: 9 }]);
  assert.equal((await g.token({})).token, "t2");
  assert.ok(log.includes("forgot t1"));
});
test("Google: every refusal says what to do", async () => {
  const no = (code) => [Object.assign(new Error("x"), { code })];
  await assert.rejects(google([{ scope: "openid", expires_in: 9 }]).g.token({}), /Drive box/);
  await assert.rejects(google([], no("CANCELLED")).g.token({}), /cancelled/);
  await assert.rejects(google([], no("NOT_SET_UP")).g.token({}), /not ready/);
  await assert.rejects(google([], no("?")).g.token({}), /Try again/);
  await assert.rejects(google([new Error("net")]).g.token({}), /No internet/);
});
test("Google: signing out forgets the token on the phone and at Google", async () => {
  const { g, log } = google([{}]); await g.revoke("t9");
  assert.deepEqual(log, ["forgot t9", "POST"]);
});

const site = readFileSync(new URL("../../app.html", import.meta.url), "utf8");
test("the app carries everything it runs: no outside code, no web sign-in, no service worker", async () => {
  const out = mkdtempSync(join(tmpdir(), "safri-www-"));
  try {
    await buildWeb(out);
    const html = readFileSync(join(out, "index.html"), "utf8"), app = readFileSync(join(out, "js/app.js"), "utf8");
    assert.doesNotMatch(html, /accounts\.google\.com|serviceWorker|manifest|<script(?! src="js\/native\.js")/);
    assert.match(html, /script-src 'self' capacitor:;/);
    for (const [, f] of site.matchAll(/<script src="(js\/[^"]+)"/g)) assert.ok(app.includes(`/* ${f} */`), f);
    assert.doesNotMatch(readFileSync(join(out, "js/native.js"), "utf8") + app, /document\.cookie|indexedDB|requestPermissions/);
    new Function(app);                                              // one broken file would stop all of them
    for (const [, f] of html.matchAll(/(?:src|href)="([^"#]+)"/g)) assert.doesNotThrow(() => readFileSync(join(out, f)), f);
    const css = readdirSync(join(out, "css")).map((f) => readFileSync(join(out, "css", f), "utf8")).join("");
    assert.match(css, /var\(--safe-area-inset-top,env\(safe-area-inset-top,0px\)\)/);
    assert.doesNotMatch(css, /(?<!-top,|-bottom,|-left,|-right,)env\(safe-area/);
    assert.deepEqual(readdirSync(join(out, "vendor")).sort(), ["jspdf.umd.min.js", "xlsx.full.min.js"]);
  } finally { rmSync(out, { recursive: true, force: true }); }
});
test("the web build stops when app.html no longer looks as expected", () => {
  assert.throws(() => makePage(site.replace(/<script src="https:\/\/accounts[^\n]*\n/, "")), /Google script/);
  assert.throws(() => makePage(site.replace("</body>", '<script src="https://cdn.example/x.js"></script></body>')), /must not/);
});
test("Android: no backup, no clear-text traffic, one permission, current target", () => {
  const read = (f) => readFileSync(new URL("../android/" + f, import.meta.url), "utf8"), m = read("app/src/main/AndroidManifest.xml");
  assert.match(m, /allowBackup="false"/);
  assert.match(m, /usesCleartextTraffic="false"/);
  assert.deepEqual([...m.matchAll(/<uses-permission[^>]*name="([^"]+)"/g)].map((x) => x[1]), ["android.permission.INTERNET"]);
  assert.ok(+/targetSdkVersion = (\d+)/.exec(read("variables.gradle"))[1] >= 36);
});

const iphone = (answers, { back = (q) => `?code=c1&state=${q.get("state")}`, kept } = {}) => {
  const box = new Map(kept ? [["petrol-gtoken:iphone", JSON.stringify(kept)]] : []), log = [];
  const g = createIphoneGoogle({
    clientId: "1-a.apps.googleusercontent.com",
    open: async ({ url, scheme, verifier }) => { log.push("page"); assert.ok(verifier.length >= 43); return { url: scheme + ":/oauth" + back(new URL(url).searchParams) }; },
    fetch: async (url, o) => { const b = Object.fromEntries(o.body); log.push(b); const r = answers.shift(); if (r instanceof Error) throw r; return Response.json(r, { status: r.error ? 400 : 200 }); },
    secrets: { getItem: (k) => box.get(k) ?? null, setItem: (k, v) => box.set(k, v), removeItem: (k) => box.delete(k) },
  });
  return { g, log, box };
};
const ID = "x." + Buffer.from(JSON.stringify({ email: "a@b.co" })).toString("base64url") + ".x", ASK = { scopes: ["openid"] };
test("iPhone Google: signs in, then renews for the same person without a page", async () => {
  const { g, log } = iphone([{ access_token: "t1", refresh_token: "r1", id_token: ID }, { access_token: "t2" }]);
  assert.deepEqual(await g.googleToken(ASK), { token: "t1" });
  assert.equal(log[1].redirect_uri, "com.googleusercontent.apps.1-a:/oauth");
  assert.deepEqual(await g.googleToken({ ...ASK, silent: true, account: "a@b.co" }), { token: "t2" });
  assert.equal(log[2].refresh_token, "r1");
});
test("iPhone Google: one person's renewal key is never used for another", async () => {
  for (const account of ["other@b.co", undefined]) {
    const { g, log } = iphone([], { kept: { email: "a@b.co", refresh: "r1" } });
    await assert.rejects(g.googleToken({ ...ASK, silent: true, account }), { code: "NEEDS_TAP" });
    assert.deepEqual(log, []);
  }
});
test("iPhone Google: refusals, a forged answer and a lost connection", async () => {
  await assert.rejects(iphone([], { back: () => "?error=access_denied" }).g.googleToken(ASK), { code: "CANCELLED" });
  await assert.rejects(iphone([], { back: () => "?code=c1&state=wrong" }).g.googleToken(ASK), { code: "FAILED" });
  await assert.rejects(iphone([{ error: "invalid_client" }]).g.googleToken(ASK), { code: "NOT_SET_UP" });
  const kept = { email: "a@b.co", refresh: "r1" }, again = { ...ASK, silent: true, account: "a@b.co" };
  const off = iphone([new Error("net")], { kept }), old = iphone([{ error: "invalid_grant" }], { kept });
  await assert.rejects(off.g.googleToken(again), { code: "OFFLINE" });
  assert.equal(off.box.size, 1);
  await assert.rejects(old.g.googleToken(again), { code: "NEEDS_TAP" });
  assert.equal(old.box.size, 0);
});
test("iPhone Google: signing out withdraws the renewal key, even without a token", async () => {
  const { g: plugin, box } = iphone([], { kept: { email: "a@b.co", refresh: "r1" } }), sent = [];
  await createGoogle({ plugin, fetch: async (u, o) => { sent.push(o.body); return new Response(""); } }).revoke(null);
  assert.deepEqual(sent, ["token=r1"]);
  assert.equal(box.size, 0);
});
