// Fill-ups changed with a bad connection: what the person last did must win, in the app and in the Google Sheet.
import test from "node:test";
import assert from "node:assert/strict";
import { app } from "./sheet-app.mjs";

const OFF = `(navigator.onLine=false,1)`, ON = `(navigator.onLine=true,1)`, SYNC = `SyncService.pull()`;
const fill = (liters) => `{vehicleId:"ABC",date:"2026-12-20",odometer:1000,liters:${liters},price:250,full:true}`;
const add = (liters) => `FuelLogService.add(${fill(liters)})`, edit = (id, liters) => `FuelLogService.update("${id}",${fill(liters)})`;
const remove = (id) => `FuelLogService.remove("${id}")`, undo = (log) => `FuelLogService.restore(${JSON.stringify(log)})`;
/* Google does the work, but the answer to the first call of this kind never arrives */
const loseReply = (action) => `(()=>{const real=Gs.${action};Gs.${action}=async function(p){Gs.${action}=real;await real.call(Gs,p);throw new TypeError("Failed to fetch")}})()`;

async function start() {
  const a = app({ synced: true });
  await a.run(`VehicleService.add({plate:"ABC",name:"Car"})`);
  return a;
}
/* the litres in the app and in the sheet, after everything was sent */
async function assertLitres(a, expected) {
  await a.run(ON); await a.run(SYNC); await a.run(SYNC);
  assert.deepEqual(await a.run(`DB.l.ABC.map(x=>x.liters)`), expected, "app");
  assert.deepEqual(a.sheet.tabs.get("ABC").rows.slice(2).map((r) => r[3]), expected, "sheet");
  assert.equal(await a.run(`Outbox.list().length`), 0);
}

test("the reply to a new fill-up is lost: it is uploaded once", async () => {
  const a = await start();
  await a.run(loseReply("addLog")); await a.run(add(10));
  await assertLitres(a, [10]);
});

test("the reply to a new fill-up is lost, then it is edited: the edit is kept", async () => {
  const a = await start();
  await a.run(loseReply("addLog")); const r = await a.run(add(10));
  await a.run(edit(r.id, 30));
  await assertLitres(a, [30]);
});

test("the reply to a new fill-up is lost, then it is deleted: it stays deleted", async () => {
  const a = await start();
  await a.run(loseReply("addLog")); const r = await a.run(add(10));
  await a.run(remove(r.id));
  await assertLitres(a, []);
});

test("a fill-up edited or deleted while it is uploading keeps that change", async () => {
  for (const [change, expected] of [[(id) => edit(id, 30), [30]], [remove, []]]) {
    const a = await start();
    await a.run(OFF); const r = await a.run(add(10)); await a.run(ON);
    await a.run(`(()=>{const real=Gs.addLog;Gs.addLog=async function(p){Gs.addLog=real;await real.call(Gs,p);await ${change(r.id)}}})()`);
    await assertLitres(a, expected);
  }
});

test("a fill-up added and deleted with no signal never reaches the sheet; Undo brings it back and uploads it", async () => {
  const a = await start();
  await a.run(OFF); const r = await a.run(add(10)); await a.run(remove(r.id));
  await assertLitres(a, []);
  const b = await start();
  await b.run(OFF); const x = await b.run(add(10)); await b.run(remove(x.id)); await b.run(undo(x));
  await assertLitres(b, [10]);
});

test("an uploaded fill-up deleted with no signal goes later; after Undo it is still there once", async () => {
  const a = await start(), r = await a.run(add(10));
  await a.run(OFF); await a.run(remove(r.id));
  await assertLitres(a, []);
  const b = await start(), x = await b.run(add(10));
  await b.run(OFF); await b.run(remove(x.id)); await b.run(undo(x));
  await assertLitres(b, [10]);
});

test("the reply to a delete is lost, then it is undone: the fill-up is uploaded again", async () => {
  const a = await start(), r = await a.run(add(10));
  await a.run(loseReply("deleteLog")); await a.run(remove(r.id)); await a.run(undo(r));
  await assertLitres(a, [10]);
});

