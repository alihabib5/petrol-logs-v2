/* account view */
function viewAccount(){
  const g=Auth.mode==="google"||Auth.mode==="account",a=Auth.mode==="account",sy=Auth.synced(),u=Auth.user||{};
  const th=Prefs.d.theme;
  const veh=S.vehicles.map(v=>{const l=FuelLogService.list(v.id),s=ServiceLogService.list(v.id);
    return`<div class="pt-tr pt-vr" role="row"><span role="cell"><b>${esc(v.plate)}</b></span><span role="cell">${esc(v.name)} · ${vTypeName(v)}</span><span role="cell" class="num r" data-l="${UL(v).Fill}s">${l.length}</span><span role="cell" class="num r" data-l="Services">${s.length}</span><span role="cell" class="num" data-l="Last service">${s[0]?fmtDate(s[0].date):"–"}</span><span role="cell" class="num r" data-l="Service spend">${money(s.reduce((a,x)=>a+(x.total||0),0))}</span></div>`}).join("");
  const vehicles=S.vehicles.length?`<h2>Vehicles</h2><div class="card pt-table" role="table" aria-label="Vehicles"><div class="pt-tr pt-vr pt-th" role="row"><span role="columnheader">Plate</span><span role="columnheader">Name</span><span role="columnheader" class="r">Fills / charges</span><span role="columnheader" class="r">Services</span><span role="columnheader">Last service</span><span role="columnheader" class="r">Service spend</span></div>${veh}</div>`:"";
  const manage=!S.vehicles.length?"":`<div class="btns phone"><button class="ghost" data-t="cars">Manage vehicles</button></div>`;   /* the sidebar has its own Vehicles entry */
  return subTop("Account",true)+`<div class="card"><div class="row" style="padding-top:0"><div style="display:flex;gap:16px;align-items:center">${u.picture?`<img src="${esc(u.picture)}" alt="" width="44" height="44" style="border-radius:50%" referrerpolicy="no-referrer">`:""}<div><div class="t">${g?esc(u.name||(a?"Safri account":"Google account")):"Offline mode"}</div><div class="s">${a?esc(u.email||""):g?esc(u.email||""):"Not signed in"}</div></div></div><span class="pill ${sy?"":"na"}">${sy?"Google Sheet":"This device only"}</span></div>
  <div class="btns">${sy&&Gs.id?`<a class="lnk" href="https://docs.google.com/spreadsheets/d/${Gs.id}" target="_blank" rel="noopener">Open my Google Sheet</a>`:""}<button class="ghost" data-act="signout">${g?"Sign out":"Back to sign-in"}</button></div>
  ${sy&&Gs.id?inlineSync():`<div class="err" style="color:var(--mute)">${esc(S.sync||"")}</div>`}</div>
  ${a&&Platform.google?connectCard():""}
  ${vehicles}${manage}
  ${g&&Account.ok()?`<h2>Service emails</h2><div class="card"><div class="sw" style="margin-top:0"><label id="mail_l" for="mail">Email me when a service is due</label><input id="mail" type="checkbox" role="switch" aria-labelledby="mail_l" ${Prefs.d.mail!==false?"checked":""}></div>
  <div class="s" style="color:var(--mute);font-size:var(--text-caption);margin-top:8px">Sent to ${esc(u.email||"your address")} when a fuel log saved on this device reaches the service km.</div></div>`:""}
  <h2>Backup</h2><div class="card"><p class="s" style="margin:0 0 16px;color:var(--mute);font-size:var(--text-caption)">One file with all your vehicles, fill-ups and services. Keep it somewhere safe, or use it to move to another device. Restoring only adds, so nothing you have is replaced. Receipt photos stay in your Drive; the file keeps their links.</p>
  <div class="btns"><button class="ghost" data-act="backup">Download backup</button><button class="ghost" data-act="restorepick">Restore from backup</button></div><input id="rs_f" type="file" accept=".json,application/json" hidden aria-label="Choose a Safri backup file"></div>
  <h2>About</h2><div class="card"><a class="row lnkrow" href="privacy.html"><span class="t">Privacy Policy</span><span class="s" aria-hidden="true">›</span></a><a class="row lnkrow" href="terms.html"><span class="t">Terms of Service</span><span class="s" aria-hidden="true">›</span></a></div>
  <h2>Appearance</h2><div class="card"><label style="margin-top:0">Theme</label>
  <div class="seg" role="group" aria-label="Theme">${[["system","System"],["light","Light"],["dark","Dark"]].map(([k,l])=>`<button data-theme="${k}" aria-pressed="${th===k}">${l}</button>`).join("")}</div>
  <label for="cur">Currency</label><select id="cur">${CURRENCIES.map(c=>`<option value="${c[0]}" ${Prefs.d.cur===c[0]?"selected":""}>${c[0]} (${c[1]}) · ${c[2]}</option>`).join("")}</select>
  <div class="s" style="color:var(--mute);font-size:var(--text-caption);margin-top:8px">Currency is a display label only. Amounts are not converted.</div></div>
  ${g&&Account.ok()?`<h2>Delete account</h2><div class="card"><p class="s" style="margin:0 0 16px;color:var(--mute);font-size:var(--text-caption)">Removes your sign-in from Safri. Your Google Sheet stays in your own Drive.</p>
  <div class="btns"><button class="ghost danger" data-act="delacct">Delete account</button></div></div>`:""}`;
}
/* Asks before deleting. Without a sheet the records exist only here, so they are lost: say it, and offer the backup first */
function deleteAccountHTML(){
  const sy=Auth.synced(),n=DB.v.length;
  return `<h1>Delete your account?</h1><p>Your Safri sign-in and reminder records are deleted now. This cannot be undone.</p>
  <p>${sy?"Your records stay in the <b>Safri</b> sheet in your own Google Drive. Delete the sheet there if you want. The copy on this device is removed.":n?"<b>Your records are only on this device and will be deleted too.</b> Download a backup first if you want to keep them.":"Nothing else is stored."}</p>
  ${!sy&&n?`<div class="btns"><button class="ghost" data-act="backup">Download backup</button></div>`:""}
  <div class="err" id="ferr" role="alert"></div>
  <div class="two sh-b"><button class="ghost" data-act="close">Keep account</button><button class="ghost danger" data-act="delacctgo">Delete account</button></div>`;
}

