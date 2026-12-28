// Rides from inDrive and Yango: made-up rides and a made-up Google Sheet. Nothing leaves this computer.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";

const FILES = ["core/storage", "core/sheets-api", "services/vehicle.service", "services/fuel-log.service", "services/service-log.service", "services/outbox", "services/sync.service", "services/backup.service",
  "services/ride.service", "services/ride-demo", "ui/state", "ui/calendar", "ui/components", "ui/views/log", "ui/views/rides"];
const ride = (id, endedAt, price, km, more = {}) => ({ id, endedAt, price, km, from: "Gulberg", to: "Johar Town", status: "completed", ...more });

/* a Google Sheet that keeps its tabs in memory and answers the few calls Safri makes */
function fakeSheet() {
  const tabs = new Map([["README", { id: 0, rows: [] }]]), byId = (id) => [...tabs.values()].find((t) => t.id === id);
  const answer = (url, method, body) => {
    const u = decodeURIComponent(url), name = /'([^']+)'!/.exec(u)?.[1];
    if (u.includes("/drive/v3/files")) return { files: [{ id: "sheet1" }] };
    if (u.includes(":append")) { tabs.get(name).rows.push(...body.values.map((r) => r.map((c) => typeof c === "string" ? c.replace(/^'/, "") : c))); return {}; }
    if (u.includes("values:batchGet")) return { valueRanges: [...tabs.values()].map((t) => ({ values: t.rows })) };
    if (u.includes(":batchUpdate")) {
      for (const q of body.requests) {
        if (q.addSheet) tabs.set(q.addSheet.properties.title, { id: q.addSheet.properties.sheetId, rows: [] });
        if (q.deleteDimension) { const r = q.deleteDimension.range; byId(r.sheetId).rows.splice(r.startIndex, r.endIndex - r.startIndex); }
      }
      return {};
    }
    if (u.includes("/values/") && method === "PUT") { const at = /!A(\d+)/.exec(u)[1] - 1; tabs.get(name).rows.splice(at, body.values.length, ...body.values.map((r) => r.map((c) => typeof c === "string" ? c.replace(/^'/, "") : c))); return {}; }
    if (u.includes("/values/")) return { values: tabs.get(name).rows.map((r) => u.includes("!B:B") ? [r[1]] : [r[0]]) };
    return { properties: { title: "Safri" }, sheets: [...tabs].map(([title, t]) => ({ properties: { title, sheetId: t.id } })) };
  };
  return { tabs, fetch: async (url, o = {}) => ({ ok: true, status: 200, json: async () => answer(url, o.method, o.body && JSON.parse(o.body)) }) };
}
function app({ mode = "live", synced = false, saved = {}, feed = {} } = {}) {
  const store = new Map(Object.entries(saved)), sheet = fakeSheet(), none = () => null;
  if (mode === "demo") store.set("safri-rides-preview", "1");
  const ctx = vm.createContext({
    document: { querySelector: none, querySelectorAll: () => [], addEventListener() {} }, URLSearchParams, navigator: { onLine: true }, fetch: sheet.fetch, feed, console,
    localStorage: { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, String(v)), removeItem: (k) => store.delete(k) },
    PETROL_CONFIG: { RIDES: mode === "live" }, Prefs: { sym: () => "Rs", d: {} }, Receipt: { link: none }, receiptLink: none,
    Auth: { id: "u1", mode: "local", synced: () => synced, bearer: async () => "t", user: null }, Reminder: { logged() {} },
  });
  for (const f of FILES) vm.runInContext(readFileSync(new URL(`../js/${f}.js`, import.meta.url), "utf8"), ctx, { filename: f });
  vm.runInContext(`DB.load();if(${mode === "live"})for(const k of ["indrive","yango"])RideConnectors[k]={connect:async()=>{},disconnect:async()=>{},fetch:async q=>{const r=feed[k];if(r instanceof Error||r&&r.fail)throw Object.assign(new Error(r.message),r);feed.asked=q;return r||[]}}`, ctx);
  const run = async (code) => JSON.parse(await vm.runInContext(`(async()=>JSON.stringify((await(${code}))??null))()`, ctx));
  return { run, sheet, store, feed };
}
const TWO = [ride("7", "2026-12-20T09:00:00", 450, 8.4), ride("8", "2026-12-26T18:40:00", 620, 11)];
const text = (h) => h.replace(/<svg[\s\S]*?<\/svg>/g, "").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();

test("rides are hidden unless switched on", async () => {
  const off = app({ mode: "off" });
  assert.equal(await off.run(`ridesOn()`), false);
  assert.equal(await off.run(`TABS.some(t=>t[0]==="rides")`), false);
  assert.equal(await off.run(`ridesCard()`), "");
  assert.equal(await app().run(`TABS.some(t=>t[0]==="rides")`), true);
});

test("connecting fetches the history; fetching again adds only new rides", async () => {
  const a = app({ feed: { indrive: TWO } });
  assert.equal((await a.run(`RideService.connect("indrive")`)).added, 2);
  assert.equal((await a.run(`RideService.fetch()`)).added, 0);
  a.feed.indrive = [...TWO, ride("9", "2026-12-28T10:00:00", 300, 4)];
  assert.equal((await a.run(`RideService.fetch()`)).added, 1);
  assert.deepEqual(await a.run(`RideService.list().map(r=>[r.id,r.date,r.time,r.price,r.km])`), [["indrive:9", "2026-12-28", "10:00", 300, 4], ["indrive:8", "2026-12-26", "18:40", 620, 11], ["indrive:7", "2026-12-20", "09:00", 450, 8.4]]);
});

test("the same ride number in both apps is two rides", async () => {
  const a = app({ feed: { indrive: TWO, yango: TWO } });
  await a.run(`RideService.connect("indrive")`); await a.run(`RideService.connect("yango")`);
  assert.equal(await a.run(`RideService.list().length`), 4);
});

test("cancelled and broken rides are left out; a ride without km is kept", async () => {
  const a = app({ feed: { yango: [ride("1", "2026-12-01T08:00:00", 200, null), ride("2", "2026-12-02T08:00:00", 0, 3, { status: "cancelled" }), ride("3", "not a date", 200, 3), ride("4", "2026-12-03T08:00:00", "abc", 3), ride("", "2026-12-03T08:00:00", 100, 3), ride("5", "2026-12-03T08:00:00", -5, 3), null] } });
  assert.deepEqual(await a.run(`RideService.connect("yango")`), { added: 1, errors: [] });
  assert.equal(await a.run(`RideService.list()[0].km`), null);
});

test("one app failing does not stop the other, and is reported", async () => {
  const a = app({ feed: { indrive: TWO, yango: [] } });
  await a.run(`RideService.connect("indrive")`); await a.run(`RideService.connect("yango")`);
  a.feed.indrive = { fail: true, message: "Service is down" }; a.feed.yango = [ride("1", "2026-12-28T08:00:00", 200, 3)];
  assert.deepEqual(await a.run(`RideService.fetch()`), { added: 1, errors: ["inDrive: Service is down"] });
});

test("access that ran out asks for a new login and is not tried again until then", async () => {
  const a = app({ feed: { indrive: TWO } });
  await a.run(`RideService.connect("indrive")`);
  a.feed.indrive = { fail: true, message: "expired", code: "login" };
  await a.run(`RideService.fetch()`);
  assert.match(text(await a.run(`viewRides()`)), /Log in again/);
  a.feed.indrive = [...TWO, ride("9", "2026-12-28T10:00:00", 300, 4)];
  assert.equal((await a.run(`RideService.fetch()`)).added, 0);
  assert.equal((await a.run(`RideService.connect("indrive")`)).added, 1);
});

test("disconnecting keeps the rides, or deletes only that app's when asked", async () => {
  const a = app({ synced: true, feed: { indrive: TWO, yango: TWO } });
  for (const k of ["indrive", "yango"]) await a.run(`RideService.connect("${k}")`);
  await a.run(`RideService.disconnect("indrive",false)`);
  assert.equal(await a.run(`RideService.list().length`), 4);
  assert.deepEqual(await a.run(`Object.keys(RideService.links())`), ["yango"]);
  await a.run(`RideService.disconnect("yango",true)`);
  assert.deepEqual(await a.run(`RideService.list().map(r=>r.app)`), ["indrive", "indrive"]);
  assert.equal(a.sheet.tabs.get("Rides").rows.length, 4);           // two header rows and the two inDrive rides
});

test("rides go to a Rides tab in the Google Sheet and come back the same on another device", async () => {
  const a = app({ synced: true, feed: { indrive: [ride("7", "2026-12-20T09:00:00", 450, 8.4, { from: "=1+1" }), ride("8", "2026-12-26T18:40:00", 620, null)] } });
  await a.run(`RideService.connect("indrive")`);
  const before = await a.run(`RideService.list()`);
  await a.run(`DB.clear()`); await a.run(`RideService.fetch()`);
  assert.equal(a.sheet.tabs.get("Rides").rows.length, 4, "a ride already in the sheet is not written twice");
  await a.run(`DB.clear()`); await a.run(`SyncService.pull()`);
  assert.deepEqual(await a.run(`RideService.list()`), before);
  assert.equal(await a.run(`rideRow(RideService.list()[1])[6]`), "'=1+1", "text can never run as a formula");
  assert.deepEqual(await a.run(`DB.v`), []);
});

test("if the sheet cannot be written, nothing is saved and the next fetch tries again", async () => {
  const a = app({ synced: true, feed: { indrive: TWO } });
  await a.run(`(Gs.real=Gs.addRides,Gs.addRides=async()=>{throw new Error("No connection")},1)`);
  assert.deepEqual(await a.run(`RideService.connect("indrive")`), { added: 0, errors: ["inDrive: No connection"] });
  await a.run(`(Gs.addRides=Gs.real,1)`);
  assert.equal((await a.run(`RideService.fetch()`)).added, 2);
});

test("a backup holds the rides and restores each once", async () => {
  const a = app({ feed: { indrive: TWO } });
  await a.run(`RideService.connect("indrive")`);
  const file = JSON.stringify(await a.run(`BackupService.make()`)), b = app();
  const restore = `BackupService.apply(BackupService.plan(BackupService.parse(${JSON.stringify(file)}))).then(()=>RideService.list().length)`;
  assert.equal(await b.run(restore), 2); assert.equal(await b.run(restore), 2);
  const old = JSON.stringify({ app: "safri", version: 1, vehicles: [], logs: {}, services: {} });
  assert.equal(await b.run(`BackupService.plan(BackupService.parse(${JSON.stringify(old)})).rides.length`), 0);
});

test("a vehicle cannot take the Rides tab's name", async () => {
  await assert.rejects(app().run(`VehicleService.add({plate:"rides",name:"x"})`), /app's own sheet tab/);
});

test("month totals and cost per km count only rides that have km", async () => {
  const a = app({ feed: { indrive: [...TWO, ride("9", "2026-11-28T10:00:00", 300, null)] } });
  await a.run(`RideService.connect("indrive")`);
  assert.deepEqual(await a.run(`RideService.stats("2026-12")`), { n: 2, spent: 1070, km: 19.4, perKm: 1070 / 19.4, noKm: 0 });
  assert.deepEqual(await a.run(`RideService.stats("2026-11")`), { n: 1, spent: 300, km: 0, perKm: null, noKm: 1 });
});

test("page: names from a ride app are shown as text, never as code", async () => {
  const a = app({ feed: { indrive: [ride("7", "2026-12-20T09:00:00", 450, 8.4, { from: "<img src=x onerror=alert(1)>" })] } });
  await a.run(`RideService.connect("indrive")`);
  const h = await a.run(`viewRides()`);
  assert.doesNotMatch(h, /<img/); assert.match(h, /&lt;img/);
});

test("empty Rides page offers Quick-Add; the form lists inDrive, Yango and Other", async () => {
  const a = app(), h = await a.run(`viewRides()`);
  assert.match(h, /data-ride="add"/);                                  // an Add-ride button, not a connect-first dropdown
  assert.doesNotMatch(h, /<option value="indrive"/);
  const f = await a.run(`rideFormHTML()`);
  for (const [k, n] of [["indrive", "inDrive"], ["yango", "Yango"], ["other", "Other"]])
    assert.match(f, new RegExp(`data-ridepick="${k}"[^>]*>${n}<`));
  assert.match(f, /id="rd_pr"/); assert.match(f, /id="rd_km"/);        // fare, and optional distance
});

test("consent flow still says what Safri reads (kept for when an API arrives)", async () => {
  const c = text(await app().run(`rideConsentHTML("yango")`));
  for (const w of ["price", "distance", "date", "pick-up", "never sees your Yango password", "Agree"]) assert.ok(c.toLowerCase().includes(w.toLowerCase()), w + " in " + c);
});

test("Quick-Add: a hand-typed ride is saved, totalled, and written to the Google Sheet", async () => {
  const a = app({ synced: true });
  const r = await a.run(`RideService.addManual({app:"indrive",date:"2026-12-20",price:"450",km:"7.5",from:"Home",to:"Office",time:"09:30"})`);
  assert.equal(r.app, "indrive"); assert.equal(r.price, 450); assert.equal(r.km, 7.5);
  assert.ok(r.id.startsWith("indrive:m"), "manual id " + r.id);
  assert.equal(await a.run(`RideService.list("indrive").length`), 1);
  assert.equal(await a.run(`RideService.stats("2026-12").spent`), 450);
  assert.equal(a.sheet.tabs.get("Rides").rows.length, 3);              // two header rows + the ride
});

test('Quick-Add: "Other" is a valid app and a ride without km is accepted', async () => {
  const a = app({ synced: true });
  const r = await a.run(`RideService.addManual({app:"other",date:"2026-12-21",price:"300",km:"",time:"10:00"})`);
  assert.equal(r.app, "other"); assert.equal(r.km, null);
  assert.equal(await a.run(`rideApp("other")`), "Other");
  assert.equal(await a.run(`RideService.stats("2026-12").perKm`), null);   // no km anywhere ⇒ no cost per km
});

test("Quick-Add: an empty or negative fare is refused", async () => {
  const a = app();
  await assert.rejects(a.run(`RideService.addManual({app:"indrive",date:"2026-12-21",price:"",km:"5",time:"10:00"})`));
  await assert.rejects(a.run(`RideService.addManual({app:"indrive",date:"2026-12-21",price:"-5",km:"",time:"10:00"})`));
});

test("Quick-Add in preview: a made-up ride never reaches the Google Sheet", async () => {
  const a = app({ mode: "demo", synced: true });
  await a.run(`RideService.addManual({app:"yango",date:"2026-12-21",price:"200",km:"3",time:"11:00"})`);
  assert.equal(a.sheet.tabs.has("Rides"), false);
  assert.equal(await a.run(`RideService.list("yango").length`), 1);
});

const MINE = `RideService.addManual({app:"indrive",date:"2026-12-20",price:"450",km:"7.5",from:"Home",to:"Office",time:"09:30"})`;
const OTHER = `RideService.addManual({app:"yango",date:"2026-12-21",price:"300",km:"",time:"10:00"})`;

test("editing a ride changes it on the device and in its own row of the Google Sheet", async () => {
  const a = app({ synced: true }), { id } = await a.run(MINE); await a.run(OTHER);
  const r = await a.run(`RideService.update("${id}",{app:"indrive",date:"2026-12-19",price:"500",km:"",from:"Home",to:"Mall"})`);
  assert.deepEqual(r, { id, app: "indrive", date: "2026-12-19", time: "09:30", km: null, price: 500, from: "Home", to: "Mall" });
  assert.equal(await a.run(`RideService.stats("2026-12").spent`), 800);
  const before = await a.run(`RideService.list()`);
  assert.equal(a.sheet.tabs.get("Rides").rows.length, 4);
  await a.run(`DB.clear()`); await a.run(`SyncService.pull()`);
  assert.deepEqual(await a.run(`RideService.list()`), before);
});

test("editing can move a ride to another app, and it comes back that way from the sheet", async () => {
  const a = app({ synced: true }), { id } = await a.run(MINE);
  await a.run(`RideService.update("${id}",{app:"yango",date:"2026-12-20",price:"450",km:"7.5"})`);
  await a.run(`DB.clear()`); await a.run(`SyncService.pull()`);
  assert.deepEqual(await a.run(`RideService.list().map(r=>[r.app,r.price])`), [["yango", 450]]);
});

test("a ride that never reached the sheet is written there with its edit at the next sync", async () => {
  const a = app({ synced: true });
  await a.run(`(Gs.real=Gs.addRides,Gs.addRides=async()=>{throw new TypeError("Failed to fetch")},1)`);
  const { id } = await a.run(MINE);
  await a.run(`(Gs.addRides=Gs.real,1)`);
  await a.run(`RideService.update("${id}",{app:"indrive",date:"2026-12-20",price:"470"})`); await a.run(`SyncService.pull()`);
  assert.equal(a.sheet.tabs.get("Rides").rows.length, 3);
});

test("a wrong edit is refused and the ride stays as it was", async () => {
  const a = app({ synced: true }), r = await a.run(MINE);
  await assert.rejects(a.run(`RideService.update("${r.id}",{app:"indrive",date:"2026-12-20",price:""})`), /valid price/);
  await assert.rejects(a.run(`RideService.update("indrive:gone",{app:"indrive",date:"2026-12-20",price:"5"})`), /no longer/);
  assert.deepEqual(await a.run(`RideService.list()`), [r]);
});

test("deleting removes only that ride, here and in the sheet; Undo puts it back", async () => {
  const a = app({ synced: true }), r = await a.run(MINE); await a.run(OTHER);
  await a.run(`RideService.remove("${r.id}")`);
  assert.deepEqual(await a.run(`RideService.list().map(r=>r.app)`), ["yango"]);
  assert.equal(a.sheet.tabs.get("Rides").rows.length, 3);
  await a.run(`RideService.restore(${JSON.stringify(r)})`);
  await a.run(`DB.clear()`); await a.run(`SyncService.pull()`);
  assert.deepEqual(await a.run(`RideService.get("${r.id}")`), r);
});

test("if Google refuses an edit or delete, nothing changes", async () => {
  const a = app({ synced: true }), r = await a.run(MINE);
  await a.run(`(Gs.updateRide=Gs.deleteRide=async()=>{throw new Error("No connection")},1)`);
  await assert.rejects(a.run(`RideService.remove("${r.id}")`), /No connection/);
  await assert.rejects(a.run(`RideService.update("${r.id}",{app:"indrive",date:"2026-12-20",price:"9"})`), /No connection/);
  assert.deepEqual(await a.run(`RideService.list()`), [r]);
});

const OFF = `(navigator.onLine=false,1)`, ON = `(navigator.onLine=true,1)`;
const sheetIds = (a) => (a.sheet.tabs.get("Rides")?.rows || []).slice(2).map((r) => r[0]);

test("a ride added offline survives the next sync and is uploaded once", async () => {
  const a = app({ synced: true });
  await a.run(OFF); const r = await a.run(MINE);
  assert.equal(await a.run(`Outbox.has("${r.id}")`), true);
  assert.match(text(await a.run(`viewRides()`)), /Not synced/);
  await a.run(ON); await a.run(`SyncService.pull()`); await a.run(`SyncService.pull()`);
  assert.deepEqual(await a.run(`RideService.list()`), [r]);
  assert.deepEqual(sheetIds(a), [r.id]);
  assert.equal(await a.run(`Outbox.list().length`), 0);
});

test("a ride added while Google needs a reconnect, or whose reply was lost, is not lost or doubled", async () => {
  const a = app({ synced: true });
  await a.run(`(Gs.real=Gs.addRides,Gs.addRides=async()=>{throw new Error("Google needs you to reconnect.")},1)`);
  const one = await a.run(MINE);
  await a.run(`(Gs.addRides=async p=>{await Gs.real(p);throw new TypeError("Failed to fetch")},1)`);
  const two = await a.run(OTHER);
  await a.run(`(Gs.addRides=Gs.real,1)`); await a.run(`SyncService.pull()`);
  assert.deepEqual(sheetIds(a).sort(), [one.id, two.id].sort());
  assert.equal(await a.run(`RideService.list().length`), 2);
});

test("a waiting ride can be edited, moved to another app, deleted and brought back before it uploads", async () => {
  const a = app({ synced: true });
  await a.run(OFF); const one = await a.run(MINE), two = await a.run(OTHER);
  await a.run(`RideService.update("${one.id}",{app:"indrive",date:"2026-12-20",price:"99"})`);
  const moved = await a.run(`RideService.update("${one.id}",{app:"other",date:"2026-12-20",price:"100"})`);
  await a.run(`RideService.remove("${two.id}")`);
  await a.run(ON); await a.run(`SyncService.pull()`);
  assert.deepEqual(await a.run(`RideService.list()`), [moved]); assert.deepEqual(sheetIds(a), [moved.id]);
  await a.run(OFF); await a.run(`RideService.remove("${moved.id}")`); await a.run(`RideService.restore(${JSON.stringify(moved)})`);
  await a.run(ON); await a.run(`SyncService.pull()`);
  assert.deepEqual(await a.run(`RideService.list()`), [moved]); assert.deepEqual(sheetIds(a), [moved.id]);
});

test("an uploaded ride edited or deleted offline is changed in the sheet later", async () => {
  const a = app({ synced: true }), one = await a.run(MINE), two = await a.run(OTHER);
  await a.run(OFF);
  await a.run(`RideService.update("${one.id}",{app:"indrive",date:"2026-12-20",price:"99"})`); await a.run(`RideService.remove("${two.id}")`);
  await a.run(ON); await a.run(`SyncService.pull()`);
  assert.deepEqual(await a.run(`RideService.list().map(r=>[r.id,r.price])`), [[one.id, 99]]); assert.deepEqual(sheetIds(a), [one.id]);
});

test("a sync that Google partly refuses keeps the ride on the device, with the reason", async () => {
  const a = app({ synced: true });
  await a.run(OFF); const r = await a.run(MINE); await a.run(ON);
  await a.run(`(Gs.updateRide=async()=>{throw new Error("Sheet is full")},1)`);
  await a.run(`SyncService.pull()`);
  assert.deepEqual(await a.run(`RideService.list()`), [r]);
  assert.match(await a.run(`pendingBanner()`), /Sheet is full/);
});

test("an error that is not the connection is shown, and the ride is not half saved", async () => {
  const a = app({ synced: true });
  await a.run(`(Gs.addRides=async()=>{throw new Error("Sheet is full")},1)`);
  await assert.rejects(a.run(MINE), /Sheet is full/);
  assert.deepEqual(await a.run(`RideService.list()`), []); assert.equal(await a.run(`Outbox.list().length`), 0);
});

test("waiting rides belong to one user; preview rides and rides without a sheet never wait", async () => {
  const a = app({ synced: true });
  await a.run(OFF); const r = await a.run(MINE);
  await a.run(`(DB.clear(),Auth.id="u2",DB.load(),1)`); await a.run(ON); await a.run(`SyncService.pull()`);
  assert.deepEqual(sheetIds(a), []); assert.deepEqual(await a.run(`RideService.list()`), []);
  await a.run(`(Auth.id="u1",DB.load(),1)`); await a.run(`SyncService.pull()`);
  assert.deepEqual(await a.run(`RideService.list()`), [r]);
  for (const o of [{ mode: "demo", synced: true }, { synced: false }]) {
    const b = app(o); await b.run(OFF); await b.run(MINE);
    assert.equal(await b.run(`Outbox.list().length`), 0);
  }
});

test("erasing an app's rides also drops those still waiting", async () => {
  const a = app({ synced: true, feed: { indrive: TWO } });
  await a.run(`RideService.connect("indrive")`); await a.run(OFF); await a.run(MINE); await a.run(ON);
  await a.run(`RideService.disconnect("indrive",true)`); await a.run(`SyncService.pull()`);
  assert.deepEqual(await a.run(`RideService.list()`), []); assert.deepEqual(sheetIds(a), []);
});

test("in the preview, edits and deletes never touch the Google Sheet", async () => {
  const a = app({ mode: "demo", synced: true }), { id } = await a.run(MINE);
  await a.run(`RideService.update("${id}",{app:"indrive",date:"2026-12-20",price:"99"})`);
  assert.equal(await a.run(`RideService.get("${id}").price`), 99);
  await a.run(`RideService.remove("${id}")`);
  assert.equal(await a.run(`RideService.list().length`), 0);
  assert.equal(a.sheet.tabs.has("Rides"), false);
});

test("each ride offers Edit and Delete; the edit form is filled in, with names escaped", async () => {
  const a = app(), { id } = await a.run(`RideService.addManual({app:"other",date:"2026-12-20",price:"450",km:"0",from:'"><img src=x>',time:"09:30"})`);
  for (const h of [await a.run(`viewRides()`), await a.run(`rideDetailHTML(RideService.list()[0])`)]) {
    assert.ok(h.includes(`data-ride="edit:${id}"`)); assert.ok(h.includes(`data-ride="del:${id}"`)); assert.doesNotMatch(h, /<img/);
  }
  const f = await a.run(`rideFormHTML(RideService.list()[0])`);
  assert.match(f, /Edit ride/); assert.match(f, /data-ridepick="other" aria-pressed="true"/); assert.match(f, /id="rd_dt" value="2026-12-20"/);
  assert.match(f, /id="rd_pr"[^>]*value="450"/); assert.match(f, /id="rd_km"[^>]*value="0"/);
  assert.ok(f.includes(`data-ride="save:${id}"`)); assert.doesNotMatch(f, /<img/);
});

test("made-up rides never reach the Google Sheet, the saved records or a backup", async () => {
  const a = app({ mode: "demo", synced: true });
  const { added } = await a.run(`RideService.connect("indrive")`);
  assert.ok(added > 8);
  assert.equal(a.sheet.tabs.has("Rides"), false);
  assert.deepEqual(await a.run(`DB.r`), []);
  assert.deepEqual(await a.run(`BackupService.make().rides`), []);
  assert.match(text(await a.run(`viewRides()`)), /Made-up rides/);
  assert.equal((await a.run(`RideService.fetch()`)).added, 1);
  assert.equal((await a.run(`RideService.fetch()`)).added, 0);
});
