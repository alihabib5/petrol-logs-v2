/* Account sign-in handlers and the "Connect your Google Sheet" tutorial (2.20.0) */
function setBusy(btn,on){btn.disabled=on;on?btn.setAttribute("aria-busy","true"):btn.removeAttribute("aria-busy")}
async function submitAuth(f){
  const kind=f.dataset.form,btn=f.querySelector("button[type=submit]"),err=f.querySelector(".err");
  const v=n=>f.elements[n]?f.elements[n].value:"";
  err.textContent="";setBusy(btn,true);
  try{
    if(kind==="in"){await Account.login(v("email"),v("password"));await afterAccountSignIn()}
    else if(kind==="up"){
      const r=await Account.signup({name:v("name"),email:v("email"),password:v("password")});
      S.av="sent";S.ainfo=r.email;S.sync="";render();return;
    }
    else if(kind==="forgot"){await Account.forgot(v("email"));S.av="sentreset";render();return}
    else if(kind==="reset"){await Account.finishReset(v("password"),v("confirm"));await afterAccountSignIn()}
  }catch(e){err.textContent=e.message;setBusy(btn,false);const bad=f.querySelector("input");if(bad&&!f.querySelector("input:focus"))bad.focus()}
}
async function afterAccountSignIn(){
  S.av="in";S.vid=null;S.sync="";S.tab="home";DB.load();await refresh();
  if(Platform.google&&!Auth.glink&&!kv.get("petrol-tut:"+Auth.user.sub)){kv.set("petrol-tut:"+Auth.user.sub,1);openTutorial(0)}   /* first time: walk them through connecting a sheet */
}

/* Home banner for an account that has not connected a Google Sheet yet */
function connectBanner(){
  if(!Platform.google||Auth.mode!=="account"||Auth.glink||S.tab!=="home")return"";
  return `<div class="pend" role="status"><div><b>Your records are only on this device</b><small>Connect a Google Sheet to keep a safe copy and use them on other devices.</small></div><button class="ghost" data-act="opentut">Set up</button></div>`;
}

/* The tutorial: 0 why, 1 Google account, 2 connect, 3 working, 4 done */
const TUT_STEPS=5;
function tutDots(n){return `<div class="tut-dots" role="img" aria-label="Step ${Math.min(n+1,4)} of 4">${[0,1,2,3].map(i=>`<i class="${i<=Math.min(n,3)?"on":""}"></i>`).join("")}</div>`}
function renderTut(){
  const n=S.tut,top=(t)=>`${tutDots(n)}<h1>${t}</h1>`;
  const nav=(back,next,nextAct,nextLabel)=>`<div class="two" style="margin-top:16px">${back?`<button data-act="tut-back">Back</button>`:`<button data-act="close">Do this later</button>`}<button class="pri" data-act="${nextAct}">${nextLabel}</button></div>`;
  let h="";
  if(n===0)h=top("Keep your records safe")+`<div class="tut"><p>Right now your fill-ups and services are saved <b>only on this device</b>. If you ${Platform.native?"remove the app":"clear your browser"} or lose the phone, they are gone.</p>
    <p>A <b>Google Sheet</b> in your own Google Drive fixes that:</p><ul><li>Safri keeps a copy of everything there, automatically.</li><li>You can open it in Google Sheets, or download it as an Excel file.</li><li>You see the same records on every phone and computer.</li></ul>
    <p class="hint">It takes about two minutes and needs a Google account (a Gmail address). Safri can only open the one sheet it creates, nothing else in your Drive.</p></div>`+nav(false,true,"tut-next","Next");
  if(n===1)h=top("You need a Google account")+`<div class="tut"><p>Already use Gmail, YouTube or an Android phone? You have one. Tap <b>Next</b>.</p>
    <p>If not, create one free: <a href="https://accounts.google.com/signup" target="_blank" rel="noopener">accounts.google.com/signup</a> (opens ${Platform.native?"your browser":"in a new tab"}). Come back here when it is done.</p>
    <p class="hint">Your Safri email and password stay separate from your Google account. Google never sees your Safri password, and Safri never sees your Google password.</p></div>`+nav(true,true,"tut-next","Next");
  if(n===2)h=top("Connect Google")+`<div class="tut"><p>Tap <b>Connect Google</b> below. Then:</p><ol><li>A small Google window opens. <b>Choose your Google account.</b></li>
    <li>Google asks if Safri may use “the specific Google Drive files you use with this app”. Tap <b>Continue</b> or <b>Allow</b>.</li>
    <li>If Google warns that the app is not verified, tap <b>Advanced</b>, then <b>Go to Safri</b>.</li>
    <li>Safri creates a sheet called <b>Safri</b> in your Drive and copies your records into it.</li></ol>
    <p class="hint">${Platform.native?"If nothing opens, check your internet connection and try again.":"If the window does not open, allow pop-ups for this site and try again."}</p><div class="err" id="ferr" role="alert">${esc(S.tutErr||"")}</div></div>`+nav(true,true,"tut-connect",S.tutErr?"Try again":"Connect Google");
  if(n===3)h=top("Connecting…")+`<div class="tut" role="status" aria-live="polite"><p><span class="spin" aria-hidden="true"></span> Setting up your sheet and copying your records. This can take a little while. Please keep this page open.</p></div>`;
  if(n===4)h=top("You are connected")+`<div class="tut"><p>Your sheet <b>Safri</b> is in your Google Drive${Auth.glink&&Auth.glink.includes("@")?" (<b>"+esc(Auth.glink)+"</b>)":""}.</p>
    ${Gs.id?`<p><a class="lnk" href="https://docs.google.com/spreadsheets/d/${Gs.id}" target="_blank" rel="noopener">Open my Google Sheet</a></p>`:""}
    <p><b>Good to know</b></p><ul><li><b>Excel:</b> in Google Sheets choose File → Download → Microsoft Excel (.xlsx).</li>
    <li><b>Another phone or computer:</b> sign in with your Safri email and password, then Account → Google Sheet → Connect with the same Google account. Your records appear.</li>
    <li><b>Editing:</b> change records in Safri, not in the sheet. Do not rename the tabs or remove the first two rows.</li>
    <li><b>Offline:</b> entries made without signal wait on your phone and upload when you are back online.</li></ul></div>
    <div class="two" style="margin-top:16px"><span></span><button class="pri" data-act="close">Done</button></div>`;
  sheet(h);
}
function openTutorial(n=0){S.tut=n;S.tutErr="";renderTut()}

/* Connect Google to an account: sign in to Google, read the sheet, then add whatever this device has that the sheet lacks (nothing is lost, nothing duplicated) */
async function connectSheet(){
  S.tutErr="";S.tut=3;renderTut();
  const snap=BackupService.make();
  try{
    await Auth.linkGoogle();
    await SyncService.pull();
    await BackupService.apply(BackupService.plan(snap));
    S.sync="";S.tut=4;renderTut();await refresh();
  }catch(e){
    DB.v=snap.vehicles;DB.l=snap.logs;DB.s=snap.services;DB.r=snap.rides;DB.save();       /* put this device's records back as they were */
    Auth.unlinkGoogle();S.tutErr=e.message||"Could not connect. Try again.";S.tut=2;renderTut();refresh();
  }
}
async function disconnectSheet(){
  if(!await ask({title:"Disconnect the Google Sheet?",text:"Your records stay in the sheet and on this device. You can connect again any time.",yes:"Disconnect",danger:true}))return;
  Auth.unlinkGoogle();S.sync="";await refresh();
}
