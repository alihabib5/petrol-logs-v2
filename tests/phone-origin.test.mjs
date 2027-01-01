// The phone apps call the email functions from their own address; other websites still may not.
import test from "node:test";
import assert from "node:assert/strict";

for (const key of ["SMTP_USERNAME", "SMTP_PASSWORD", "SAFRI_SUPABASE_KEY"]) process.env[key] ||= "test";
const ask = (name, method, origin) => new Request(`https://safri.vercel.app/api/${name}`, {
  method, headers: { origin, "content-type": "application/json" }, ...(method === "POST" && { body: "{}" }),
});
const allowed = (r) => r.headers.get("access-control-allow-origin");

for (const name of ["auth-email", "service-reminder"]) {
  const f = await import(`../api/${name}.mjs`);
  test(`${name}: the phone apps may call it and read its refusals`, async () => {
    for (const origin of ["https://localhost", "capacitor://localhost"]) {
      assert.equal(allowed(f.OPTIONS(ask(name, "OPTIONS", origin))), origin);
      const r = await f.POST(ask(name, "POST", origin));
      assert.equal(r.status, 400);
      assert.equal(allowed(r), origin);
    }
  });
  test(`${name}: another website is refused`, async () => {
    const origin = "https://evil.example";
    assert.equal(allowed(f.OPTIONS(ask(name, "OPTIONS", origin))), null);
    const r = await f.POST(ask(name, "POST", origin));
    assert.equal(r.status, 403);
    assert.equal(allowed(r), null);
  });
}
