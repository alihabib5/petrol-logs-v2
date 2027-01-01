// Shared by the /api functions on Vercel: settings, Supabase calls with the secret key, and sending through Gmail (SMTP).
// (Vercel does not serve files that start with "_".)
// Settings (Vercel > Project > Settings > Environment Variables; never in this public repo):
//   SMTP_USERNAME (the Gmail address), SMTP_PASSWORD (a Google app password), SAFRI_SUPABASE_KEY (the Supabase secret key),
//   optional SMTP_HOST (smtp.gmail.com), SMTP_PORT (587), SMTP_FROM (Safri <the Gmail address>).
import nodemailer from "nodemailer";

export const APP_ORIGIN = "https://safri.vercel.app";
const SUPABASE_URL = "https://ffzaaamamplyiiywuwiq.supabase.co";
const PHONE_ORIGINS = ["https://localhost", "capacitor://localhost"];   // what the Android and iPhone apps' pages report
/* Google sign-ins made by the website, the Android app and the iPhone app, in that order. Client IDs are public, not secrets. */
const GOOGLE_CLIENT_IDS = ["488491697813-03g8gh1it1bdp66rq0ek5934u8go112h.apps.googleusercontent.com", "488491697813-peivneo15tt0ko60m065ahik9ksnjejo.apps.googleusercontent.com", "488491697813-2b5pbf3ovm08ka8qbltstv2j51ni0i6e.apps.googleusercontent.com"];
const MAX_TOKEN = 8192;
const SMTPS_PORT = 465, SUBMISSION_PORT = 587, SMTP_TIMEOUT_MS = 8000;

export const json = (body, status = 200) => Response.json(body, { status });
const isToken = (v) => typeof v === "string" && v.length > 0 && v.length <= MAX_TOKEN;
export const readBody = (req) => req.json().catch(() => null);

/* null when something is missing, so a function can stop before doing anything */
export function readSettings(env = process.env) {
  /* our own setting first (either case): Vercel's Supabase connection manages SUPABASE_SECRET_KEY, and its value can be out of date */
  const supabaseKey = (env.SAFRI_SUPABASE_KEY || env.safri_supabase_key || env.SUPABASE_SECRET_KEY || "").trim(), login = env.SMTP_USERNAME;
  const password = (env.SMTP_PASSWORD || "").replace(/\s/g, "");       // Google shows the app password with spaces
  if (!supabaseKey || !login || !password) {
    console.error("Missing settings: SAFRI_SUPABASE_KEY, SMTP_USERNAME and SMTP_PASSWORD are all needed");
    return null;
  }
  return {
    supabaseKey, login, password,
    host: env.SMTP_HOST || "smtp.gmail.com", port: Number(env.SMTP_PORT) || SUBMISSION_PORT,
    from: env.SMTP_FROM || { name: "Safri", address: login },
  };
}

/* Browsers say which site a request comes from; other websites may not use these functions */
export function fromOtherSite(req) {
  const origin = req.headers.get("origin");
  return !!origin && origin !== APP_ORIGIN && origin !== new URL(req.url).origin && !PHONE_ORIGINS.includes(origin);
}

/* The phone app is not on our website, so the browser inside it needs these headers, on refusals too. This is not a login check:
   every function still verifies the caller or applies its limits. */
const corsHeaders = (req) => PHONE_ORIGINS.includes(req.headers.get("origin"))
  ? { "Access-Control-Allow-Origin": req.headers.get("origin"), "Access-Control-Allow-Headers": "Content-Type", "Access-Control-Allow-Methods": "POST, OPTIONS", Vary: "Origin" }
  : {};
export const preflight = (req) => new Response(null, { status: 204, headers: corsHeaders(req) });
export const withCors = (handler) => async (req) => {
  const r = await handler(req);
  return new Response(r.body, { status: r.status, headers: { ...Object.fromEntries(r.headers), ...corsHeaders(req) } });
};

/* Who is calling: { id, email } with a verified email, or null */
export async function identify(settings, b) {
  if (isToken(b.google_token)) {
    const r = await fetch("https://oauth2.googleapis.com/tokeninfo?access_token=" + encodeURIComponent(b.google_token));
    const t = r.ok ? await r.json() : {};
    const ours = GOOGLE_CLIENT_IDS.includes(t.aud) || GOOGLE_CLIENT_IDS.includes(t.azp);
    return ours && t.sub && t.email && String(t.email_verified) === "true" ? { id: "google:" + t.sub, email: t.email } : null;
  }
  if (!isToken(b.account_token)) return null;
  const r = await supabase(settings, "/auth/v1/user", { method: "GET", token: b.account_token });
  const u = r.ok ? await r.json() : {};
  return u.id && u.email && u.email_confirmed_at ? { id: "account:" + u.id, email: u.email } : null;
}

/* token = a user's own token; without it the call is made with the secret key */
export function supabase(settings, path, { method = "POST", body, token } = {}) {
  return fetch(SUPABASE_URL + path, {
    method,
    headers: { "Content-Type": "application/json", apikey: settings.supabaseKey, Authorization: "Bearer " + (token || settings.supabaseKey) },
    body: body && JSON.stringify(body),
  });
}

/* true when Gmail accepted the message. The reason for a failure goes to the Vercel log only. */
export async function sendMail(settings, { to, subject, text, html }) {
  const { host, port, login, password, from } = settings;
  const transport = nodemailer.createTransport({
    host, port, secure: port === SMTPS_PORT, requireTLS: true, auth: { user: login, pass: password },
    connectionTimeout: SMTP_TIMEOUT_MS, greetingTimeout: SMTP_TIMEOUT_MS, socketTimeout: SMTP_TIMEOUT_MS,
  });
  try {
    await transport.sendMail({ from, to: { name: "", address: to }, subject, text, html });
    return true;
  } catch (e) {
    console.error("Gmail did not send the email:", e.code, e.responseCode, e.message);
    return false;
  }
}