test("sending a new fill-up again does not undo an edit made on another device", async () => {
  const a = await start();
  await a.run(loseReply("addLog")); await a.run(add(10));
  a.sheet.tabs.get("ABC").rows[2][3] = 30;
  await assertLitres(a, [30]);
});

test("an offline edit, then delete, then Undo keeps the edit", async () => {
  const a = await start(), r = await a.run(add(10));
  await a.run(OFF); const edited = await a.run(edit(r.id, 30)); await a.run(remove(r.id)); await a.run(undo(edited));
  await assertLitres(a, [30]);
});

test("removing a vehicle drops its waiting changes and no others", async () => {
  const a = await start();
  await a.run(`VehicleService.add({plate:"XYZ",name:"Van"})`);
  await a.run(OFF); const r = await a.run(add(10)); await a.run(remove(r.id));
  const other = await a.run(`FuelLogService.add({...${fill(20)},vehicleId:"XYZ"})`);
  await a.run(ON); await a.run(`VehicleService.remove("ABC")`);
  assert.deepEqual(await a.run(`Outbox.list().map(o=>o.id)`), [other.id]);
});

/* ---- changes made while a sync is running ---- */
/* the first read of the whole sheet does this after it has read, before the answer arrives */
const whileReading = (code) => `(()=>{const real=Gs.all;Gs.all=async function(){Gs.all=real;const j=await real.call(Gs);await (${code});return j}})()`;

test("a fill-up added, edited or deleted while the sheet is being read is still right after that one sync", async () => {
  for (const [change, expected] of [[() => `FuelLogService.add({...${fill(20)},odometer:1200})`, [10, 20]], [(id) => edit(id, 30), [30]], [remove, []]]) {
    const a = await start(), r = await a.run(add(10));
    await a.run(whileReading(change(r.id))); await a.run(SYNC);
    assert.deepEqual(await a.run(`DB.l.ABC.map(x=>x.liters)`), expected, "app, after one sync");
    await assertLitres(a, expected);
  }
});

test("a fill-up still being saved when a sync starts is there once", async () => {
  const a = await start();
  await a.run(`(()=>{const real=Gs.addLog;Gs.addLog=async function(p){Gs.addLog=real;await real.call(Gs,p);await new Promise(r=>setTimeout(r,40))}})()`);
  await a.run(`Promise.all([${add(10)},${SYNC}])`);
  assert.deepEqual(await a.run(`DB.l.ABC.map(x=>x.liters)`), [10]);
});

test("a change made during an upload goes out in the same sync", async () => {
  const a = await start();
  await a.run(OFF); const r = await a.run(add(10)); await a.run(ON);
  await a.run(`(()=>{const real=Gs.addLog;Gs.addLog=async function(p){Gs.addLog=real;await real.call(Gs,p);await ${edit(r.id, 30)}}})()`);
  await a.run(SYNC);
  assert.equal(a.sheet.tabs.get("ABC").rows[2][3], 30);
  assert.equal(await a.run(`Outbox.list().length`), 0);
});

test("two syncs at once are one sync", async () => {
  const a = await start();
  await a.run(`(()=>{const real=Gs.all;Gs.reads=0;Gs.all=function(){Gs.reads++;return real.call(Gs)}})()`);
  await a.run(`Promise.all([${SYNC},${SYNC}])`);
  assert.equal(await a.run(`Gs.reads`), 1);
});

test("a sync that ends after someone else signed in changes nothing of theirs", async () => {
  const a = await start(); await a.run(add(10));
  await a.run(whileReading(`(Auth.id="u2",DB.load())`)); await a.run(SYNC);
  assert.deepEqual(await a.run(`[DB.v.length,DB.l]`), [0, {}]);
});

