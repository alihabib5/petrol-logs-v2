// Safri: email a user that a service is due by km. Runs on Vercel as /api/service-reminder and sends through Gmail (see _shared.mjs).
// The app calls this after a fuel log reaches a service km. The recipient is always the caller's own address, taken from their
// verified Google or Safri account token, never from the request, so this cannot be used to email anyone else.
// Plate, odometer and part names are used to write the email and are not stored. Only a hash per reminder is kept, so it is sent once.
import { createHash } from "node:crypto";
import { APP_ORIGIN, json, readBody, readSettings, fromOtherSite, identify, preflight, withCors, supabase, sendMail } from "./_shared.mjs";

const MAX_ITEMS = 20, MAX_KM = 1e8;

const text = (v, max) => String(v ?? "").replace(/\s+/g, " ").trim().slice(0, max);
const km = (v) => { const n = Math.round(Number(v)); return n > 0 && n < MAX_KM ? n : null; };
const fmt = (n) => n.toLocaleString("en-US") + " km";

/* What is really due, cleaned up; null when nothing is */
function parse(b) {
  const odometer = km(b?.odometer), plate = text(b?.vehicle?.plate, 30), name = text(b?.vehicle?.name, 80);
  const items = (Array.isArray(b?.items) ? b.items.slice(0, MAX_ITEMS) : [])
    .map((x) => ({ key: text(x?.key, 200), label: text(x?.label, 80), dueKm: km(x?.dueKm) }))
    .filter((x) => x.key && x.label && x.dueKm && odometer && x.dueKm <= odometer);
  return plate && items.length ? { odometer, items, vehicle: name && name !== plate ? `${name} (${plate})` : plate } : null;
}

function mailFor({ odometer, items, vehicle }) {
  const lines = items.map((x) => `- ${x.label}: due at ${fmt(x.dueKm)}` + (odometer > x.dueKm ? ` (${fmt(odometer - x.dueKm)} over)` : " (due now)"));
  return {
    subject: `Service due: ${vehicle}`,
    text: `Your ${vehicle} has reached ${fmt(odometer)}.\n\nDue now:\n${lines.join("\n")}\n\n` +
      `After the service, add it in Safri to start the next count:\n${APP_ORIGIN}/app?tab=svc\n\n` +
      `To stop these emails, open Safri, go to Account (Users on a computer) and switch off "Service emails".\n`,
  };
}

async function remind(settings, due, user) {
  /* keep only reminders that were never sent (this also applies the daily limit per user) */
  const hashes = due.items.map((x) => createHash("sha256").update(user.id + "|" + x.key).digest("hex"));
  const c = await supabase(settings, "/rest/v1/rpc/claim_service_reminders", { body: { p_user: user.id, p_hashes: hashes } });
  if (!c.ok) {
    const reason = await c.text();
    console.error("Supabase refused the claim:", c.status, reason);
    return json({ error: "Could not check the reminder" }, /daily limit/i.test(reason) ? 429 : 500);
  }
  const fresh = await c.json(), items = due.items.filter((_, i) => fresh.includes(hashes[i]));
  if (!items.length) return json({ ok: true, sent: 0 });
  if (await sendMail(settings, { to: user.email, ...mailFor({ ...due, items }) })) return json({ ok: true, sent: items.length });
  /* not sent: forget the claim so the app can try again */
  const undo = await supabase(settings, `/rest/v1/service_reminders?user_key=eq.${encodeURIComponent(user.id)}&item_hash=in.(${fresh.join(",")})`, { method: "DELETE" });
  if (!undo.ok) console.error("Could not undo the claim:", undo.status);
  return json({ error: "Could not send the email" }, 502);
}

export const OPTIONS = preflight;
export const POST = withCors(async (req) => {
  if (fromOtherSite(req)) return json({ error: "Not allowed" }, 403);
  const settings = readSettings();
  if (!settings) return json({ error: "Server is missing its settings" }, 500);
  const body = await readBody(req), due = parse(body);
  if (!due) return json({ error: "Nothing is due" }, 400);
  try {
    const user = await identify(settings, body);
    return user ? await remind(settings, due, user) : json({ error: "Sign in again" }, 401);
  } catch (e) {
    console.error("Service reminder failed:", e.message);
    return json({ error: "Could not send the email" }, 500);
  }
});
