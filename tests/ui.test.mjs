// The screens as HTML: the app's own scripts run in a small sandbox with made-up records. No browser, nothing leaves this computer.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";

const FILES = ["services/vehicle.service", "services/fuel-log.service", "services/service-log.service", "services/ride.service", "services/analytics.service", "services/report.service",
  "ui/state", "ui/calendar", "ui/components", "ui/chart", "ui/service-form", "ui/views/home", "ui/views/log", "ui/views/rides"];

const fill = (id, date, odometer, liters, price, full = 1, more = {}) => ({ id, vehicleId: "ABC-1", date, odometer, liters, price, subsidy: 0, full, src: "", bs: null, be: null, receipt: "", ...more });
const FUEL = [fill("a", "2026-10-31", 1000, 30, 200), fill("b", "2026-11-14", 1300, 25, 200), fill("c", "2026-11-29", 1500, 10, 200, 0), fill("d", "2026-12-13", 1800, 30, 210, 1, { subsidy: 300 })];

function app({ logs = FUEL, services = [], type = "petrol", vehicle = {}, waiting = [] } = {}) {
  const none = () => null;
  const ctx = vm.createContext({
    document: { querySelector: none, querySelectorAll: () => [], addEventListener() {} }, localStorage: { getItem: none, setItem() {} },
    DB: { v: [{ id: "ABC-1", plate: "ABC-1", name: "Test <b>car</b>", type, ...vehicle }], l: { "ABC-1": logs }, s: { "ABC-1": services }, save() {} },
    Auth: { mode: "local", synced: () => false, user: null }, Outbox: { has: (id) => waiting.includes(id), list: () => [] },
    Receipt: { link: (id) => "https://drive.example/" + id }, receiptLink: (id) => id ? `<a href="r/${id}">clip</a>` : "", CLIP: "", Prefs: { sym: () => "Rs" }, PETROL_CONFIG: { RIDES: false },
  });
  for (const f of FILES) vm.runInContext(readFileSync(new URL(`../js/${f}.js`, import.meta.url), "utf8"), ctx, { filename: f });
  vm.runInContext(`S.vehicles=DB.v;S.vid="ABC-1";S.svc=ServiceLogService.list(S.vid);S.data=AnalyticsService.forVehicle(S.vid)`, ctx);
  return (code) => vm.runInContext(code, ctx);
}
const text = (html) => html.replace(/<svg[\s\S]*?<\/svg>/g, "").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();

test("log: groups fill-ups by month, newest first, with what each month cost", () => {
  const run = app();
  const months = JSON.parse(run(`JSON.stringify(logMonths(logAll()).map(m=>[m.ym,m.rows.map(r=>r.id),m.total]))`));
  assert.deepEqual(months, [["2026-12", ["d"], "Rs 6,000"], ["2026-11", ["c", "b"], "Rs 7,000"], ["2026-10", ["a"], "Rs 6,000"]]);
});

test("log: a row shows the day, odometer, litres, total and km/L; a partial fill says so", () => {
  const run = app();
  assert.match(text(run(`logRowHTML(logAll()[2])`)), /Sat 14 Nov .*Rs 5,000 .*1,300 km .*25 L.*12\.0 km\/L/);
  const partial = text(run(`logRowHTML(logAll()[1])`));
  assert.match(partial, /Partial/);
  assert.match(partial, /~8\.0 km\/L/);
  assert.match(text(run(`logRowHTML(logAll()[3])`)), /First fill-up/);
});

test("log: an entry that has not reached the sheet is marked", () => {
  assert.match(text(app({ waiting: ["d"] })(`logRowHTML(logAll()[0])`)), /Not synced/);
});

test("log: filters still narrow the list and the month totals follow", () => {
  const run = app();
  assert.equal(run(`S.lf={...LF0,type:"partial"};logMonths(logFiltered()).map(m=>m.total).join()`), "Rs 2,000");
  assert.match(text(run(`viewLog()`)), /Showing 1 of 4/);
});

test("log: selecting swaps the filter button for the selection bar and turns rows into choices", () => {
  const run = app();
  const html = run(`S.picking=true;S.sel=new Set(["b"]);viewLog()`);
  assert.match(text(html), /1 selected/);
  assert.match(html, /data-pick="b"\s+aria-pressed="true"/);
  assert.match(html, /data-pick="a"\s+aria-pressed="false"/);
  assert.doesNotMatch(html, /data-act="lfopen"/);
});

test("log: the details list every part of a fill-up, with Edit and Delete", () => {
  const html = app()(`logDetailHTML(logAll()[0])`), t = text(html);
  for (const part of ["Total Rs 6,000", "Litres 30 L", "Price per litre Rs 210", "Subsidy Rs 300", "Odometer 1,800 km", "Efficiency 12.5 km/L", "Tank Full tank"]) assert.ok(t.includes(part), part + " in: " + t);
  assert.match(html, /data-edit="d"/);
  assert.match(html, /data-del="d"/);
});

const HOME = (id, date, odometer, bs, be) => fill(id, date, odometer, 0, 0, 0, { src: "home", bs, be });
test("log: home charges show the battery, and a month with an unknown cost says at least", () => {
  const logs = [HOME("h1", "2026-12-01", 5000, 20, 90), HOME("h2", "2026-12-05", 5200, 30, 80), fill("p1", "2026-12-08", 5400, 20, 90, 0, { src: "public" })];
  const noRate = app({ logs, type: "electric", vehicle: { cap: 50 } });
  assert.match(text(noRate(`logRowHTML(logAll()[2])`)), /Home 20% → 90%.*≈ 35 kWh/);
  assert.equal(noRate(`logMonths(logAll())[0].total`), "≥ Rs 1,800");
  assert.match(text(noRate(`logDetailHTML(logAll()[1])`)), /Total Not set.*Battery 30% → 80%/);
  assert.equal(app({ logs: logs.slice(0, 2), type: "electric" })(`logMonths(logAll())[0].total`), "–");
});