test("an entry Google refuses waits with the reason, and the others still go", async () => {
  const a = await start();
  await a.run(OFF); const r = await a.run(add(10)); await a.run(`FuelLogService.add({...${fill(20)},odometer:1200})`); await a.run(ON);
  await a.run(`(()=>{const real=Gs.addLog;Gs.addLog=async p=>{if(p.log.id==="${r.id}")throw new Error("Refused");return real.call(Gs,p)}})()`);
  await a.run(SYNC);
  assert.deepEqual(await a.run(`Outbox.list().map(o=>[o.id,o.err])`), [[r.id, "Refused"]]);
  assert.deepEqual((await a.run(`DB.l.ABC.map(x=>x.liters)`)).sort(), [10, 20]);
});

test("a refused entry does not hold up the next ones", async () => {
  const a = await start();
  await a.run(`(Outbox.push("addLog","ABC","stuck",{id:"stuck"}),Outbox.list()[0].err="Refused",1)`);
  await a.run(add(10));
  assert.deepEqual(await a.run(`Outbox.list().map(o=>o.id)`), ["stuck"]);
  assert.equal(a.sheet.tabs.get("ABC").rows[2][3], 10);
});

/* ---- service visits wait the same way ---- */
const visit = (charge) => `{vehicleId:"ABC",date:"2026-12-21",odometer:"1500",work:"Oil change",charge:"${charge}",items:[{name:"Engine oil",qty:"1",price:"5000",everyKm:"3000"}]}`;
const svc = {
  add: (c) => `ServiceLogService.add(${visit(c)})`, edit: (id, c) => `ServiceLogService.update("${id}",${visit(c)})`,
  remove: (id) => `ServiceLogService.remove("${id}")`, undo: (r) => `ServiceLogService.restore(${JSON.stringify(r)})`,
};
async function assertCharges(a, expected) {
  await a.run(ON); await a.run(SYNC);
  assert.deepEqual(await a.run(`(DB.s.ABC||[]).map(x=>x.charge)`), expected, "app");
  assert.deepEqual((a.sheet.tabs.get("Service log")?.rows.slice(2) || []).map((r) => r[5]), expected, "sheet");
  assert.equal(await a.run(`Outbox.list().length`), 0);
}

test("a service saved with no signal is kept, marked, and uploaded once with its products", async () => {
  const a = await start();
  await a.run(OFF); const r = await a.run(svc.add(1200));
  assert.deepEqual(await a.run(`[DB.s.ABC.length,Outbox.has("${r.id}")]`), [1, true]);
  await assertCharges(a, [1200]);
  await a.run(`DB.clear()`); await a.run(SYNC);
  assert.deepEqual(await a.run(`DB.s.ABC[0]`), r);
});

test("services edited, deleted or brought back with no signal end up right", async () => {
  const cases = [[(r) => [svc.edit(r.id, 900)], [900]], [(r) => [svc.remove(r.id)], []], [(r) => [svc.remove(r.id), svc.undo(r)], [1200]]];
  for (const uploaded of [true, false]) for (const [steps, expected] of cases) {
    const a = await start();
    if (!uploaded) await a.run(OFF);
    const r = await a.run(svc.add(1200)); await a.run(OFF);
    for (const s of steps(r)) await a.run(s);
    await assertCharges(a, expected);
  }
});

test("the reply to a new service is lost, then it is edited: one visit, with the edit", async () => {
  const a = await start();
  await a.run(loseReply("addService")); const r = await a.run(svc.add(1200)); await a.run(svc.edit(r.id, 900));
  await assertCharges(a, [900]);
});

test("a service Google refuses is not half saved, and the person is told", async () => {
  const a = await start();
  await a.run(`(Gs.addService=async()=>{throw new Error("Refused")},1)`);
  await assert.rejects(a.run(svc.add(1200)), /Refused/);
  assert.deepEqual(await a.run(`[(DB.s.ABC||[]).length,Outbox.list().length]`), [0, 0]);
});

test("removing a vehicle also drops its waiting services", async () => {
  const a = await start();
  await a.run(OFF); await a.run(svc.add(1200)); await a.run(ON); await a.run(`VehicleService.remove("ABC")`);
  assert.equal(await a.run(`Outbox.list().length`), 0);
});
