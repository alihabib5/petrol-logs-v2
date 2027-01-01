/* Safri service worker: lets the app open with no signal.
   - App files and fonts/libraries: served from cache, refreshed in the background.
   - Pages: network first, cache when offline.
   - Google sign-in, Sheets, Drive and Supabase calls are never touched. */
const CACHE = "safri-v20";
const SHELL = [
  "/app", "/index.html", "/app.html", "/manifest.webmanifest",
  "/css/fonts.css", "/fonts/lexend-latin.woff2", "/css/scale.css", "/css/tokens.css", "/css/base.css", "/css/components.css", "/css/dashboard.css", "/css/rides.css", "/css/glass.css", "/css/auth.css", "/css/landing.css",
  "/img/safri-icon-192.png", "/img/safri-icon-512.png", "/img/favicon-64.png", "/img/apple-touch-icon.png",
  "/js/config.js", "/js/core/platform.js", "/js/core/prefs.js", "/js/core/storage.js", "/js/core/auth.js", "/js/core/account.js", "/js/ui/connect.js", "/js/core/track.js", "/js/core/sheets-api.js", "/js/core/receipts.js",
  "/js/services/vehicle.service.js", "/js/services/fuel-log.service.js", "/js/services/service-log.service.js", "/js/services/reminder.service.js", "/js/services/ride.service.js", "/js/services/ride-demo.js",
  "/js/services/outbox.js", "/js/services/sync.service.js", "/js/services/analytics.service.js", "/js/services/report.service.js", "/js/services/backup.service.js", "/js/ui/backup.js",
  "/js/gateway.js", "/js/ui/state.js", "/js/ui/calendar.js", "/js/ui/components.js", "/js/ui/chart.js", "/js/ui/swipe.js", "/js/ui/service-form.js",
  "/js/ui/views/home.js", "/js/ui/views/log.js", "/js/ui/views/service.js", "/js/ui/views/reports.js",
  "/js/ui/views/vehicles.js", "/js/ui/views/rides.js", "/js/ui/views/account.js", "/js/ui/views/login.js",
  "/js/ui/glass.js", "/js/ui/render.js", "/js/ui/errors.js", "/js/ui/sheet.js", "/js/ui/fuel-fallback.js", "/js/ui/forms.js", "/js/ui/events.js", "/js/ui/rides.js",
  "/js/reports/pdf.js", "/js/reports/export.js", "/js/main.js",
  "https://cdnjs.cloudflare.com/ajax/libs/xlsx/0.18.5/xlsx.full.min.js",
  "https://cdnjs.cloudflare.com/ajax/libs/jspdf/2.5.1/jspdf.umd.min.js"
];
const CDN = ["cdnjs.cloudflare.com"];

self.addEventListener("install", e => {
  /* One missing file must not block install, so add them one by one. */
  e.waitUntil(caches.open(CACHE).then(c => Promise.all(SHELL.map(u => c.add(u).catch(() => {})))).then(() => self.skipWaiting()));
});

self.addEventListener("activate", e => {
  e.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});

async function staleWhileRevalidate(req) {
  const cache = await caches.open(CACHE);
  const hit = await cache.match(req);
  const fresh = fetch(req).then(res => { if (res && (res.ok || res.type === "opaque")) cache.put(req, res.clone()); return res; }).catch(() => hit);
  return hit || fresh;
}

async function networkFirst(req) {
  const cache = await caches.open(CACHE);
  try {
    const res = await fetch(req);
    if (res.ok) cache.put(req, res.clone());
    return res;
  } catch (err) {
    return (await cache.match(req)) || (await cache.match("/app")) || Response.error();
  }
}

self.addEventListener("fetch", e => {
  const req = e.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin === location.origin) {
    if (url.pathname === "/sw.js") return;
    e.respondWith(req.mode === "navigate" ? networkFirst(req) : staleWhileRevalidate(req));
  } else if (CDN.includes(url.hostname)) {
    e.respondWith(staleWhileRevalidate(req));
  }
  /* everything else (Google, Supabase) goes straight to the network */
});
