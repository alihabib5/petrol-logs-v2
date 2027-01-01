# Safri (formerly Sawari, and Petrol Log before that)

A mobile-first vehicle log, live at https://safri.vercel.app. Current version: **3.2.0** (see `change.md`).
- Fuel and home or public charging, with average km/L (or km per 1% / km per kWh) and government subsidy deducted from totals
- Workshop visits, parts due by km, and reminder emails
- Rides taken with inDrive, Yango or another app, added by hand
- Monthly reports (PDF, Excel, CSV), and a backup file you can restore

People sign in with Google, create an account with an email and password, or carry on without signing in.
Vehicle records are kept on the device and, once Google is connected, in a sheet called "Safri" in THEIR OWN Google Drive
(one tab per vehicle, tab name = plate number). They are never stored on our side. What we do keep in Supabase is who has
an account or signed in, plus hashes and counters for the emails we send.

## 1. Google Cloud setup (one time, about 10 minutes)
1. Go to https://console.cloud.google.com and create a project (e.g. "Safri").
2. APIs & Services -> Library -> enable **Google Sheets API** and **Google Drive API**.
3. Google Auth Platform (OAuth consent screen) -> Get started:
   - App name, support email; Audience: **External**; contact email.
   - Data access -> Add scopes: `.../auth/drive.file`, `openid`, `email`, `profile`.
   - Branding: set the privacy policy link to `https://YOUR-APP.vercel.app/privacy.html` and the terms of service link to `https://YOUR-APP.vercel.app/terms.html`. Check the contact email and governing law in both pages first.
4. Clients -> Create client -> **Web application**:
   - Authorised JavaScript origins: `http://localhost:8000` (testing) and `https://YOUR-APP.vercel.app`
   - No redirect URI is needed.
