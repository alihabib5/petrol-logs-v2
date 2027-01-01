/* Bootstrap: resume the previous session. A remembered Google user goes straight to their saved data; syncing happens afterwards. */
{const t=new URLSearchParams(location.search).get("tab");if(TABS.some(x=>x[0]===t))S.tab=t}  /* ?tab=svc opens a tab directly (old portal.html links) */
/* ?add=1 (the installed app's "Add fill-up" shortcut) opens the new fill-up form as soon as the saved data is on screen */
let quickAdd=new URLSearchParams(location.search).get("add")==="1";
function openQuickAdd(){
  if(!quickAdd||!Auth.mode||!S.vid)return;
  quickAdd=false;S.tab="home";try{history.replaceState(null,"",location.pathname)}catch(e){}
  logForm();
}
(async()=>{
  Account.dropOldSignup();
  const link=Account.readHash();                                    /* an email link: Verify Email (new account) or forgotten password */
  const who=(kv.get({account:"petrol-acct",google:"petrol-user"}[localStorage.getItem("petrol-mode")])||{}),now=who.email||who.user&&who.user.email;
  if(link&&(!now||await ask({title:"Open this email link?",text:"You are signed in as "+now+". Opening the link leaves that account.",yes:"Open the link",no:"Stay signed in"}))){
    try{
      if(await Account.followLink(link)){await afterAccountSignIn();return}
      Auth.mode=null;S.av="reset";render();return;
    }
    catch(e){S.sync=e.message;if(now)oops(e.message)}               /* signed in: there is no sign-in screen to show it on */
  }
  const m=localStorage.getItem("petrol-mode");
  if(m==="local"){Auth.mode="local";DB.load();await refresh();openQuickAdd()}
  else if(m==="google"&&Auth.configured()){
    if(Auth.restore()){
      DB.load();await refresh();openQuickAdd();                     /* show saved data immediately */
      try{if(Auth.needsReconnect)await Auth.request(true);Track.ping();await SyncService.pull()}  /* quiet renewal; a failure just leaves the Reconnect banner. Track: daily sign-in record */
      catch(e){if(!Auth.token)Auth.needsReconnect=true}
    }else{                                                          /* sessions saved before this version: show sign-in, try the old silent path */
      await refresh();
      try{await Auth.signIn(true);Track.ping();DB.load();await SyncService.pull()}catch(e){Auth.mode=null;S.sync=""}
    }
  }
  else if(m==="account"&&Account.restore()){
    DB.load();await refresh();openQuickAdd();
    const st=await Account.renew();                                   /* a lost connection never signs anyone out */
    if(st==="expired"){Auth.signOut();S.sync="Your session ended. Please sign in again."}
    else if(Auth.synced()){try{if(Auth.needsReconnect)await Auth.request(true);await SyncService.pull()}catch(e){if(!Auth.token)Auth.needsReconnect=true}}
  }
  await refresh();rideAuto();
})();

/* Offline queue: upload waiting fill-ups as soon as the connection is back, or the app is opened again */
addEventListener("online",()=>Outbox.auto());
document.addEventListener("visibilitychange",()=>{if(!document.hidden)Outbox.auto()});