/* Account users: the Google Sheet connection */
function connectCard(){
  if(Auth.glink)return `<h2>Google Sheet</h2><div class="card"><p class="s" style="margin:0 0 16px;color:var(--mute);font-size:var(--text-caption)">Connected${Auth.glink.includes("@")?" as <b>"+esc(Auth.glink)+"</b>":""}. Your records are copied to the sheet <b>Safri</b> in that Google Drive.</p>
    <div class="btns"><button class="ghost" data-act="opentut">Show the tutorial</button><button class="ghost" data-act="disconnect">Disconnect</button></div></div>`;
  return `<h2>Google Sheet</h2><div class="card"><p class="s" style="margin:0 0 16px;color:var(--mute);font-size:var(--text-caption)"><b>Not connected.</b> Your records are saved only on this device. Connect a Google Sheet to keep a safe copy in your own Google Drive and use your records on other devices.</p>
    <div class="btns"><button class="pri" data-act="opentut">Set up Google Sheet</button></div></div>`;
}

/* Inline action row: icon + label + status text + a button that shows a spinner while the async action runs */
function inlineSync(){
  const bad=/^Sync failed/.test(S.sync),b=S.syncing;
  return `<div class="ia"><span class="ia-i" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M6 3h9l4 4v14H6zM14 3v5h5M9 12h7M9 16h7" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg></span>
  <div class="ia-t"><b>Google Sheet</b><small class="${bad?"bad":""}" role="status">${esc(b?"Syncing with your sheet…":S.sync||"Get the latest entries from your sheet")}</small></div>
  <button class="pri ia-b" data-act="pull" ${b?'disabled aria-busy="true"':""}>${b?'<span class="spin" aria-hidden="true"></span>Syncing':"Sync now"}</button></div>`;
}
