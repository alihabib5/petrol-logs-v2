// The January 2027 design check: saving once, clear messages, an honest empty report, rupees everywhere. No browser, nothing leaves this computer.
import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import vm from "node:vm";

const read = (f) => readFileSync(new URL("../" + f, import.meta.url), "utf8");
const scripts = ["js", "js/core", "js/services", "js/ui", "js/ui/views", "js/reports"].flatMap((d) => readdirSync(new URL("../" + d, import.meta.url)).filter((f) => f.endsWith(".js")).map((f) => d + "/" + f));
const code = (f) => read(f).replace(/\/\*[\s\S]*?\*\//g, "");
const text = (h) => h.replace(/<svg[\s\S]*?<\/svg>/g, "").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
const load = (ctx, files) => files.forEach((f) => vm.runInContext(read(`js/${f}.js`), ctx, { filename: f }));

/* ---- saving ---- */
function button(label = "Save") {
  const attrs = {};
  return { disabled: false, isConnected: true, textContent: label, attrs, setAttribute: (k, v) => { attrs[k] = v; }, removeAttribute: (k) => { delete attrs[k]; } };
}
function forms() {
  const said = [], errors = [];
  const ctx = vm.createContext({
    document: { addEventListener() {} }, $: () => ({ querySelector: () => ({}) }), sheetOpen: () => true, sheetDirty: false, closeSheet() {}, refresh: async () => {},
    showErr: (_, m) => errors.push(m), toast: (...a) => said.push(a), oops: (...a) => said.push(a),
  });
  load(ctx, ["ui/connect", "ui/forms"]);
  return { saving: vm.runInContext("saving", ctx), said, errors };
}

test("saving: a second tap while the first is still saving does nothing", async () => {
  const { saving } = forms(), b = button();
  let runs = 0, done;
  const job = () => { runs++; return new Promise((r) => { done = r; }); };
  const first = saving(b, job);
  saving(b, job);
  assert.equal(runs, 1);
  assert.deepEqual([b.disabled, b.textContent, b.attrs["aria-busy"]], [true, "Saving…", "true"]);
  done(); await first;
  assert.deepEqual([b.disabled, b.textContent, b.attrs["aria-busy"]], [false, "Save", undefined]);
});

test("saving: a failure is shown in the form and the button works again", async () => {
  const { saving, errors } = forms(), b = button();
  await saving(b, async () => { throw new Error("No signal"); });
  assert.deepEqual(errors, ["No signal"]);
  assert.equal(b.disabled, false);
});

test("saving: a failure after the form was left is still said, and not in another form", async () => {
  const { saving, errors, said } = forms(), b = button();
  await saving(b, async () => { b.isConnected = false; throw new Error("No signal"); });
  assert.deepEqual(errors, []);
  assert.match(said[0][0], /No signal/);
});

test("saving: every Save in a form goes through it", () => {
  const js = code("js/ui/events.js");
  for (const a of ["savelog", "savecar", "saveev"]) assert.match(js, new RegExp(`a==="${a}"\\)(return )?saving\\(t,`), a);
});

test("scripts share one page, so no name is defined twice", () => {
  const names = scripts.flatMap((f) => [...code(f).matchAll(/^(?:async )?(?:function|const|let) (\w+)/gm)].map((m) => m[1]));
  assert.deepEqual(names.filter((n, i) => names.indexOf(n) !== i), []);
});

/* ---- messages and questions ---- */
test("messages: no browser pop-ups anywhere", () => {
  assert.deepEqual(scripts.filter((f) => /\b(alert|confirm)\(/.test(code(f))), []);
});

function sheets() {
  const classes = new Set(), el = () => ({ classList: { add: (c) => classes.add(c), remove: (c) => classes.delete(c), contains: (c) => classes.has(c) }, style: {}, setAttribute() {}, addEventListener() {}, querySelector: () => null, innerHTML: "" });
  const nodes = {}, ctx = vm.createContext({ document: { addEventListener() {}, activeElement: null }, S: {}, $: (s) => nodes[s] ??= el(), setTimeout: () => 0, esc: (s) => String(s).replace(/</g, "&lt;") });
  load(ctx, ["ui/sheet"]);
  return Object.assign((c) => vm.runInContext(c, ctx), { nodes });
}
test("questions: Yes answers true; closing, or another sheet taking its place, answers false", async () => {
  const run = sheets(), q = `ask({title:"Delete <b>?",text:"",yes:"Delete"})`;
  const yes = run(q); assert.match(run.nodes["#sheetBody"].innerHTML, /Delete &lt;b>\?/); run("answerSheet()"); assert.equal(await yes, true);
  const no = run(q); run("closeSheet()"); assert.equal(await no, false);
  const replaced = run(q); run(`sheet("<h1>Other</h1>")`); assert.equal(await replaced, false);
});

/* ---- reports ---- */
const FILES = ["services/vehicle.service", "services/fuel-log.service", "services/service-log.service", "services/ride.service", "services/analytics.service", "services/report.service", "ui/state", "ui/calendar", "ui/components", "ui/views/reports", "ui/views/account"];
const fill = (id, date, odometer) => ({ id, vehicleId: "CAR-1", date, odometer, liters: 20, price: 200, subsidy: 0, full: 1, src: "", bs: null, be: null, receipt: "" });
function report({ month, rv = "*", vehicles = ["CAR-1", "BIKE-1"], logs = [fill("a", "2026-11-01", 1000), fill("b", "2026-12-10", 1240)] }) {
  const none = () => null;
  const ctx = vm.createContext({
    document: { querySelector: none, querySelectorAll: () => [], addEventListener() {} }, localStorage: { getItem: none },
    DB: { v: vehicles.map((id) => ({ id, plate: id, name: id, type: "petrol" })), l: { "CAR-1": logs }, s: {}, r: [] }, PETROL_CONFIG: { RIDES: false }, Prefs: { d: {} },
    Auth: { mode: "local", synced: () => false, user: null }, Account: { ok: () => false }, Platform: {}, Gs: {}, Outbox: { has: () => false, list: () => [] },
  });
  load(ctx, FILES);
  const run = (c) => vm.runInContext(c, ctx);
  run(`S.vehicles=DB.v;S.vid=DB.v[0]?.id||null;S.month=${JSON.stringify(month)};S.rv=${JSON.stringify(rv)};S.report=ReportService.build(S.month,S.rv)`);
  return run;
}
test("reports: a month with nothing says so and offers the latest month that has records", () => {
  const html = report({ month: "2027-01" })(`viewReports()`), t = text(html);
  assert.match(t, /No fill-ups in January 2027/);
  assert.match(html, /data-month="2026-12"[^>]*>Show December 2026</);
  assert.doesNotMatch(t, /Rs 0|Download PDF/);
});
test("reports: nothing logged at all offers the first fill-up; no vehicle offers a vehicle", () => {
  assert.match(report({ month: "2027-01", logs: [] })(`viewReports()`), /data-act="addlog"/);
  const html = report({ month: "2027-01", vehicles: [] })(`viewReports()`);
  assert.match(html, /data-act="addcar"/);
  assert.doesNotMatch(text(html), /Rs 0/);
});
test("reports: a month with records is as before, and its vehicle menu has a label", () => {
  const html = report({ month: "2026-12" })(`viewReports()`);
  assert.match(text(html), /Rs 4,000 Net cost/);
  assert.match(html, /<label[^>]*for="rv"/);
  assert.match(html, /data-act="pdf"/);
});

/* ---- rupees ---- */
test("currency: amounts are in rupees everywhere, so there is no currency to choose", () => {
  assert.deepEqual(scripts.filter((f) => /CURRENCIES|Prefs\.sym|Prefs\.d\.cur/.test(code(f))), []);
  assert.doesNotMatch(text(report({ month: "2026-12" })(`viewAccount()`)), /Currency/);
});

/* ---- layout and public pages ---- */
test("service history: its columns only show where there is room for the work done", () => {
  const css = code("css/dashboard.css"), cols = /\.pt-tr\{display:grid;grid-template-columns:([^;]+);gap:(\d+)px;[^}]*padding:\d+px (\d+)px/.exec(css);
  const fixed = [...cols[1].matchAll(/(\d+)px/g)].reduce((s, m) => s + +m[1], 0), other = fixed + 6 * cols[2] + 2 * cols[3];
  const stacked = Math.max(...[...css.matchAll(/@container \(max-width:(\d+)px\)\{\s*\.svc-t/g)].map((m) => +m[1]));
  assert.ok(stacked - other >= 200, `work column would be ${stacked - other}px wide`);
});
test("dark mode: the arrow in a menu has its own, lighter colour", () => {
  assert.equal([...code("css/tokens.css").matchAll(/--chev:url\([^)]*stroke='%23([0-9a-f]{6})'/g)].map((m) => m[1]).join(), "5a615c,a2aaa5,a2aaa5");
  assert.match(code("css/base.css"), /select\{[^}]*var\(--chev\)/);
});
test("public pages: a page for wrong addresses, and a full address for the share image", () => {
  assert.ok(existsSync(new URL("../404.html", import.meta.url)));
  for (const [, url] of read("404.html").matchAll(/(?:href|src)="([^"]+)"/g)) assert.match(url, /^\//, "a wrong address can be any depth: " + url);
  assert.match(read("index.html"), /og:image" content="https:\/\/safri\.vercel\.app\/img\//);
});
