// Builds www/ (what the app carries) from the website's own files, so there is one Safri, not two.
// Stops with an error when a line it must take out of app.html is missing: a later edit can then never ship the web sign-in by accident.
import { cpSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";

const MOBILE = join(dirname(fileURLToPath(import.meta.url)), ".."), SITE = join(MOBILE, "..");
const LOCAL_SCRIPT = /<script src="(js\/[^"]+)"><\/script>\n/g;
/* Only these places can be reached from the app's pages */
/* capacitor: is the iPhone app's own address for these same files */
const CSP = ["default-src 'self' capacitor:", "script-src 'self' capacitor:", "style-src 'self' capacitor: 'unsafe-inline'", "img-src 'self' capacitor: data: blob: https://*.googleusercontent.com", "font-src 'self' capacitor:",
  "connect-src 'self' capacitor: https://safri.vercel.app https://ffzaaamamplyiiywuwiq.supabase.co https://*.googleapis.com", "object-src 'none'", "base-uri 'self'", "form-action 'none'"].join("; ");

/* Capacitor also carries stand-ins for a plain browser (cookies, IndexedDB, permission prompts). The app never uses them, so they are left out */
const noBrowserStandIns = {
  name: "no-browser-stand-ins",
  setup(b) {
    b.onResolve({ filter: /^\.\/web$/ }, () => ({ path: "web", namespace: "none" }));
    b.onLoad({ filter: /.*/, namespace: "none" }, () => ({ contents: "export {}", loader: "js" }));
    b.onLoad({ filter: /@capacitor[\\/]core[\\/]dist[\\/]index\.js$/ }, ({ path }) => {
      const code = readFileSync(path, "utf8"), found = /^const (CapacitorCookies|CapacitorHttp) = registerPlugin\(/gm;
      if (code.match(found)?.length !== 2) throw new Error("Capacitor changed. Check noBrowserStandIns in mobile/scripts/build-web.mjs.");
      return { contents: code.replace(found, "const $1 = /*#__PURE__*/ registerPlugin("), loader: "js" };
    });
  },
};

const cut = (html, what, re) => {
  if (!re.test(html)) throw new Error(`app.html: cannot find ${what}. Update mobile/scripts/build-web.mjs.`);
  return html.replace(re, "");
};

export function makePage(source) {
  let html = source.replace(/\r\n/g, "\n");
  const scripts = [...html.matchAll(LOCAL_SCRIPT)].map((m) => m[1]);
  html = cut(html, "the Google script", /<script src="https:\/\/accounts\.google\.com[^\n]*\n/);
  html = cut(html, "the manifest", /<link rel="manifest"[^\n]*\n/);
  html = cut(html, "the service worker", /<script>if\("serviceWorker"[^\n]*\n/);
  html = html.replace(LOCAL_SCRIPT, "").replace(/<!--[\s\S]*?-->\n?/g, "");
  html = html.replace('<meta charset="utf-8">', `<meta charset="utf-8">\n<meta http-equiv="Content-Security-Policy" content="${CSP}">`).replace("</body>", '<script src="js/native.js"></script>\n</body>');
  const outside = html.match(/<script(?![^>]*src="js\/native\.js")[^>]*>|(?:src|href)="(?:https?:)?\/\/[^"]*"/);
  if (outside) throw new Error("app.html loads something the app must not: " + outside[0]);
  if (!scripts.includes("js/core/platform.js") || scripts.at(-1) !== "js/main.js") throw new Error("app.html: the script list changed. Check mobile/scripts/build-web.mjs.");
  return { html, scripts };
}

export async function buildWeb(out = join(MOBILE, "www")) {
  const { html, scripts } = makePage(readFileSync(join(SITE, "app.html"), "utf8"));
  rmSync(out, { recursive: true, force: true });
  mkdirSync(join(out, "js"), { recursive: true });
  mkdirSync(join(out, "vendor"));
  for (const f of ["css", "fonts", "img", "privacy.html", "terms.html", "delete-account.html"]) cpSync(join(SITE, f), join(out, f), { recursive: true });
  /* older Android web views do not know the space around the camera and the gesture bar; Capacitor gives it in these variables */
  for (const f of readdirSync(join(out, "css"))) {
    const css = readFileSync(join(out, "css", f), "utf8");
    writeFileSync(join(out, "css", f), css.replace(/env\((safe-area-inset-\w+),\s*0px\)/g, "var(--$1,env($1,0px))"));
  }
  writeFileSync(join(out, "index.html"), html);
  writeFileSync(join(out, "js/app.js"), scripts.map((f) => `/* ${f} */\n${readFileSync(join(SITE, f), "utf8")}\n`).join(""));
  cpSync(join(MOBILE, "node_modules/xlsx/dist/xlsx.full.min.js"), join(out, "vendor/xlsx.full.min.js"));
  cpSync(join(MOBILE, "node_modules/jspdf/dist/jspdf.umd.min.js"), join(out, "vendor/jspdf.umd.min.js"));
  await build({ entryPoints: [join(MOBILE, "src/native.js")], bundle: true, minify: true, format: "iife", target: ["chrome100", "safari16"], plugins: [noBrowserStandIns], outfile: join(out, "js/native.js"), logLevel: "warning" });
  return scripts.length;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) console.log(`www/ is ready: ${await buildWeb()} app scripts joined`);
