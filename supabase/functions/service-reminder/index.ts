// Safri: email a user that a service is due by km.
// The app calls this after a fuel log reaches a service km. The recipient is always the caller's own address, taken from their
// verified Google or Safri account token, never from the request, so this cannot be used to email anyone else.
// Plate, odometer and part names are used to write the email and are not stored. Only a hash per reminder is kept, so it is sent once.
// Secrets: BREVO_API_KEY, REMINDER_FROM (a sender address verified in Brevo). Optional: ALLOWED_ORIGINS, GOOGLE_CLIENT_ID.
// Deploy with JWT verification off (this function checks the tokens itself): see supabase/config.toml.
import { createClient } from "npm:@supabase/supabase-js@2";

const GOOGLE_CLIENT_ID = Deno.env.get("GOOGLE_CLIENT_ID") ??
  "488491697813-03g8gh1it1bdp66rq0ek5934u8go112h.apps.googleusercontent.com";
const ALLOWED_ORIGINS = (Deno.env.get("ALLOWED_ORIGINS") ??
  "https://safri.vercel.app,https://petrol-logs.vercel.app,http://localhost:8000").split(",").map((s) => s.trim());

function cors(origin: string | null): Record<string, string> {
  return {
    "Access-Control-Allow-Origin": origin && ALLOWED_ORIGINS.includes(origin) ? origin : ALLOWED_ORIGINS[0],
    "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Vary": "Origin",
  };
}
const text = (v: unknown, max: number) => String(v ?? "").replace(/\s+/g, " ").trim().slice(0, max);
const km = (v: unknown) => {
  const n = Math.round(Number(v));
  return n > 0 && n < 1e8 ? n : null;
};
const fmt = (n: number) => n.toLocaleString("en-US") + " km";
async function sha256(s: string) {
  const b = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s));
  return [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, "0")).join("");
}

Deno.serve(async (req) => {
  const origin = req.headers.get("Origin");
  const json = (body: unknown, status = 200) =>
    new Response(JSON.stringify(body), { status, headers: { ...cors(origin), "Content-Type": "application/json" } });

  if (req.method === "OPTIONS") return new Response("ok", { headers: cors(origin) });
  if (req.method !== "POST") return json({ error: "Use POST" }, 405);
  if (origin && !ALLOWED_ORIGINS.includes(origin)) return json({ error: "Origin not allowed" }, 403);

  const key = Deno.env.get("SUPABASE_SECRET_KEY") ?? Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  const url = Deno.env.get("SUPABASE_URL");
  const mailKey = Deno.env.get("BREVO_API_KEY"), from = Deno.env.get("REMINDER_FROM");
  if (!key || !url || !mailKey || !from) return json({ error: "Server is missing its settings" }, 500);

  // deno-lint-ignore no-explicit-any
  let b: any = null;
  try {
    b = await req.json();
  } catch { /* handled below */ }
  const odometer = km(b?.odometer), plate = text(b?.vehicle?.plate, 30), name = text(b?.vehicle?.name, 80);
  // deno-lint-ignore no-explicit-any
  const items = (Array.isArray(b?.items) ? b.items.slice(0, 20) : []).map((x: any) => ({
    key: text(x?.key, 200), label: text(x?.label, 80), dueKm: km(x?.dueKm),
  // deno-lint-ignore no-explicit-any
  })).filter((x: any) => x.key && x.label && x.dueKm && odometer && x.dueKm <= odometer);
  if (!odometer || !plate || !items.length) return json({ error: "Nothing is due" }, 400);

  // 1. Who is calling? Their verified email is the only possible recipient.
  const sb = createClient(url, key, { auth: { persistSession: false } });
  let user = "", email = "";
  if (typeof b.google_token === "string" && b.google_token.length <= 4096) {
    const r = await fetch("https://oauth2.googleapis.com/tokeninfo?access_token=" + encodeURIComponent(b.google_token));
    const t = r.ok ? await r.json() : {};
    const ours = t.aud === GOOGLE_CLIENT_ID || t.azp === GOOGLE_CLIENT_ID;
    if (ours && t.sub && t.email && String(t.email_verified) === "true") { user = "google:" + t.sub; email = t.email; }
  } else if (typeof b.account_token === "string" && b.account_token.length <= 8192) {
    const { data } = await sb.auth.getUser(b.account_token);
    if (data?.user?.email && data.user.email_confirmed_at) { user = "account:" + data.user.id; email = data.user.email; }
  }
  if (!user) return json({ error: "Sign in again" }, 401);

  // 2. Keep only reminders that were never sent (this also applies the daily limit)
  const hashes: string[] = [];
  for (const x of items) hashes.push(await sha256(user + "|" + x.key));
  const { data: fresh, error } = await sb.rpc("claim_service_reminders", { p_user: user, p_hashes: hashes });
  if (error) return json({ error: "Could not check the reminder" }, /daily limit/i.test(error.message) ? 429 : 500);
  // deno-lint-ignore no-explicit-any
  const due = items.filter((_: any, i: number) => (fresh ?? []).includes(hashes[i]));
  if (!due.length) return json({ ok: true, sent: 0 });

  // 3. Send it. If that fails, forget the claim so the app can try again.
  const lines = due.map((x: { label: string; dueKm: number }) =>
    `- ${x.label}: due at ${fmt(x.dueKm)}` + (odometer > x.dueKm ? ` (${fmt(odometer - x.dueKm)} over)` : " (due now)"));
  const vehicle = name && name !== plate ? `${name} (${plate})` : plate;
  let sent = false;
  try {
    const r = await fetch("https://api.brevo.com/v3/smtp/email", {
      method: "POST",
      headers: { "Content-Type": "application/json", "api-key": mailKey },
      body: JSON.stringify({
        sender: { name: "Safri", email: from },
        to: [{ email }],
        subject: `Service due: ${vehicle}`,
        textContent: `Your ${vehicle} has reached ${fmt(odometer)}.\n\nDue now:\n${lines.join("\n")}\n\n` +
          `After the service, add it in Safri to start the next count:\nhttps://safri.vercel.app/app?tab=svc\n\n` +
          `To stop these emails, open Safri, go to Account (Users on a computer) and switch off "Service emails".\n`,
      }),
    });
    sent = r.ok;
    if (!r.ok) console.error("Brevo refused the email:", r.status, await r.text());
  } catch (e) {
    console.error("Brevo could not be reached:", e);
  }
  if (!sent) {
    await sb.from("service_reminders").delete().eq("user_key", user).in("item_hash", fresh);
    return json({ error: "Could not send the email" }, 502);
  }
  return json({ ok: true, sent: due.length });
});
