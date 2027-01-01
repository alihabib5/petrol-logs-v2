/* Google sign-in through the phone. Google then tells us how long the token lasts and whether the Drive box was ticked. */
const DRIVE = "/auth/drive.file";
const MESSAGES = {
  CANCELLED: "Google sign-in was cancelled.",
  OFFLINE: "No internet connection. Connect and try again.",
  NOT_SET_UP: "Google sign-in is not ready in this version of the app. Sign in with your email, or continue without sign-in.",
};

export function createGoogle({ plugin, fetch }) {
  const check = async (token) => {
    let r;
    try { r = await fetch("https://oauth2.googleapis.com/tokeninfo?access_token=" + encodeURIComponent(token)); } catch { throw new Error(MESSAGES.OFFLINE); }
    return r.ok ? r.json() : null;
  };
  const ask = async (options) => {
    try { return (await plugin.googleToken(options)).token; } catch (e) { throw new Error(MESSAGES[e.code] || "Google sign-in did not finish. Try again."); }
  };
  return {
    async token(options) {
      let token = await ask(options), info = await check(token);
      if (!info) {                                                  // the phone remembered a token that no longer works: forget it and ask once more
        await plugin.googleForget({ token });
        token = await ask(options); info = await check(token);
      }
      if (!info) throw new Error("Google sign-in did not finish. Try again.");
      if (!String(info.scope || "").includes(DRIVE)) throw new Error("Safri needs the Google Drive box ticked to save your records. Try again and tick it.");
      return { token, expiresIn: Number(info.expires_in) || 0 };
    },
    async revoke(token) {
      const active = (await plugin.googleForget({ token }))?.token || token;
      if (active) await fetch("https://oauth2.googleapis.com/revoke", { method: "POST", mode: "no-cors", headers: { "Content-Type": "application/x-www-form-urlencoded" }, body: "token=" + encodeURIComponent(active) });
    },
  };
}
