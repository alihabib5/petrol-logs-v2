/* Sign-in screen: one plain centred card. Email and password first (Sign in / Create account), then Google, then offline.
   S.av = which form is showing: in | up | forgot | reset | sent (confirm your email) | sentreset (check your email for the reset link) */
const LOGO='<img class="logo-s" src="img/safri-icon-192.png" alt="" width="32" height="32">';   /* the safri app icon (2.14.0) */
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
  if(av==="forgot")return `<form class="auth-form" data-form="forgot" novalidate><h2 class="auth-h">Reset your password</h2><p class="auth-note" style="margin-top:0">Enter the email you signed up with. We email you a link to choose a new password.</p>${authField("a_e","email","Email","email","email","")}${err}${authSubmit("Send reset link")}
    <button type="button" class="linkbtn" data-av="in">Back to sign in</button></form>`;
  if(av==="reset")return `<form class="auth-form" data-form="reset" novalidate><h2 class="auth-h">Choose a password</h2><p class="auth-note" style="margin-top:0">${S.rec&&S.rec.type==="signup"?"Your email is verified. Choose the password":"Choose a new password"} for your Safri account${S.rec&&S.rec.email?` <b>${esc(S.rec.email)}</b>`:""}.</p>${authField("a_p","password","New password","password","new-password","At least 8 characters")}${authField("a_c","confirm","Confirm new password","password","new-password","")}${err}${authSubmit("Save and sign in")}
    <button type="button" class="linkbtn" data-av="in">Back to sign in</button></form>`;
  if(av==="sent")return `<div class="auth-msg" role="status"><h2 class="auth-h">Verify your email</h2><p>We sent a link to <b>${esc(S.ainfo||"your email")}</b>. Open it in this browser and click <b>Verify Email</b> to finish. It can take a few minutes; look in spam too.</p><button class="pri auth-go" type="button" data-av="in">Back to sign in</button></div>`;
  if(av==="sentreset")return `<div class="auth-msg" role="status"><h2 class="auth-h">Check your email</h2><p>If an account matches, we sent a link to choose a new password. It can take a few minutes; look in spam too.</p><button class="pri auth-go" type="button" data-av="in">Back to sign in</button></div>`;
  return "";
}
function viewLogin(){
  const g=Auth.configured(),acc=Account.ok(),busy=S.busy;
  const av=acc?(S.av||"in"):"";
  const main=av==="in"||av==="up";
  const tabs=main?`<div class="seg auth-tabs" role="group" aria-label="Sign in or create an account"><button type="button" data-av="in" aria-pressed="${av==="in"}">Sign in</button><button type="button" data-av="up" aria-pressed="${av==="up"}">Create account</button></div>`:"";
  const alt=!acc||main?`${acc?`<div class="or" aria-hidden="true"><span>or</span></div>`:""}<div class="auth-cta alt">
      <button class="${acc?"ghost":"pri"}" data-act="signin" ${g&&!busy?"":"disabled"} ${busy?'aria-busy="true"':""}>${busy?'<span class="spin" aria-hidden="true"></span>Signing in…':"Sign in with Google"}</button>
      <button class="ghost" data-act="local" ${busy?"disabled":""}>Continue without sign-in</button></div>`:"";
  return `<section class="auth"><div class="auth-card">
    <div class="auth-brand">${LOGO}<span class="wordmark">safri</span></div>
    <h1>Every ride, every kilometre.</h1>
    ${S.sync?`<p class="auth-note err" role="alert">${esc(S.sync)}</p>`:""}
    ${av==="in"||!acc?`<p>Track fuel or charging, services and what every kilometre costs, with monthly reports. Petrol, diesel or electric.</p>`:""}
    ${tabs}${authForms(av)}${alt}
    <p class="auth-note">${g?"Your records stay in your own Google Drive, never on our servers. Safri can only see the sheet it creates.":"Setup needed: add your Google client ID in js/config.js (see README)."}</p>
    ${!acc||main?`<p class="auth-note">By continuing you agree to the <a href="terms.html">Terms of Service</a> and <a href="privacy.html">Privacy Policy</a>.</p>`:""}
  </div></section>`;
}
