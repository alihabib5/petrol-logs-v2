/* Google sign-in on iPhone. Google's own page opens in a secure Safari sheet (SafriPlugin.swift), then its code is swapped for a token (OAuth with PKCE).
   Same two calls as the Android plugin, so google.js works with both. The renewal key is encrypted with the other tokens and is only
   used for the account it belongs to. There is no client secret: an iPhone client ID has none. */
const KEY = "petrol-gtoken:iphone";
const fail = (code) => Object.assign(new Error("Google sign-in failed"), { code });
const base64url = (bytes) => btoa(String.fromCharCode(...bytes)).replaceAll("+", "-").replaceAll("/", "_").replaceAll("=", "");
const random = () => base64url(crypto.getRandomValues(new Uint8Array(32)));
const emailIn = (idToken) => { try { return JSON.parse(atob(idToken.split(".")[1].replaceAll("-", "+").replaceAll("_", "/"))).email || null; } catch { return null; } };

export function createIphoneGoogle({ clientId, open, fetch, secrets }) {
  const scheme = clientId.split(".").reverse().join("."), redirect = scheme + ":/oauth";
  const exchange = async (fields) => {
    let r;
    try { r = await fetch("https://oauth2.googleapis.com/token", { method: "POST", body: new URLSearchParams({ client_id: clientId, ...fields }) }); } catch { throw fail("OFFLINE"); }
    const body = await r.json().catch(() => ({}));
    if (r.ok && body.access_token) return body;
    throw fail(body.error === "invalid_client" ? "NOT_SET_UP" : body.error === "invalid_grant" ? "EXPIRED" : "FAILED");
  };
  const saved = () => JSON.parse(secrets.getItem(KEY) || "null");

  async function renew(account) {
    const s = saved();
    if (!s || !account || s.email !== account) return null;
    try { return (await exchange({ grant_type: "refresh_token", refresh_token: s.refresh })).access_token; }
    catch (e) { if (e.code !== "EXPIRED") throw e; secrets.removeItem(KEY); return null; }
  }
  async function ask(scopes, account) {
    const verifier = random(), state = random();
    const url = "https://accounts.google.com/o/oauth2/v2/auth?" + new URLSearchParams({
      client_id: clientId, redirect_uri: redirect, response_type: "code", scope: scopes.join(" "), state, ...(account && { login_hint: account }),
    });
    const back = new URLSearchParams((await open({ url, verifier, scheme })).url.split("?")[1]?.split("#")[0]);      // the sheet adds the PKCE challenge made from the verifier
    if (back.get("error") === "access_denied") throw fail("CANCELLED");
    if (back.get("state") !== state || !back.get("code")) throw fail("FAILED");
    const t = await exchange({ grant_type: "authorization_code", code: back.get("code"), code_verifier: verifier, redirect_uri: redirect });
    const email = emailIn(t.id_token || "");
    if (t.refresh_token && email) secrets.setItem(KEY, JSON.stringify({ email, refresh: t.refresh_token }));
    return t.access_token;
  }
  return {
    async googleToken({ scopes, silent, account }) {
      const token = await renew(account);
      if (token) return { token };
      if (silent) throw fail("NEEDS_TAP");
      return { token: await ask(scopes, account) };
    },
    /* gives back the renewal key, so signing out can withdraw it at Google even when the last token has run out */
    async googleForget() { const s = saved(); secrets.removeItem(KEY); return { token: s?.refresh }; },
  };
}