5. Copy the **Client ID** and paste it into `js/config.js`.
6. While the app is in "Testing", only the Google accounts you list under Audience -> Test users can sign in.
   To open it to everyone, publish the app (check Google's current verification requirements; `drive.file` is a narrow scope).

## 2. Run locally
Google sign-in does not work from `file://`. From this folder run:
    python3 -m http.server 8000
and open http://localhost:8000

## 3. Deploy on Vercel
Push the folder to GitHub -> Vercel -> Add New Project -> import it. Framework: **Other**. No build command, no output directory.
Add the final Vercel URL (and any custom domain) to the OAuth client's Authorised JavaScript origins.
Note: Vercel preview URLs are different origins and must be added too if you want to sign in on them.

## Architecture
```
Client (mobile-first web UI, hosted on Vercel)
   |
API Gateway   /vehicles  /logs  /services  /analytics  /reports
   |
Services      Vehicle | FuelLog | ServiceLog | Ride | Analytics | Report | Sync | Backup | Outbox | Reminder
   |
Google Sign-In + Sheets API   (OAuth, drive.file scope)
   |
Customer's own Google Drive   Sheet "Safri", one tab per plate number
```

## Project structure
```
index.html            landing page (2.14.0); people who already use the app are sent on to app.html (?home shows it anyway)
app.html              the app (markup only)
css/landing.css       landing page styles
img/                  the safri app icon (512, 192, apple-touch, favicon)
portal.html           redirect to the Service page (old portal link)
vercel.json           headers (needed for Google's sign-in popup); clean URLs, so the app is at /app
privacy.html          privacy policy page (required by Google consent screen; linked from the sign-in screen and the Account tab)
terms.html            terms of service page (linked from the consent screen, the sign-in screen and the Account tab)
css/                  scale.css (the four text sizes, shared by every page) | tokens.css (colours, glass, ambient light) | base.css | components.css | dashboard.css (sidebar layout, Service page) | fonts.css | rides.css | glass.css (the glass layer) | auth.css (the sign-in screen, loaded last)
js/config.js          YOUR Google client ID, the Supabase address and publishable key, and the Rides switch
js/core/              prefs.js (theme, service emails) | storage.js (local cache) | auth.js (Google sign-in) | account.js (email accounts) | sheets-api.js (Sheets/Drive calls) | receipts.js (receipt photos in the user's Drive) | track.js (sign-in records)
js/services/          vehicle | fuel-log | service-log (workshop visits) | sync | analytics (km/L) | report | ride (+ ride-demo) | backup | outbox (fill-ups, services and rides changed with no signal; they upload at the next sync) | reminder
js/gateway.js         routes /vehicles /logs /services /analytics /reports to services (rides call RideService directly)
js/ui/                state, calendar (date + month picker), components, render, forms, service-form, rides, connect (accounts, Google Sheet tutorial), backup (and Undo),
                      fuel-fallback (price/litres/total linking), chart, swipe, sheet (forms that float), errors (marks the wrong field), glass (header tint), events
js/ui/views/          home | log | rides | service (+ sidebar) | reports | vehicles | account | login (sign-in screen: what Safri does beside the form)
js/reports/export.js  Excel / CSV monthly reports (and the PDF entry point)
js/reports/pdf.js     designed PDF report
js/main.js            startup
sw.js                 offline copy of the app. When you add a file, list it here and in app.html; raise the cache number (now `safri-v20`) with each release
api/                  Vercel functions that send email (see "Emails through Gmail")
supabase/             database migrations and the track-signin function
tests/                `npm test` (no browser needed)
change.md             version history, shown in the app's site by changelog.html
DESIGN.md             the design system, starting with the glass layer
```

## Look and forms (3.0.0)
- **Four text sizes and an 8px grid**, on every page. `tests/design-scale.test.mjs` fails when a size or a gap outside them appears, or when text on glass drops below 4.5:1.
- **Glass** comes in three layers: structure (header, bottom bar, sidebar), cards, and what floats over everything (forms and pop-ups). With reduced transparency, more contrast or no blur support, everything is solid. Rules: `DESIGN.md`; styles: `css/glass.css`.
- **Typed work is never dropped silently.** Tapping outside a form, Cancel, Escape, swiping it down, or leaving a half-filled service asks first. Code: `leaveSheet` and `leavePage` in `js/ui/sheet.js`.
- **Form errors** mark and focus the field they are about. The field is found from the message, so when you add or reword a check, update `ERR_FIELDS` in `js/ui/errors.js`.
- **The + button** adds what the page is about: a fill-up, a service or a ride (`barAdd` in `js/ui/render.js`).

## Odometer is optional
Leave the odometer empty and the fill-up still counts for litres, cost and the reports; add it when you want distance and km/L. Fill-ups without an odometer give no distance of their own.

## Landing page and logo (2.14.0)
The front page (`index.html`) is now a landing page about where your data lives; the app moved to `app.html` (served at `/app`). Anyone who has used the app in that browser (`petrol-mode` in localStorage) is sent straight on to the app, keeping any `?tab=`. The new safri icon is in `img/` and replaces the drawn logo on the sign-in screen and sidebar; the wordmark is lowercase "safri" in Lexend (Google Fonts). Since 22 Nov 2026 the site is at `https://safri.vercel.app` (the old `petrol-logs.vercel.app` redirects there). Google OAuth needs `https://safri.vercel.app` as an Authorised JavaScript origin, `safri.vercel.app` as an authorised domain, and the new home, privacy and terms URLs on the Branding page.

## Sign-in records (Supabase, 2.12.0)
Records which Google accounts sign in, in a Supabase table only you can read. Vehicle, fuel and service records are never sent.
How it works: after a Google sign-in, the app sends its Google access token to the `track-signin` Edge Function. The function asks Google who the token belongs to, checks it was issued to Safri's OAuth client, and records the account (Google id, name, email, picture, first/last seen, count) in `public.app_users` with the secret key. The browser only has the publishable key; RLS blocks it from the table.

One-time setup in the Supabase dashboard (project `ffzaaamamplyiiywuwiq`):
1. **SQL Editor:** paste and run `supabase/migrations/20261122000000_app_users.sql`.
2. **Edge Functions → Deploy a new function → Via editor:** name it `track-signin`, paste `supabase/functions/track-signin/index.ts`, deploy. Then in the function's settings turn **Enforce JWT verification off** (or with the CLI: `supabase functions deploy track-signin --no-verify-jwt`).
3. If the app runs on another address, add it to the function's `ALLOWED_ORIGINS` secret (comma-separated; default `https://safri.vercel.app,https://petrol-logs.vercel.app,http://localhost:8000`).
4. See who signed in: **Table Editor → app_users**.
Never put the secret key (`sb_secret_…`) in this repo or in `js/config.js`.

## Accounts with an email and password (2.20.0)
People can **Create account** (name, email, password), as an alternative to Google. We send one email with a **Verify Email** button, which signs them in. If the link is opened in another browser or phone than the one used to sign up, it asks them to choose the password again. Until then the typed password waits encrypted in the first browser and the key is only in the emailed link, so nobody can sign up with someone else's address and end up with a password that works. In Supabase → Authentication → Sign In / Providers, turn **Allow new users to sign up** off: our own sign-up does not need it, and it stops people going around it. An account only says who the person is; **vehicle records stay on the device** until they connect a Google Sheet (a guided tutorial opens after the first sign-in, and from Account → Google Sheet). Connecting signs them in to Google, reads their sheet, and adds whatever this device has that the sheet lacks, so nothing is lost or duplicated. Passwords are handled by **Supabase Auth** (stored hashed) and the app never keeps one. The browser calls Supabase Auth directly with the publishable key (`/auth/v1/token`, `/verify`, `/user`). Creating an account and asking for a password reset go through `/api/auth-email`, which emails the link from our own Gmail (see "Emails through Gmail"). Code: `js/core/account.js`, `js/ui/views/login.js`, `js/ui/connect.js`.

One-time setup in the Supabase dashboard (project `ffzaaamamplyiiywuwiq`):
1. **Authentication → Providers → Email:** keep it on, with **Confirm email** on. Set the minimum password length to 8.
2. **Authentication → Sign In / Providers:** turn **Allow new users to sign up** off (see above; Safri's own sign-up keeps working).
3. Do the setup in "Emails through Gmail". Supabase's own email sender, its SMTP settings and its redirect URLs are not used.
To see who has an account, or delete one: **Authentication → Users**.

## Rides from inDrive and Yango (2.23.0)
**Add ride** → pick inDrive, Yango or Other and type the fare; distance, route and date are optional. Rides have their own page and their own **Rides** tab in the Google Sheet. `RideService.addManual()` checks and stores each one; `update()` and `remove()` edit and delete. With no signal, changes wait in the Outbox (`js/services/outbox.js`) like fill-ups; any other error leaves the ride as it was.
The page is on while `RIDES` is `true` in `js/config.js`. `/app?rides=preview` shows it with made-up rides, kept apart from real records; `/app?rides=off` leaves the preview.
Rides are not fetched automatically, because inDrive and Yango offer no API for it. A connector flow is built in for if they ever do: add a connector to `RideConnectors` (see `js/services/ride.service.js`) with `connect()` (opens the company's own login), `fetch({since})` (returns `{id, endedAt, price, km, from, to, status}` for each ride) and `disconnect()`. Access keys and user tokens belong on the server (Vercel environment variables), never in this public repo or in the browser. Update the privacy page and the terms before switching a connector on.

## Backup and receipts
- **Account → Backup** downloads one JSON file with every vehicle, fill-up, service and ride. Restoring only adds: records already there are skipped. Code: `js/services/backup.service.js`.
- **Receipt photos** go to a "Safri receipts" folder in the user's own Drive, and need Google connected and a signal. The sheet and the backup hold only their links. Code: `js/core/receipts.js`.

## Home charging (2.11.0)
Electric vehicle charges are **Home** or **Public**, with the battery % at plug-in and at unplug. Efficiency = km between charges ÷ battery % used (km per 1%), or km/kWh once the battery size is known (typed in Charging settings, or learned from a public receipt: kWh ÷ % added). Home cost = % added × battery size ÷ 0.9 × the rate per unit (from the electricity bill: amount ÷ units). Code: `AnalyticsService.computeEV`, `learnedCap` / `evCap` / `CHARGE_LOSS` in `js/services/vehicle.service.js`, `evForm` in `js/ui/forms.js`. Government subsidy applies to petrol only.

## Name changes (2.9.0, 2.13.0)
The app was called **Petrol Log**, then **Sawari** (2.9.0), and is now **Safri** (2.13.0). A user's existing sheet named "Sawari" or "Petrol Log" is still found (by its saved id, or by searching for the old names) and renamed to "Safri" in place, so no data moves and no empty sheet is created. Saved browser data keeps its internal `petrol-*` keys and `PETROL_CONFIG` keeps its name, so nobody is signed out. Outside the code: change the app name on the Google Cloud consent screen, and optionally add a new Vercel domain (add it to the OAuth client's Authorised JavaScript origins too).

## Vehicle types: petrol, diesel, electric
Choose the type when adding a vehicle. **Vehicles → Edit** changes the name, or switches between petrol and diesel; the plate number and electric cannot be changed, because the records depend on them. **Remove** is in the same place and says how many records go with it. Electric vehicles log charges in kWh (price per kWh, charged to full) and show km per kWh; petrol and diesel log litres and km per litre. All screens, exports and the PDF use the vehicle's own units, and "All vehicles" reports keep litres and kWh apart. The type is stored in row 1 of the vehicle's sheet tab (`Type | Electric`); older tabs without it count as Petrol. Labels: `UNITS` / `UL(vehicle)` in `js/services/vehicle.service.js`.

## Service log and dashboard layout
Record each workshop visit: date, odometer, work done, the workshop's service charge, and the products you bought outside the workshop (name, qty, unit price). The total (service charge + products) is added up as you type and saved with the visit. An optional reminder stores the km of the next service.
Each product can also have **Replace every N km** (filled in from your last purchase of that part, or a usual interval for common parts). The **Parts due** panel shows when each part is next due, with OK / Due soon / Overdue; buying the part again restarts its count. Logic: `ServiceLogService.parts()` and `interval()`.
- **Layout:** on a computer the app is a sidebar dashboard (Home, Log, Service, Reports, Rides, Vehicles, Account; collapsible; your name and email at the bottom). On phones there is a bottom bar: Home, Log, an add button, Service and Reports (`BAR` in `js/ui/state.js`, `renderBar()` in `js/ui/render.js`). Vehicles and Account open from the page header: the plate number lists the vehicles, the round button opens Account. Rides opens from the switch at the top of Log, or from Home.
- **Service page:** stat cards, Parts due, the history table with totals, and New/Edit/Delete (with **Undo** for 10 seconds). It starts with the most urgent parts and the last five visits; **Show all** opens the rest. `portal.html` redirects here (`index.html?tab=svc`).
- **Google Sheet:** the **Service log** tab, one row per visit (column B = plate; readable products in column G; columns A and L hidden). Service costs are kept apart from fuel totals and reports.
Code: `js/services/service-log.service.js`, `js/ui/service-form.js` (form and Parts due panel), `js/ui/views/service.js` (Service page and sidebar), `css/dashboard.css`.

## Service reminders by km, with an email (2.21.0)
Reminders depend on km only, never on dates. The current km is the highest odometer in the fuel logs and service visits; a visit saved without an odometer uses the last fuel log up to that day. When a fuel log is added or edited and the vehicle has reached (or passed) the next-service km or a part's km, a signed-in user gets one email. No signal, or a failed send: it waits on the device and is tried again. Switch: Account → Service emails. Offline mode sends nothing.
Code: `ServiceLogService.due()`, `js/services/reminder.service.js`, `api/service-reminder.mjs`. The function emails only the address in the caller's verified token and stores only a hash per reminder (`public.service_reminders`), with a daily limit per user.

## Emails through Gmail (2.21.0)
All emails (confirm account, reset password, service due) are sent by our own code on Vercel through Gmail with an app password, the same way as Scraping Hub, and not by Supabase. Supabase still keeps the accounts and passwords. Code: `api/_shared.mjs` (settings and sending), `api/auth-email.mjs`, `api/service-reminder.mjs`; `package.json` exists only for these.
Account emails can be asked for by anyone, so they are limited (`public.claim_auth_email`): 5 an hour and 10 a day to one address, 20 an hour and 40 a day from one connection, 300 a day in total. Service emails stop at 150 reminders a day in total, so both together stay under Gmail's limit of about 500 a day.

One-time setup. **Without it nobody can create an account or reset a password**, and no service emails go out:
1. **Gmail:** in the sending account turn on 2-Step Verification, then create an app password at myaccount.google.com/apppasswords. Changing the Google password cancels it.
2. **Supabase → SQL Editor:** paste and run `supabase/migrations/20261224000000_service_reminders.sql`, then `supabase/migrations/20261224000001_auth_emails.sql`.
3. **Vercel → the Safri project → Settings → Environment Variables:** add the settings below, then redeploy.

| Name | Value |
|---|---|
| `SMTP_USERNAME` | the Gmail address |
| `SMTP_PASSWORD` | the app password |
| `SAFRI_SUPABASE_KEY` | Supabase → Project Settings → API Keys → Secret key (use the copy button). It is used before `SUPABASE_SECRET_KEY`, which Vercel's Supabase connection manages and which was out of date |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_FROM` | optional; default `smtp.gmail.com`, `587`, `Safri <the Gmail address>` |

This repo is public: never write any of these values in a file here. If an email does not arrive, the reason is in Vercel → Logs.
Tests: `npm install`, then `npm test` (a fake mail server and a fake Supabase; nothing is sent).

## Fill-up form: price, litres and total are linked
Price per litre x litres = total. Enter any two and the third is calculated: price + total gives litres, litres + total gives price, litres + price gives total (2 decimals).
The two fields you touched most recently are kept; the remaining one is recalculated, and a hint says which. Clear a field and it stays empty while you type, then refills when you leave it.
The total is the amount before subsidy. Logic: `js/ui/fuel-fallback.js` (`bindFillLinks`).

## Editing and deleting entries
Log tab: tap a fill-up to open its details, with **Edit** and **Delete**. Edit reopens the fill-up form with that entry's values; Save updates it in place (and the same row in your Google Sheet). On phones you can also swipe a fill-up left to delete it; on wide screens the pencil and bin are on the row. **Undo** shows for 10 seconds after deleting. Edits follow the same rules as new entries.

## PDF report
One designed report per vehicle: net spend (with the subsidy share and cost per km), fuel bought, average efficiency, distance, a km/L chart per fill, the price-per-litre trend, three plain-language insights, and the full fills table. Tiny top-ups are drawn dashed and marked † because their km/L is unreliable; "~" marks an estimate from odometer readings. Code: `js/reports/pdf.js`.

## Fuel Log
The Log tab lists your fill-ups by month, newest first, with each month's cost. The **Filter** button narrows it by date/odometer text, full or partial, total cost and km/L, with a count of what is shown. **Select** lets you tick fill-ups (or all that are shown) and delete them at once. A fill-up takes two lines; where the list is 760 px or wider it takes one, with its buttons at the end. Code: `js/ui/views/log.js`, swiping `js/ui/swipe.js`, styles `.lg` and `.lr` in `css/components.css`.

## Home
One card with the average, its gauge (scaled to the vehicle's own best figure) and a line of the latest fill-ups; dragging across the line, or the arrow keys, puts one fill-up into the big number. Below it the part or service that is due next, and four figures. Code: `js/ui/views/home.js`, the line `js/ui/chart.js`. Screen tests: `tests/ui.test.mjs`.

## Calendar
The fill-up date and the Reports month use the app's own calendar (rounded card, green selected day). Arrow keys move between days, PageUp/PageDown change month, Enter picks, Esc closes. "Today" always means your local date. Code: `js/ui/calendar.js`.

## Subsidy switch
The fill-up form has a **Government subsidy applied?** switch. Off (default): no subsidy, just log the fuel.
On: a Subsidy amount field appears and the amount is deducted from the total in "Net payable" and in all cost totals and reports.

## Average km/L
Exact: km between full-tank fills / litres added since the previous full fill. Needs two full-tank fills.
Until then an **estimate** from odometer readings is shown with a "~": (new odometer - previous odometer) / litres of the previous refill; overall (last - first odometer) / litres of every refill except the last. The tank level is unknown for partial fills, so treat it as a guide. Exact figures replace it automatically.

## Motion and layout
Screens animate in when you change view (tab, sign-in, sign-out), not when the same screen refreshes. The gauge arc moves from its previous value to the new one. All animation is off when the device asks for reduced motion. The layout is mobile first and checked from 320 to 1440 px wide. See `render()` / `settle()` in `js/ui/render.js` and the "Motion" block at the end of `css/components.css`.

## Browser and device support
Tested: Chrome (desktop and phone/tablet emulation with touch, portrait and landscape, 320 to 3840 px) and WebKit (Safari's engine). Not tested: Firefox, real iPhone/Android hardware. Modern features (`color-mix`, `svh`, `<input type=month>`) have fallbacks. Text sizes are in rem, so they follow the text size set in the browser; text inside the gauge and chart is scaled with the drawing. The glass look was checked in Chromium at phone and laptop sizes, not yet on real phones.

## Notes
- Staying signed in: your Google profile and token are remembered in this browser, so reopening the app goes straight to your data. Google's token lasts about an hour; after that the app keeps working on your saved data and shows a **Reconnect** button (one tap). **Sign out** clears everything stored on the device.
- Account tab: a Google Sheet row with a **Sync now** button (spinner while syncing, then a status line); Theme (System / Light / Dark), saved on the device. Amounts are always in rupees.
- "Continue without sign-in" keeps data in the browser only (demo / offline).
- Cost = litres x price - subsidy. Cost per km is the cost of the fuel burned over the km it drove, measured between full tanks (electric: the battery % used), so the first tank and fuel not driven on yet are left out. On Home it needs an exact km/L; the PDF report falls back to an odometer estimate marked "~".

## Version history
See `change.md` for what changed in each version.
