// The 3.0 screens and rules: made-up records in a small sandbox. No browser, nothing leaves this computer.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";

const FILES = ["services/vehicle.service", "services/fuel-log.service", "services/service-log.service", "services/ride.service", "services/analytics.service", "services/report.service", "gateway",
  "ui/state", "ui/calendar", "ui/components", "ui/chart", "ui/service-form", "ui/views/home", "ui/views/log", "ui/views/service", "ui/views/reports", "ui/views/vehicles", "ui/views/rides", "ui/views/account", "ui/errors", "ui/render"];
const fill = (id, vehicleId, date, odometer, liters, more = {}) => ({ id, vehicleId, date, odometer, liters, price: 200, subsidy: 0, full: 1, src: "", bs: null, be: null, receipt: "", ...more });
const visit = (n, more = {}) => ({ id: "s" + n, vehicleId: "CAR-1", date: `2026-0${n}-10`, odometer: 1000 * n, work: "Visit " + n, charge: 100, items: [], total: 100, nextKm: null, receipt: "", ...more });
const part = (name, everyKm) => ({ name, qty: 1, price: 10, everyKm });

function app({ services = [], synced = false, rides = false, mode = "local" } = {}) {
  const none = () => null, sent = [];
  const ctx = vm.createContext({
    document: { querySelector: none, querySelectorAll: () => [], addEventListener() {} }, localStorage: { getItem: none, setItem() {} }, matchMedia: () => ({ matches: false }), URLSearchParams,
    DB: { v: [{ id: "CAR-1", plate: "CAR-1", name: "Alto", type: "petrol" }, { id: "BIKE-1", plate: "BIKE-1", name: "CD 70", type: "petrol" }], r: [], save() {},
      l: { "CAR-1": [fill("a", "CAR-1", "2026-12-01", 1000, 20), fill("b", "CAR-1", "2026-12-10", 1240, 20)], "BIKE-1": [fill("c", "BIKE-1", "2026-12-02", 500, 5), fill("d", "BIKE-1", "2026-12-12", 750, 5)] },
      s: { "CAR-1": services } },
    remote: async (op, p) => { sent.push([op, p]); }, normPlate: (p) => String(p).toUpperCase(),
    Auth: { mode, synced: () => synced, user: null, configured: () => true }, Account: { ok: () => true }, Gs: { id: null }, navigator: { onLine: true }, Outbox: { has: () => false, clear: () => true, list: () => [] }, Reminder: { on: () => false },
    Receipt: { link: none }, receiptLink: () => "", receiptField: () => "", CLIP: "", CURRENCIES: [], Prefs: { sym: () => "Rs", d: {} }, PETROL_CONFIG: { RIDES: rides },
  });
  for (const f of FILES) vm.runInContext(readFileSync(new URL(`../js/${f}.js`, import.meta.url), "utf8"), ctx, { filename: f });
  const run = (code) => vm.runInContext(code, ctx);
  run(`S.vehicles=DB.v;S.vid="CAR-1";S.month="2026-12";S.svc=ServiceLogService.list(S.vid);S.data=AnalyticsService.forVehicle(S.vid);S.report=ReportService.build(S.month,"*")`);
  return Object.assign(run, { sent });
}
const text = (h) => h.replace(/<svg[\s\S]*?<\/svg>/g, "").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
const rejects = async (run, code, re) => assert.rejects(async () => run(code), (e) => re.test(e.message));

test("reports: no average across different vehicles; one vehicle still has its own", () => {
  const run = app();
  assert.equal(run(`S.report.t.avg`), null);
  assert.doesNotMatch(text(run(`viewReports()`)), /Avg/);
  assert.match(text(run(`S.report=ReportService.build("2026-12","CAR-1");viewReports()`)), /12\.0 Avg km\/L/);
});

test("reports: the cost comes first and PDF is the one main download", () => {
  const html = app()(`viewReports()`), t = text(html);
  assert.ok(t.indexOf("Net cost") < t.indexOf("Fill-ups"));
  assert.deepEqual([...html.matchAll(/class="pri" data-act="(\w+)"/g)].map((m) => m[1]), ["pdf"]);
});

test("gauge: the scale fits the vehicle and is written on it", () => {
  const run = app();
  assert.equal(run(`gaugeMax({avg:12.2,best:13.1},UNITS.fuel)`), 20);
  assert.equal(run(`gaugeMax({avg:49.8,best:50.5},UNITS.fuel)`), 60);
  assert.equal(run(`gaugeMax({avg:null,best:null},UNITS.fuel)`), 30);
  assert.match(run(`gauge(12.2,20)`), /aria-label="12\.2 on a scale from 0 to 20"/);
  assert.match(run(`gauge(12.2,20)`), /<text[^>]*>0<\/text>[\s\S]*<text[^>]*>20<\/text>/);
});

test("vehicle: name and petrol/diesel can be changed, here and in the sheet; the plate and its records stay", async () => {
  const run = app();
  await run(`api("PUT","/vehicles/CAR-1",{name:" New <b>Alto</b> ",type:"diesel"})`);
  assert.equal(run(`JSON.stringify(DB.v[0])`), JSON.stringify({ id: "CAR-1", plate: "CAR-1", name: "New <b>Alto</b>", type: "diesel" }));
  assert.equal(JSON.stringify(run.sent), JSON.stringify([["updateVehicleInfo", { plate: "CAR-1", name: "New <b>Alto</b>", type: "diesel" }]]));
  assert.equal(run(`DB.l["CAR-1"].length`), 2);
  assert.doesNotMatch(run(`viewVehicles()`), /<b>Alto/);
});

