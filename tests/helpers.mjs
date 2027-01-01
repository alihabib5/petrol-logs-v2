// Fakes for the /api tests: a local mail server instead of Gmail, and an in-memory Supabase and Google. Nothing leaves this computer.
import { SMTPServer } from "smtp-server";

export const GMAIL = "safri@example.com";
const APP_PASSWORD = "abcdefghijklmnop";
const GOOGLE_CLIENT_ID = "488491697813-03g8gh1it1bdp66rq0ek5934u8go112h.apps.googleusercontent.com";

export async function startMail() {
  const mail = { sent: [], refuse: false };
  const server = new SMTPServer({
    logger: false,
    onAuth: (a, _s, cb) => a.username === GMAIL && a.password === APP_PASSWORD && !mail.refuse ? cb(null, { user: a.username }) : cb(new Error("bad login")),
    onData(stream, session, cb) {
      const chunks = [];
      stream.on("data", (c) => chunks.push(c));
      stream.on("end", () => {
        const raw = Buffer.concat(chunks).toString();
        const body = raw.slice(raw.indexOf("\r\n\r\n") + 4).replace(/=\r\n/g, "").replace(/=([0-9A-F]{2})/g, (_, h) => String.fromCharCode(parseInt(h, 16)));
        mail.sent = [...mail.sent, { to: session.envelope.rcptTo.map((x) => x.address), secure: session.secure, raw, body }];
        cb();
      });
    },
  });
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  return Object.assign(mail, { port: server.server.address().port, stop: () => new Promise((r) => server.close(r)) });
}

export function setEnv(port) {
  process.env.NODE_TLS_REJECT_UNAUTHORIZED = "0";      // the fake server uses a self-signed certificate
  Object.assign(process.env, { SMTP_HOST: "127.0.0.1", SMTP_PORT: String(port), SMTP_USERNAME: GMAIL, SMTP_PASSWORD: "abcd efgh ijkl mnop", SUPABASE_SECRET_KEY: "test-secret" });
}

export function fakeSupabase() {
  const db = { users: {}, claimed: new Set(), limit: "ok", reminderLimit: false, calls: [], failAdmin: false, codes: 0, deleted: [], failDelete: "", gone: false };
  const reply = (body, status = 200) => Response.json(body, { status });
  const link = (b) => {
    if (db.failAdmin) return reply({ msg: "boom" }, 500);
    const user = db.users[b.email];
    if (b.type === "recovery" && !user) return reply({ error_code: "user_not_found" }, 404);
    if (b.type === "signup" && user?.confirmed) return reply({ error_code: "email_exists" }, 422);
    if (!user) db.users[b.email] = { id: "u-" + b.email, password: b.password, name: b.data?.name };
    db.users[b.email].code = "code" + ++db.codes;                 // a new code replaces the last one
    return reply({ id: db.users[b.email].id, hashed_token: db.users[b.email].code, verification_type: b.type, ...(user?.confirmed ? { email_confirmed_at: "1" } : {}) });
  };
  const handle = async (url, o = {}) => {
    const u = String(url), body = o.body ? JSON.parse(o.body) : null;
    db.calls.push({ url: u, body, key: o.headers?.apikey });
    if (u.includes("tokeninfo")) return reply({ aud: u.endsWith("bad") ? "other" : GOOGLE_CLIENT_ID, sub: "9", email: "g@example.com", email_verified: "true" });
    if (u.endsWith("/rpc/claim_auth_email")) return reply(db.limit);
    if (u.endsWith("/admin/generate_link")) return link(body);
    if (u.includes("/admin/users/") && o.method !== "DELETE") {
      if (db.failPassword) return reply({ msg: "boom" }, 500);
      const user = Object.values(db.users).find((x) => u.endsWith(encodeURIComponent(x.id)));
      Object.assign(user, { password: body.password, code: null });   // like Supabase: a new password cancels the code
      return reply({});
    }
    if (u.endsWith("/auth/v1/user")) {
      const t = o.headers.Authorization.slice(7);
      if (t === "good") return reply({ id: "u1", email: "me@example.com", email_confirmed_at: "1" });
      return t === "unconfirmed" ? reply({ id: "u2", email: "z@example.com" }) : reply({}, 401);
    }
    if (u.endsWith("/rpc/claim_service_reminders")) {
      if (db.reminderLimit) return reply({ message: "daily limit reached" }, 400);
      const fresh = body.p_hashes.filter((x) => !db.claimed.has(x));
      fresh.forEach((x) => db.claimed.add(x));
      return reply(fresh);
    }
    if (o.method === "DELETE" && !u.includes("item_hash") && /\/admin\/users\/|user_key=eq|google_sub=eq/.test(u)) {
      if (db.failDelete && u.includes(db.failDelete)) return reply({ msg: "secret detail" }, 500);
      db.deleted.push(decodeURIComponent(u.replace(/^https:\/\/[^/]+/, "")));
      return db.gone && u.includes("/admin/users/") ? reply({ msg: "not found" }, 404) : new Response(null, { status: 204 });
    }
    if (o.method === "DELETE") {
      decodeURIComponent(u).match(/in\.\((.*)\)/)[1].split(",").forEach((x) => db.claimed.delete(x));
      return new Response(null, { status: 204 });
    }
    throw new Error("unexpected call " + u);
  };
  return Object.assign(db, { handle });
}

export async function call(POST, body, headers = {}) {
  const r = await POST(new Request("https://safri.vercel.app/api/x", { method: "POST", headers: { "Content-Type": "application/json", ...headers }, body: JSON.stringify(body) }));
  return { status: r.status, body: await r.json() };
}