test("home: shows the average, the chart and the four figures", () => {
  const html = app()(`viewHome()`), t = text(html);
  assert.match(t, /average km per litre/);
  assert.match(html, /role="slider"/);
  for (const part of ["Last fill-up 12.5 km/L", "Best 12.5 km/L", "Total spent (after subsidy) Rs 19,000"]) assert.ok(t.includes(part), part + " in: " + t);
});

test("home: explains what is missing when there are too few full tanks for a chart", () => {
  assert.match(text(app({ logs: FUEL.slice(0, 1) })(`viewHome()`)), /Log two full-tank fills/);
  const one = app({ logs: FUEL.slice(0, 2) })(`viewHome()`);
  assert.doesNotMatch(one, /role="slider"/);
  assert.match(text(one), /One more fill-up/);
});

test("chart: every point and the average line stay inside the drawing, also when the average is outside the last values", () => {
  const run = app();
  const { pts, avgY, h } = JSON.parse(run(`JSON.stringify({...chartPts([12,12.4,11.8],9),h:CH.h})`));
  for (const y of [avgY, ...pts.map((p) => p.y)]) assert.ok(y >= 0 && y <= h, String(y));
  assert.ok(pts[1].y < pts[2].y, "a better figure is drawn higher");
  assert.ok(Number.isFinite(run(`chartPts([12,12],12).pts[0].y`)));
});

const visit = (more) => ({ id: "s1", vehicleId: "ABC-1", date: "2026-11-14", odometer: 1300, work: "Oil change", charge: 0, items: [], total: 0, nextKm: null, receipt: "", ...more });
test("home: the next service is the one with the fewest km left", () => {
  const services = [visit({ nextKm: 4300, items: [{ name: "Engine oil", qty: 1, price: 1, everyKm: 3000 }, { name: "Oil <i>filter</i>", qty: 1, price: 1, everyKm: 1000 }] })];
  const html = app({ services })(`viewHome()`);
  assert.match(html, /Oil &lt;i&gt;filter&lt;\/i&gt; due in <span class="num nw">500 km/);
  assert.match(text(app({ services: [visit({ nextKm: 1700 })] })(`viewHome()`)), /Next service overdue by 100 km/);
  assert.match(text(app({ services: [visit({ nextKm: 1800 })] })(`viewHome()`)), /Next service due now/);
  assert.doesNotMatch(app()(`viewHome()`), /class="card due/);
});

test("header: the plate opens the vehicle list, and names are escaped", () => {
  const html = app()(`viewLog()`);
  assert.match(html, /data-act="vehsheet"/);
  assert.match(html, /data-t="srv"/);
  assert.doesNotMatch(html, /<b>car<\/b>/);
});

test("back: Vehicles and Account return to the page they were opened from", () => {
  const run = app();
  const trail = (from, to, t) => run(`JSON.stringify(nextTrail(${JSON.stringify(t)},"${from}","${to}"))`);
  assert.equal(trail("log", "srv", []), `["log"]`);
  assert.equal(trail("srv", "cars", ["log"]), `["log","srv"]`);
  assert.equal(trail("cars", "srv", ["log", "srv"]), `["log"]`);
  assert.equal(trail("srv", "srv", ["log"]), `["log"]`);
  assert.equal(trail("srv", "rep", ["log"]), `[]`);
});

/* Cost per km: the fuel that was burned over the km driven, so one tank never counts without its km */
const near = (actual, expected) => assert.ok(Math.abs(actual - expected) < 0.005, actual + " is not " + expected);
test("cost per km: the first tank is not counted; fuel between full tanks is, with its subsidy", () => {
  near(app()(`S.data.costKm`), 13000 / 800);
  near(app({ logs: FUEL.slice(0, 2) })(`S.data.costKm`), 5000 / 300);
  assert.match(text(app()(`viewHome()`)), /Cost per km Rs 16\.[23]/);
});

test("cost per km: a partial fill after the last full tank waits, and one without an odometer counts", () => {
  near(app({ logs: [...FUEL, fill("e", "2026-12-20", 1900, 20, 210, 0)] })(`S.data.costKm`), 13000 / 800);
  near(app({ logs: [FUEL[0], fill("x", "2026-11-05", null, 10, 200, 0), FUEL[1]] })(`S.data.costKm`), 7000 / 300);
  assert.equal(app({ logs: FUEL.slice(0, 1) })(`S.data.costKm`), null);
});

test("cost per km: an electric vehicle counts only the battery it used", () => {
  const logs = [HOME("h1", "2026-12-01", 5000, 20, 90), HOME("h2", "2026-12-05", 5200, 30, 80), HOME("h3", "2026-12-08", 5400, 20, 90)];
  near(app({ logs, type: "electric", vehicle: { cap: 50, rate: 30 } })(`S.data.costKm`), 5);
  assert.equal(app({ logs, type: "electric", vehicle: { cap: 50 } })(`S.data.costKm`), null);
});

test("cost per km: the monthly report uses the same method, and marks an estimate", () => {
  const month = (run, m) => JSON.parse(run(`JSON.stringify(ReportService.build("${m}","ABC-1").items[0].s)`));
  const dec = month(app(), "2026-12");
  near(dec.costKm, 8000 / 500); assert.equal(dec.costKms, 500); assert.equal(dec.costApprox, false);
  assert.equal(month(app(), "2026-10").costKm, null);
  const partial = month(app({ logs: FUEL.map(x => ({ ...x, full: 0 })) }), "2026-12");
  near(partial.costKm, 2000 / 300); assert.equal(partial.costApprox, true);
});