test("vehicle: an empty name, or a change to or from electric, is refused", async () => {
  const run = app();
  await rejects(run, `VehicleService.update("CAR-1",{name:" ",type:"petrol"})`, /name/i);
  await rejects(run, `VehicleService.update("CAR-1",{name:"A",type:"electric"})`, /electric/i);
  await rejects(run, `VehicleService.update("NOPE",{name:"A",type:"petrol"})`, /not found/i);
  assert.equal(run.sent.length, 0);
});

test("vehicle: charging settings still go their own way", async () => {
  const run = app();
  await run(`api("PUT","/vehicles/CAR-1",{cap:"50",rate:"60"})`);
  assert.equal(run.sent[0][0], "updateVehicle");
});

test("vehicle: Remove is not on the list; its question says what would be lost", () => {
  const run = app({ services: [visit(1)] });
  const list = run(`viewVehicles()`);
  assert.doesNotMatch(list, /data-rmcar/);
  assert.match(list, /data-editcar="CAR-1"/);
  const ask = run(`carRemoveHTML(DB.v[0])`);
  assert.match(text(ask), /2 fill-ups and 1 service/);
  assert.match(text(ask), /cannot be undone/);
  assert.match(ask, /data-rmcar="CAR-1"/);
});

test("service: a deleted visit can be put back once, with the same id", async () => {
  const run = app({ services: [visit(1), visit(2)], synced: true });
  await run(`(async()=>{const r=DB.s["CAR-1"][0];await ServiceLogService.remove("s1");await ServiceLogService.restore(r);await ServiceLogService.restore(r)})()`);
  assert.equal(run(`ServiceLogService.list("CAR-1").map(x=>x.id).join()`), "s2,s1");
  assert.deepEqual(run.sent.map((x) => x[0]), ["deleteService", "addService"]);
});

test("service: long lists start short and open on request, and urgent parts are never hidden", () => {
  const items = ["A", "B", "C", "D", "E"].map((n) => part(n, 50000));
  const services = [1, 2, 3, 4, 5, 6, 7].map((n) => visit(n, n === 7 ? { items } : {}));
  const run = app({ services }), rows = (h) => (h.match(/data-sedit=/g) || []).length, parts = (h) => (h.match(/class="pd-r"/g) || []).length;
  const short = run(`viewService()`);
  assert.equal(rows(short), 5); assert.equal(parts(short), 3);
  assert.match(text(short), /Show all 7 visits/); assert.match(text(short), /Show all 5 parts/);
  assert.match(text(short), /All visits.*Rs 700/);
  const all = run(`S.more={visits:true,parts:true};viewService()`);
  assert.equal(rows(all), 7); assert.equal(parts(all), 5);
  const urgent = app({ services: [visit(1, { items: items.map((x) => ({ ...x, everyKm: 10 })) })] });
  assert.equal(parts(urgent(`viewService()`)), 5);
});

test("the bar's + adds what the page is about", () => {
  const act = (tab, vid = "CAR-1") => JSON.parse(app()(`JSON.stringify(barAdd("${tab}",${vid ? `"${vid}"` : null}))`));
  assert.deepEqual([act("home").act, act("log").label], ["addlog", "Fill-up"]);
  assert.deepEqual([act("svc").act, act("svc").label], ["addsvc", "Add"]);
  assert.equal(act("rides").ride, "add");
  assert.equal(act("rides", null).ride, "add");
  assert.equal(act("svc", null).act, "addcar");
});

test("rides: the Log page leads to them, and back, only when rides are on", () => {
  const on = app({ rides: true });
  assert.match(on(`viewLog()`), /class="seg phone log-sw"[\s\S]*data-t="rides"/);
  assert.match(on(`viewRides()`), /data-t="log"/);
  assert.doesNotMatch(app()(`viewLog()`), /log-sw/);
});

test("wording: no LOCAL, DRIVE or Users", () => {
  assert.doesNotMatch(app()(`viewAccount()`), /LOCAL|DRIVE|Users/);
  assert.match(text(app()(`viewAccount()`)), /This device only/);
  assert.equal(app()(`TABS.at(-1).join()`), "srv,Account");
});

test("errors: each message from the checks points at its field", () => {
  const run = app({ services: [] }), F = { vehicleId: "CAR-1", date: "2026-12-20", odometer: "", liters: "10", price: "200", subsidy: 0 };
  const fuel = (b) => run(`(()=>{try{FuelLogService.build(${JSON.stringify({ ...F, ...b })},"x");return"no error"}catch(e){return errField(e.message)}})()`);
  assert.equal(fuel({ odometer: "-1" }), "f_o");
  assert.equal(fuel({ odometer: "900" }), "f_o");
  assert.equal(fuel({ liters: "" }), "f_l");
  assert.equal(fuel({ subsidy: 99999 }), "f_s");
  assert.equal(fuel({ src: "public", bs: "120" }), "f_bs");
  assert.equal(fuel({ src: "public", bs: "50", be: "20" }), "f_be");
  assert.equal(fuel({ src: "home" }), "f_o");
  const svc = (b) => run(`(()=>{try{ServiceLogService.build(${JSON.stringify({ vehicleId: "CAR-1", date: "2026-12-20", odometer: "", charge: "", work: "Oil", items: [], ...b })},"x");return"no error"}catch(e){return errField(e.message,true)}})()`);
  assert.equal(svc({ odometer: "-1" }), "s_o");
  assert.equal(svc({ charge: "-1" }), "s_c");
  assert.equal(svc({ work: "" }), "s_w");
  assert.equal(svc({ remind: true }), "s_k");
  assert.equal(svc({ odometer: "500", nextKm: "400" }), "s_k");
  assert.equal(run(`errField("Google error 500")`), "");
});
