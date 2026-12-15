# Naming clean-up plan (Petrol Log → Sawari → Safri)

Audit of 16 Dec 2026, excluding `change.md` history, `marketing/` and `.impeccable/` caches. Nothing here has been changed yet.

## What is left, and what it does

| Where | Old name | What it is | Keep or change |
|---|---|---|---|
| `js/core/sheets-api.js` | "Sawari", "Petrol Log" | Names the app searches for to find an existing user's sheet, then renames it to "Safri" | **Keep.** Removing it would hide old users' sheets and create empty new ones |
| `privacy.html`, `terms.html` | "formerly Sawari, and Petrol Log" | Tells users the product's earlier names | **Keep** (honest, and matches the sheet names people may still see) |
| `change.md` | all three names | History | **Keep** |
| `README.md` (title, setup, line 87 notes) | "Petrol Log", "Sawari", `petrol-logs.vercel.app` | Developer docs | **Change** to Safri, mention old names once as history |
| `PRODUCT.md` | "Sawari", "Petrol Log" | One "formerly" line | **Keep** |
| `js/config.js`, `auth.js`, `track.js` | `PETROL_CONFIG` | Internal global holding the Google client ID. Never stored anywhere | **Change** to `SAFRI_CONFIG` (plain rename, 3 files + README) |
| `localStorage` keys | `petrol-mode`, `petrol-user`, `petrol-token`, `petrol-db:<id>`, `petrol-sheet:<id>`, `petrol-prefs`, `petrol-side`, `petrol-src`, `petrol-tracked`, `petrol-outbox:<id>`, `petrol-rfolder:<id>` | Saved sign-in, cached records, **waiting offline entries**, settings | **Change only with a migration** (see phase 2) |
| `supabase/functions/track-signin/index.ts` | `https://petrol-logs.vercel.app` in the allowed origins | Old website address still allowed to call the function | **Keep until that address redirects to Safri**, then remove |
| `index.html` redirect script | reads `petrol-mode` | Sends returning users straight to the app | Changes together with the storage keys |

Already clean: the Supabase function name (`track-signin`), table (`app_users`), project config, the Drive folder ("Safri receipts"), all visible UI text, the PWA manifest.

## Phases

**Phase 1: safe now, one commit, no user impact**
- Rename `PETROL_CONFIG` to `SAFRI_CONFIG` in `config.js`, `auth.js`, `track.js`, `README.md`. It lives only in memory, so nothing saved is affected.
- Rewrite the README title, setup steps and the line 87 notes to Safri, with one sentence on the earlier names.
- Check: app loads, sign-in works, the sign-in record still reaches Supabase.

**Phase 2: storage keys, needs a migration (this is the risky one)**
Renaming the keys outright would sign every user out, drop the cached records, and lose any fill-ups still waiting in the offline queue.
1. Add one helper that reads `safri-<name>`, and if it is missing copies the value from `petrol-<name>` (and the same for the keys that end in a user id).
2. Switch every read and write to the helper (about 14 places in 9 files, plus `index.html`).
3. Leave the old `petrol-*` keys in place for two releases so a rollback still works, then delete them in a later release.
4. Test with a profile that has an old-style session, an offline queue with waiting entries, and offline-only data. All three must survive.
- Value is low (users never see these keys), risk is real. Do it only if you want the code fully consistent.

**Phase 3: outside the code, in your accounts**
- Vercel: make `petrol-logs.vercel.app` redirect to the Safri address. Then remove it from the allowed origins in `track-signin`, and redeploy the function.
- Google Cloud: after the redirect has been live a while, remove the old address from the OAuth client's authorised origins.
- Check the Google Cloud project, consent-screen app name and the Vercel project name read "Safri".

**Never change:** the old sheet names in `sheets-api.js`, the changelog history, the "formerly" line in the policies.

## Suggested order
Phase 1 now, Phase 3 whenever the old address is retired, Phase 2 last and only with the migration and the tests above.
