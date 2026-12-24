// Shared by the /api functions on Vercel: settings, Supabase calls with the secret key, and sending through Gmail (SMTP).
// (Vercel does not serve files that start with "_".)
// Settings (Vercel > Project > Settings > Environment Variables; never in this public repo):
//   SMTP_USERNAME (the Gmail address), SMTP_PASSWORD (a Google app password), SAFRI_SUPABASE_KEY (the Supabase secret key),
//   optional SMTP_HOST (smtp.gmail.com), SMTP_PORT (587), SMTP_FROM (Safri <the Gmail address>).
import nodemailer from "nodemailer";

export const APP_ORIGIN = "https://safri.vercel.app";
const SUPABASE_URL = "https://ffzaaamamplyiiywuwiq.supabase.co";
const SMTPS_PORT = 465, SUBMISSION_PORT = 587, SMTP_TIMEOUT_MS = 8000;

export const json = (body, status = 200) => Response.json(body, { status });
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
  return !!origin && origin !== APP_ORIGIN && origin !== new URL(req.url).origin;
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
