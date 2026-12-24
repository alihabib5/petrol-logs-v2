// Safri: email a user that a service is due by km. Runs on Vercel as /api/service-reminder and sends through Gmail (see _shared.mjs).
// The app calls this after a fuel log reaches a service km. The recipient is always the caller's own address, taken from their
// verified Google or Safri account token, never from the request, so this cannot be used to email anyone else.
// Plate, odometer and part names are used to write the email and are not stored. Only a hash per reminder is kept, so it is sent once.
import { createHash } from "node:crypto";
import { APP_ORIGIN, json, readBody, readSettings, fromOtherSite, supabase, sendMail } from "./_shared.mjs";

const GOOGLE_CLIENT_ID = "488491697813-03g8gh1it1bdp66rq0ek5934u8go112h.apps.googleusercontent.com";
const MAX_ITEMS = 20, MAX_KM = 1e8, MAX_TOKEN = 8192;

const text = (v, max) => String(v ?? "").replace(/\s+/g, " ").trim().slice(0, max);
const km = (v) => { const n = Math.round(Number(v)); return n > 0 && n < MAX_KM ? n : null; };
const fmt = (n) => n.toLocaleString("en-US") + " km";
const isToken = (v) => typeof v === "string" && v.length > 0 && v.length <= MAX_TOKEN;

/* What is really due, cleaned up; null when nothing is */
function parse(b) {
  const odometer = km(b?.odometer), plate = text(b?.vehicle?.plate, 30), name = text(b?.vehicle?.name, 80);
  const items = (Array.isArray(b?.items) ? b.items.slice(0, MAX_ITEMS) : [])
    .map((x) => ({ key: text(x?.key, 200), label: text(x?.label, 80), dueKm: km(x?.dueKm) }))
    .filter((x) => x.key && x.label && x.dueKm && odometer && x.dueKm <= odometer);
  return plate && items.length ? { odometer, items, vehicle: name && name !== plate ? `${name} (${plate})` : plate } : null;
}

/* Who is calling: { id, email } with a verified email, or null */
async function identify(settings, b) {
  if (isToken(b.google_token)) {
    const r = await fetch("https://oauth2.googleapis.com/tokeninfo?access_token=" + encodeURIComponent(b.google_token));
    const t = r.ok ? await r.json() : {};
    const ours = t.aud === GOOGLE_CLIENT_ID || t.azp === GOOGLE_CLIENT_ID;
    return ours && t.sub && t.email && String(t.email_verified) === "true" ? { id: "google:" + t.sub, email: t.email } : null;
  }
  if (!isToken(b.account_token)) return null;
  const r = await supabase(settings, "/auth/v1/user", { method: "GET", token: b.account_token });
  const u = r.ok ? await r.json() : {};
  return u.id && u.email && u.email_confirmed_at ? { id: "account:" + u.id, email: u.email } : null;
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

export async function POST(req) {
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
}
