// When Supabase cannot be reached at all, every function answers with a plain error and never with the reason.
import { test, beforeEach, afterEach } from "node:test";
import assert from "node:assert/strict";
import { call, setEnv } from "./helpers.mjs";
import { POST as authEmail } from "../api/auth-email.mjs";
import { POST as deleteAccount } from "../api/delete-account.mjs";
import { POST as serviceReminder } from "../api/service-reminder.mjs";

const realFetch = globalThis.fetch, realError = console.error;
let logged;
beforeEach(() => {
  setEnv(1);
  logged = [];
  console.error = (...a) => logged.push(a.join(" "));
  globalThis.fetch = async () => { throw new Error("private network detail"); };
});
afterEach(() => { globalThis.fetch = realFetch; console.error = realError; });

const due = { account_token: "good", vehicle: { plate: "ABC-123" }, odometer: 15000, items: [{ key: "a", label: "Engine oil", dueKm: 15000 }] };
for (const [name, POST, body] of [
  ["account email", authEmail, { action: "signup", email: "a@example.com", name: "A" }],
  ["account deletion", deleteAccount, { account_token: "good" }],
  ["service reminder", serviceReminder, due],
]) test(`${name}: a network failure gives 500 without details, and is logged`, async () => {
  const r = await call(POST, body);
  assert.equal(r.status, 500);
  assert.ok(!JSON.stringify(r.body).includes("private network detail"));
  assert.ok(logged.some((x) => x.includes("private network detail")));
});
