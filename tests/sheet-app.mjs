// The app's own scripts with a made-up Google Sheet, for the tests. Nothing leaves this computer.
import { readFileSync } from "node:fs";
import vm from "node:vm";

const FILES = ["core/storage", "core/sheets-api", "services/vehicle.service", "services/fuel-log.service", "services/service-log.service", "services/outbox", "services/sync.service", "services/backup.service",
  "services/ride.service", "services/ride-demo", "ui/state", "ui/calendar", "ui/components", "ui/views/log", "ui/views/rides"];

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
export function app({ mode = "live", synced = false, saved = {}, feed = {} } = {}) {
  const store = new Map(Object.entries(saved)), sheet = fakeSheet(), none = () => null, navigator = { onLine: true };
  const fetch = async (...q) => { if (!navigator.onLine) throw new TypeError("Failed to fetch"); return sheet.fetch(...q); };   /* no signal: the sheet cannot be reached */
  if (mode === "demo") store.set("safri-rides-preview", "1");
  const ctx = vm.createContext({
    document: { querySelector: none, querySelectorAll: () => [], addEventListener() {} }, URLSearchParams, navigator, fetch, feed, console, setTimeout,
    localStorage: { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, String(v)), removeItem: (k) => store.delete(k) },
    PETROL_CONFIG: { RIDES: mode === "live" }, Prefs: { sym: () => "Rs", d: {} }, Receipt: { link: none }, receiptLink: none,
    Auth: { id: "u1", mode: "local", synced: () => synced, bearer: async () => "t", user: null }, Reminder: { logged() {} },
  });
  for (const f of FILES) vm.runInContext(readFileSync(new URL(`../js/${f}.js`, import.meta.url), "utf8"), ctx, { filename: f });
  vm.runInContext(`DB.load();if(${mode === "live"})for(const k of ["indrive","yango"])RideConnectors[k]={connect:async()=>{},disconnect:async()=>{},fetch:async q=>{const r=feed[k];if(r instanceof Error||r&&r.fail)throw Object.assign(new Error(r.message),r);feed.asked=q;return r||[]}}`, ctx);
  const run = async (code) => JSON.parse(await vm.runInContext(`(async()=>JSON.stringify((await(${code}))??null))()`, ctx));
  return { run, sheet, store, feed };
}
