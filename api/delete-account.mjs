// Safri: delete the caller's account. Runs on Vercel as /api/delete-account; the app calls it from Account > Delete account.
// Who to delete comes only from the caller's own verified token, never from the request, so nobody can delete someone else.
// Reminder records go first: if the second step fails, the person can still sign in and try again.
import { json, readBody, readSettings, fromOtherSite, identify, preflight, withCors, supabase } from "./_shared.mjs";

const FAILED = "Could not delete the account. Try again in a few minutes.";

async function remove(settings, id) {
  const [kind, key] = [id.slice(0, id.indexOf(":")), encodeURIComponent(id.slice(id.indexOf(":") + 1))];
  const steps = [
    `/rest/v1/service_reminders?user_key=eq.${encodeURIComponent(id)}`,
    kind === "account" ? `/auth/v1/admin/users/${key}` : `/rest/v1/app_users?google_sub=eq.${key}`,
  ];
  for (const path of steps) {
    const r = await supabase(settings, path, { method: "DELETE" });
    if (!r.ok && !(kind === "account" && r.status === 404)) {              // 404: already deleted by an earlier try
      console.error("Supabase refused a deletion:", r.status, path.split("?")[0].replace(key, "<id>"));
      return false;
    }
  }
  return true;
}

export const OPTIONS = preflight;
export const POST = withCors(async (req) => {
  if (fromOtherSite(req)) return json({ error: "Not allowed" }, 403);
  const settings = readSettings();
  if (!settings) return json({ error: FAILED }, 500);
  try {
    const user = await identify(settings, await readBody(req) ?? {});
    if (!user) return json({ error: "Sign in again, then delete the account." }, 401);
    return await remove(settings, user.id) ? json({ ok: true }) : json({ error: FAILED }, 500);
  } catch (e) {
    console.error("Account deletion failed:", e.message);
    return json({ error: FAILED }, 500);
  }
});
