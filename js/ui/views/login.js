/* Sign-in screen (css/auth.css): what Safri does on the left, the form on the right; on phones the form follows the headline. Email and password first (Sign in / Create account), then Google, then offline.
   S.av = which form is showing: in | up | forgot | reset | sent (confirm your email) | sentreset (check your email for the reset link) */
const LOGO='<img class="logo-s" src="img/safri-icon-192.png" alt="" width="32" height="32">';   /* the safri app icon (2.14.0) */
const G_ICON='<svg class="g-ico" viewBox="0 0 48 48" width="20" height="20" aria-hidden="true"><path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"/><path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"/><path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"/><path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"/></svg>';
const authIcon=(d)=>`<svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
const SHIELD='<path d="M12 3l7.5 2.8v5.4c0 4.6-3.1 8-7.5 9.8-4.4-1.8-7.5-5.2-7.5-9.8V5.8z"/><path d="M8.8 12l2.3 2.3 4.2-4.5"/>',SHEET='<rect x="4" y="3" width="16" height="18" rx="2.5"/><path d="M4 9h16M4 15h16M10 9v12"/>';
/* A sheet with one tab per plate, as in the owner's Drive. Made-up figures, the same ones as on the landing page */
const AUTH_DEMO=`<figure class="auth-demo" role="img" aria-label="Example of a Safri log: one tab per vehicle, its fill-ups, and when the next service is due">
  <div class="ad-tabs"><div class="on"><span>LEC-21-4471</span><b>11.8 <small>km/L</small></b></div><div><span>ICT-KL-209</span><b>6.4 <small>km/kWh</small></b></div></div>
  <div class="ad-body">
    <div class="ad-row"><span>22 Nov</span><span>29.1 L</span><b>Rs 7,656</b></div>
    <div class="ad-row"><span>16 Nov</span><span>29.6 L</span><b>Rs 7,788</b></div>
    <div class="ad-due"><span>Engine oil</span><b>Due in 753 km</b><i></i></div>
    <div class="ad-foot"><span>${authIcon(SHEET)}Saved to your Safri sheet</span><span>Example</span></div>
  </div></figure>`;
let authTabWas="";   /* the tab shown before this one, so the highlight can slide over from it (settle() in render.js moves it) */
function authField(id,name,label,type,auto,hint,extra=""){
  return `<label for="${id}">${label}</label>${type==="password"?`<div class="pw"><input id="${id}" name="${name}" type="password" autocomplete="${auto}" ${extra}><button type="button" class="ghost pw-t" data-act="showpw" data-for="${id}" aria-pressed="false" aria-label="Show password">Show</button></div>`
    :`<input id="${id}" name="${name}" type="${type}" autocomplete="${auto}" ${type==="text"||type==="email"?'autocapitalize="none" autocorrect="off" spellcheck="false"':""} ${extra}>`}${hint?`<div class="hint" id="${id}_h">${hint}</div>`:""}`;
}
const authSubmit=(text)=>`<button class="pri auth-go" type="submit">${text}</button>`;
function authForms(av){
  const err=`<div class="err" role="alert" id="a_err"></div>`;
  if(av==="in")return `<form class="auth-form" data-form="in" novalidate>${authField("a_e","email","Email","email","email","")}${authField("a_p","password","Password","password","current-password","")}${err}${authSubmit("Sign in")}
    <button type="button" class="linkbtn" data-av="forgot">Forgot your password?</button></form>`;
  if(av==="up")return `<form class="auth-form" data-form="up" novalidate>${authField("a_n","name","Your name","text","name","")}${authField("a_e","email","Email","email","email","We send a link to verify this address")}${authField("a_p","password","Password","password","new-password","At least 8 characters")}${err}${authSubmit("Create account")}
    <p class="auth-note">By creating an account you agree to the <a href="terms.html">Terms of Service</a> and <a href="privacy.html">Privacy Policy</a>.</p></form>`;
  if(av==="forgot")return `<form class="auth-form" data-form="forgot" novalidate><h2 class="auth-h">Reset your password</h2><p class="auth-note">Enter the email you signed up with. We email you a link to choose a new password.</p>${authField("a_e","email","Email","email","email","")}${err}${authSubmit("Send reset link")}
    <button type="button" class="linkbtn" data-av="in">Back to sign in</button></form>`;
  if(av==="reset")return `<form class="auth-form" data-form="reset" novalidate><h2 class="auth-h">Choose a password</h2><p class="auth-note">${S.rec&&S.rec.type==="signup"?"Your email is verified. Choose the password":"Choose a new password"} for your Safri account${S.rec&&S.rec.email?` <b>${esc(S.rec.email)}</b>`:""}.</p>${authField("a_p","password","New password","password","new-password","At least 8 characters")}${authField("a_c","confirm","Confirm new password","password","new-password","")}${err}${authSubmit("Save and sign in")}
    <button type="button" class="linkbtn" data-av="in">Back to sign in</button></form>`;
  if(av==="sent")return `<div class="auth-msg" role="status"><h2 class="auth-h">Verify your email</h2><p>We sent a link to <b>${esc(S.ainfo||"your email")}</b>. ${Platform.native?"Open it, click <b>Verify Email</b>, choose your password once more if asked, then sign in here.":"Open it in this browser and click <b>Verify Email</b> to finish."} It can take a few minutes; look in spam too.</p><button class="pri auth-go" type="button" data-av="in">Back to sign in</button></div>`;
  if(av==="sentreset")return `<div class="auth-msg" role="status"><h2 class="auth-h">Check your email</h2><p>If an account matches, we sent a link to choose a new password. It can take a few minutes; look in spam too.</p><button class="pri auth-go" type="button" data-av="in">Back to sign in</button></div>`;
  return "";
}
function viewLogin(){
  const g=Auth.configured(),acc=Account.ok(),busy=S.busy;
  const av=acc?(S.av||"in"):"";
  const main=av==="in"||av==="up";
  const at=k=>k==="up"?"100%":"0%",from=at(authTabWas||av);authTabWas=main?av:"";
  const tabs=main?`<div class="auth-tabs" role="group" aria-label="Sign in or create an account"><i class="auth-lens" style="--x:${from}" data-prop="--x" data-to="${at(av)}" aria-hidden="true"></i><button type="button" data-av="in" aria-pressed="${av==="in"}">Sign in</button><button type="button" data-av="up" aria-pressed="${av==="up"}">Create account</button></div>`:"";
  const alt=!acc||main?`${acc?`<div class="or" aria-hidden="true"><span>or</span></div>`:""}<div class="auth-cta alt">
      ${Platform.google?`<button class="auth-google" data-act="signin" ${g&&!busy?"":"disabled"} ${busy?'aria-busy="true"':""}>${busy?'<span class="spin" aria-hidden="true"></span>Signing in…':G_ICON+"Sign in with Google"}</button>`:""}
      <button class="auth-local" data-act="local" ${busy?"disabled":""}>Continue without sign-in</button></div>`:"";
  return `<section class="auth"><div class="auth-in">
  <header class="auth-intro">
    <div class="auth-brand">${LOGO}<span class="wordmark">safri</span></div>
    <h1>Every ride, every kilometre.</h1>
    <p>Track fuel, EV charging, and service costs per vehicle&nbsp;— exported as monthly reports.</p>
  </header>
  <div class="auth-card">
    ${S.sync?`<p class="auth-note err" role="alert">${esc(S.sync)}</p>`:""}
    ${tabs}${authForms(av)}${alt}
    ${g?"":`<p class="auth-note">Setup needed: add your Google client ID in js/config.js (see README).</p>`}
    ${!acc||main?`<p class="auth-note legal">By continuing you agree to the <a href="terms.html">Terms of Service</a> and <a href="privacy.html">Privacy Policy</a>.</p>`:""}
  </div>
  ${Platform.google?AUTH_DEMO:""}
  ${!Platform.google?`<p class="auth-trust">${authIcon(SHIELD)}<span><b>Your records stay on your phone, never on our servers.</b> Download a backup from Account to keep a copy.</span></p>`:g?`<p class="auth-trust">${authIcon(SHIELD)}<span><b>Your records stay in your own Google Drive, never on our servers.</b> Safri can only see the sheet it creates.</span></p>`:""}
  </div></section>`;
}
