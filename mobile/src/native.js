/* Starts before the app's own scripts: loads the tokens, puts records back if the phone cleared them, then adds js/app.js to the page. */
import { Capacitor, registerPlugin, SystemBars, SystemBarsStyle } from "@capacitor/core";
import { App } from "@capacitor/app";
import { Directory, Encoding, Filesystem } from "@capacitor/filesystem";
import { Share } from "@capacitor/share";
import { createVault } from "./vault.js";
import { createSecrets, isSecret } from "./secrets.js";
import { createGoogle } from "./google.js";
import { createIphoneGoogle } from "./google-iphone.js";

const Safri = registerPlugin("Safri"), SHARED = "shared";
const IPHONE = Capacitor.getPlatform() === "ios";
const RECORDS = IPHONE ? Directory.LibraryNoCloud : Directory.Data;      // private files that are not copied to a cloud backup
const report = (what) => (e) => console.error(what, e?.message || e);

const secrets = createSecrets({ load: async () => (await Safri.loadSecrets()).json, save: (json) => Safri.saveSecrets({ json }), onError: report("Sign-in could not be stored:") });
const vault = createVault({
  storage: localStorage, onError: report("Records could not be copied to a file:"),
  read: async (path) => (await Filesystem.readFile({ path, directory: RECORDS, encoding: Encoding.UTF8 })).data,
  write: (path, data) => Filesystem.writeFile({ path, data, directory: RECORDS, encoding: Encoding.UTF8 }),
});
/* From Google Cloud, type iOS, bundle app.vercel.safri. Public, not a secret. Empty: the iPhone app does not offer Google */
const IPHONE_CLIENT_ID = "488491697813-2b5pbf3ovm08ka8qbltstv2j51ni0i6e.apps.googleusercontent.com";
const web = (...a) => fetch(...a);
const google = createGoogle({ plugin: IPHONE ? createIphoneGoogle({ clientId: IPHONE_CLIENT_ID, open: (o) => Safri.googlePage(o), fetch: web, secrets }) : Safri, fetch: web });

const base64 = (blob) => new Promise((res, rej) => {
  const r = new FileReader();
  r.onload = () => res(String(r.result).split(",")[1] || "");
  r.onerror = () => rej(new Error("The file could not be prepared. Try again."));
  r.readAsDataURL(blob);
});
/* A backup opens the phone's "Save to" screen; a report opens the share sheet. False: the person closed it */
async function saveFile(name, blob, keep) {
  const data = await base64(blob), safe = name.replace(/[\\/:*?"<>|]/g, "-");
  if (keep) return (await Safri.saveDocument({ name: safe, mime: blob.type.split(";")[0], data })).saved;
  const { uri } = await Filesystem.writeFile({ path: SHARED + "/" + safe, data, directory: Directory.Cache, recursive: true });
  try { await Share.share({ title: safe, files: [uri] }); return true; }
  catch (e) { if (/cancell?ed/i.test(e.message)) return false; throw new Error("The file could not be shared. Try again."); }
}

window.SafriNative = {
  google: !IPHONE || !!IPHONE_CLIENT_ID,
  secrets, isSecret, saveFile,
  googleToken: (o) => google.token(o),
  googleRevoke: (t) => google.revoke(t),
  /* after an account is deleted: wait until nothing of it is left in a file */
  async forget() { await vault.flush(); await secrets.settled(); },
};

/* every change to web storage is copied */
for (const [name, removed] of [["setItem", false], ["removeItem", true]]) {
  const original = Storage.prototype[name];
  Storage.prototype[name] = function (k, ...rest) { original.call(this, k, ...rest); if (this === localStorage) vault.touch(String(k), removed); };
}

/* light clock and battery icons over green or dark pages, dark ones over light pages */
let style = "";
function paintBars() {
  const root = document.documentElement, app = document.querySelector("#app"), theme = root.dataset.theme;
  const dark = theme ? theme === "dark" : matchMedia("(prefers-color-scheme:dark)").matches;
  const next = dark || app.classList.contains("landing") || document.querySelector(".hd.dark") ? SystemBarsStyle.Dark : SystemBarsStyle.Light;
  if (next !== style) { style = next; SystemBars.setStyle({ style }).catch(report("Status bar:")); }
}

async function start() {
  await secrets.open();
  await vault.restore().catch(report("Records could not be checked:"));
  Filesystem.rmdir({ path: SHARED, directory: Directory.Cache, recursive: true }).catch(() => {});          // reports shared last time; missing is fine
  App.addListener("backButton", () => { if (!window.goBack?.()) App.minimizeApp(); });                     // Android only
  App.addListener("pause", () => vault.flush());
  new MutationObserver(paintBars).observe(document.documentElement, { subtree: true, childList: true, attributes: true, attributeFilter: ["class", "data-theme"] });
  matchMedia("(prefers-color-scheme:dark)").addEventListener("change", paintBars);
  document.body.append(Object.assign(document.createElement("script"), { src: "js/app.js" }));
}
start();
