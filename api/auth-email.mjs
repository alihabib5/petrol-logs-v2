// Safri: create an account, or ask for a new password, with the email sent through our own Gmail instead of Supabase's sender.
// Supabase Auth still keeps the accounts and passwords. It makes the one-time code; we email it as a link to the app, which exchanges it.
// Someone could sign up with an address that is not theirs, so a typed password never comes here and an unverified account only ever has
// a random one. The typed password waits, encrypted, in the browser that signed up; the "Verify Email" link carries the key to it (js/core/account.js).
// Anyone can call this, so: the email has no text chosen by the caller, the reply never says whether an address has an account,
// and public.claim_auth_email limits how many emails go to one address, come from one connection, and leave in a day.
import { createHmac, randomBytes } from "node:crypto";
import { waitUntil } from "@vercel/functions";
import { APP_ORIGIN, json, readBody, readSettings, fromOtherSite, preflight, withCors, supabase, sendMail } from "./_shared.mjs";

const EMAIL_RE = /^[^\s@,;:<>()"\\]+@[^\s@,;:<>()"\\]+\.[^\s@,;:<>()"\\]{2,}$/;
const MAX_EMAIL = 254, MAX_NAME = 60, KEY_RE = /^[0-9a-f]{32}$/;
const TRY_AGAIN = "Could not send the email. Try again in a few minutes.";
const IGNORE = "If this was not you, ignore this email. Nothing will change.";

/* One message as plain text and as HTML with a button. Everything in it is ours; the link is made of safe characters. */
function message({ subject, intro, button, link, note }) {
  return {
    subject,
    text: `${intro}\n\n${button}:\n${link}\n\n${note}\n\n${IGNORE}`,
    html: `<div style="font-family:Arial,sans-serif;font-size:16px;line-height:1.5;color:#17191b;max-width:480px;margin:0 auto;padding:24px">` +
      `<p style="font-size:22px;font-weight:bold;color:#173e2f;margin:0 0 16px">safri</p><p>${intro}</p>` +
      `<p style="margin:24px 0"><a href="${link.replaceAll("&", "&amp;")}" style="background:#173e2f;color:#ffffff;text-decoration:none;font-weight:bold;padding:14px 24px;border-radius:10px;display:inline-block">${button}</a></p>` +
      `<p style="font-size:14px;color:#5a615c">${note} ${IGNORE}</p></div>`,
  };
}

const ONCE = "The link works once and expires soon.";
const MAILS = {
  signup: (link) => message({ subject: "Verify Email", intro: "Welcome to Safri. Verify your email address to finish creating your account.", button: "Verify Email", link, note: ONCE }),
  recovery: (link) => message({ subject: "Choose a new Safri password", intro: "You asked for a new Safri password.", button: "Choose a new password", link, note: ONCE }),
  exists: () => message({
    subject: "You already have a Safri account", intro: "Someone tried to create a Safri account with this email address, but you already have one.",
    button: "Sign in", link: APP_ORIGIN + "/app", note: "Forgot the password? Choose \"Forgot your password?\" on that page.",
  }),
};

/* The checked request, or null */
function parse(b) {
  const email = typeof b?.email === "string" ? b.email.trim().toLowerCase() : "";
  if (email.length > MAX_EMAIL || !EMAIL_RE.test(email)) return null;
  if (b.action === "recover") return { type: "recovery", email };
  if (b.action !== "signup" || typeof b.name !== "string") return null;
  const name = b.name.trim().replace(/\s+/g, " ");
  if (!name || name.length > MAX_NAME) return null;
  if (b.key !== undefined && (typeof b.key !== "string" || !KEY_RE.test(b.key))) return null;      // no key: the link asks for a password
  return { type: "signup", email, name, key: b.key };
}

/* What counts as one inbox or one connection for the limits: no +tag, no dots at Gmail; for IPv6 the network (/64), not the device */
function limitKeys(email, ip) {
  const [user, domain] = email.split("@"), box = user.split("+")[0];
  const [head, tail = ""] = ip.split("::"), left = head.split(":"), right = tail ? tail.split(":") : [];
  const groups = ip.includes("::") ? [...left, ...Array(Math.max(0, 8 - left.length - right.length)).fill("0"), ...right] : left;
  return {
    inbox: (["gmail.com", "googlemail.com"].includes(domain) ? box.replaceAll(".", "") : box) + "@" + domain,
    network: ip.includes(":") ? groups.slice(0, 4).map((g) => g.replace(/^0+(?=.)/, "")).join(":") : ip,
  };
}

/* "ok", "limit" or "error" */
async function claim(settings, req, email) {
  const hash = (v) => createHmac("sha256", settings.supabaseKey).update(v).digest("hex");
  const { inbox, network } = limitKeys(email, req.headers.get("x-real-ip") || "unknown");   // x-real-ip is set by Vercel, not by the caller
  const r = await supabase(settings, "/rest/v1/rpc/claim_auth_email", { body: { p_email: hash("email|" + inbox), p_ip: hash("ip|" + network) } });
  if (!r.ok) {
    console.error("Supabase refused the limit check:", r.status, await r.text());
    return "error";
  }
  return await r.json() === "ok" ? "ok" : "limit";
}

/* Ask Supabase for the one-time code. Returns { mail } to send, { status } when it failed, or {} when there is nothing to do */
async function prepare(settings, { type, email, name, key }) {
  const password = randomBytes(36).toString("base64url") + "aA1!";     // nobody knows it (it meets any password rule); the real one is set after the link is opened
  const extra = type === "signup" ? { password, data: { name } } : {};
  const generate = async () => {
    const r = await supabase(settings, "/auth/v1/admin/generate_link", { body: { type, email, ...extra } });
    return { ok: r.ok, status: r.status, j: await r.json().catch(() => ({})) };
  };
  let link = await generate();
  if (link.ok && !link.j.email_confirmed_at) {
    /* opening either link verifies the account, and it may still have a password chosen by a stranger: replace that first.
       Supabase cancels the code when a password changes, so ask for a new one afterwards. */
    const p = await supabase(settings, "/auth/v1/admin/users/" + encodeURIComponent(link.j.id), { method: "PUT", body: { password } });
    link = p.ok ? await generate() : { ok: false, status: p.status, j: await p.json().catch(() => ({})) };
  }
  if (link.ok) return { mail: MAILS[type](`${APP_ORIGIN}/app#token_hash=${encodeURIComponent(link.j.hashed_token)}&type=${type}${key ? "&k=" + key : ""}`) };
  if (link.j.error_code === "user_not_found") return {};
  if (link.j.error_code === "email_exists") return { mail: MAILS.exists() };
  console.error("Supabase refused the link:", link.status, link.j.error_code, link.j.msg);
  return { status: 500 };
}

/* The status for the caller: 200, or 500 / 502 when it failed */
async function deliver(settings, request) {
  const { mail, status = 200 } = await prepare(settings, request);
  return mail && !await sendMail(settings, { to: request.email, ...mail }) ? 502 : status;
}

export const OPTIONS = preflight;
export const POST = withCors(async (req) => {
  if (fromOtherSite(req)) return json({ error: "Not allowed" }, 403);
  const settings = readSettings();
  if (!settings) return json({ error: TRY_AGAIN }, 500);
  const request = parse(await readBody(req));
  if (!request) return json({ error: "Check your details and try again." }, 400);
  try {
    const allowed = await claim(settings, req, request.email);
    if (allowed === "limit") return json({ error: "Too many emails were requested. Wait an hour and try again." }, 429);
    if (allowed !== "ok") return json({ error: TRY_AGAIN }, 500);
    if (request.type === "recovery") {
      /* answer first: waiting for Gmail only when the account exists would tell the caller that it exists */
      waitUntil(deliver(settings, request).catch((e) => console.error("Password reset email failed:", e.message)));
      return json({ ok: true });
    }
    const status = await deliver(settings, request);
    return status === 200 ? json({ ok: true }) : json({ error: TRY_AGAIN }, status);
  } catch (e) {
    console.error("Account email failed:", e.message);
    return json({ error: TRY_AGAIN }, 500);
  }
});
