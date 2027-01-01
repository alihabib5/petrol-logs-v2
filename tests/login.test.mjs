// The sign-in screen as HTML: what the sign-in code, password managers and screen readers rely on must stay, however it looks.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";

const read = (f) => readFileSync(new URL("../" + f, import.meta.url), "utf8");
function screen(S = {}, { google = true, account = true, iphone = false } = {}) {
  const ctx = vm.createContext({ S: { ...S }, Platform: { native: iphone, google: !iphone }, esc: (s) => String(s).replace(/</g, "&lt;"), Auth: { configured: () => google }, Account: { ok: () => account } });
  vm.runInContext(read("js/ui/views/login.js"), ctx);
  return (av) => { if (av) ctx.S.av = av; return vm.runInContext("viewLogin()", ctx); };
}
const fields = (html) => [...html.matchAll(/<input id="(\w+)" name="(\w+)" type="(\w+)" autocomplete="([\w-]+)"/g)].map((m) => m.slice(1).join(" "));
const order = (html) => [...html.matchAll(/<input id="(\w+)"|<button[^>]*?(?:data-(?:act|av)="(\w+)"|(type="submit"))|<a href="([\w.]+)"/g)].map((m) => m[1] || m[2] || (m[3] ? "submit" : m[4]));

test("sign-in: every form keeps its fields, names and autocomplete", () => {
  const show = screen();
  assert.deepEqual(fields(show("in")), ["a_e email email email", "a_p password password current-password"]);
  assert.deepEqual(fields(show("up")), ["a_n name text name", "a_e email email email", "a_p password password new-password"]);
  assert.deepEqual(fields(show("forgot")), ["a_e email email email"]);
  assert.deepEqual(fields(show("reset")), ["a_p password password new-password", "a_c confirm password new-password"]);
  for (const f of ["in", "up", "forgot", "reset"]) assert.match(show(f), new RegExp(`data-form="${f}"[\\s\\S]*role="alert" id="a_err"`));
});

test("sign-in: the Tab key goes email, password, Sign in, then the other ways in", () => {
  assert.deepEqual(order(screen()("in")), ["in", "up", "a_e", "a_p", "showpw", "submit", "forgot", "signin", "local", "terms.html", "privacy.html"]);
});

test("sign-in on iPhone: nothing offers Google or a Google Sheet", () => {
  const html = screen({}, { iphone: true })("in");
  assert.doesNotMatch(html, /Google|signin"|Safri sheet/);
  assert.match(html, /data-act="local"[\s\S]*stay on your phone/);
});

test("sign-in: the password button is labelled and says whether it is on", () => {
  assert.match(screen()("in"), /data-act="showpw" data-for="a_p" aria-pressed="false" aria-label="Show password"/);
});

test("sign-in: the highlight starts at the tab that was open and moves to the new one", () => {
  const show = screen(), lens = (html) => /--x:(\d+%)" data-prop="--x" data-to="(\d+%)"/.exec(html).slice(1);
  assert.deepEqual(lens(show("in")), ["0%", "0%"]);
  assert.deepEqual(lens(show("up")), ["0%", "100%"]);
  assert.deepEqual(lens(show("in")), ["100%", "0%"]);
});

test("sign-in: a missing setup, a busy sign-in and an error are all shown", () => {
  assert.match(screen({}, { google: false })("in"), /data-act="signin" disabled[\s\S]*Setup needed/);
  assert.match(screen({ busy: true })("in"), /aria-busy="true"><span class="spin"[\s\S]*Signing in…/);
  assert.match(screen({ sync: "<b>No signal" })("in"), /role="alert">&lt;b>No signal/);
  assert.doesNotMatch(screen({}, { account: false })(), /<form/);
});
