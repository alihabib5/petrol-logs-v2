/* Rides page: rides from inDrive and Yango by month, the connected apps, and the steps to connect one (consent, log in, done).
   Buttons carry data-ride="action:app". RideUI holds what only this page needs. */
const RideUI={pick:"indrive",show:"all",busy:false,err:""};
const REFRESH="M20 11a8 8 0 00-14.3-4M4 4v4h4M4 13a8 8 0 0014.3 4M20 20v-4h-4",RIDE_GO="M9 6l6 6-6 6";
const rideCount=n=>n+" ride"+(n===1?"":"s");
const kmShort=n=>(+n.toFixed(1)).toLocaleString()+" km";

const clock=t=>{if(!t)return"";const[h,m]=t.split(":");return(h%12||12)+":"+m+(h<12?" am":" pm")};
function ago(ms){
  const m=Math.floor((Date.now()-ms)/60000);
  return m<1?"just now":m<60?m+" min ago":m<1440?Math.floor(m/60)+" h ago":Math.floor(m/1440)===1?"yesterday":Math.floor(m/1440)+" days ago";
}

/* Home: one line that leads here */
function ridesCard(){
  if(!ridesOn())return"";
  const s=RideService.stats(todayYM()),any=Object.keys(RideService.links()).length||RideService.list().length;
  return `<button class="card due rd-home" data-t="rides"><span class="due-i"><svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true">${IC.rides}</svg></span>
    <span class="due-t"><b>${any?`Rides <span class="num nw">${money(s.spent)}</span>`:"Add your inDrive and Yango rides"}</b><small>${any?rideCount(s.n)+" this month":"Tap to log a ride in seconds"}</small></span>${ico(RIDE_GO)}</button>`;
}

function rideRowHTML(r){
  const route=r.from&&r.to?`${esc(r.from)} <span aria-label="to">→</span> ${esc(r.to)}`:esc(r.from||r.to||rideApp(r.app)+" ride");
  const id=esc(r.id),what=`${rideApp(r.app)} ride on ${dayDate(r.date)}`;
  /* same row as the Fuel Log: tap for details, swipe left to delete on phones, buttons at the end on wide screens */
  return `<li class="lr rd" data-id="${id}"><button class="lr-del" data-ride="del:${id}" tabindex="-1" aria-hidden="true">Delete</button>
  <button class="lr-f" data-ride="open:${id}" aria-haspopup="dialog"><b class="rd-r">${route}</b><b class="rd-p num">${money(r.price)}</b><span class="rd-s">${rideApp(r.app)} · ${dayDate(r.date)}${r.time?", "+clock(r.time):""}${pendTag(r)}</span><span class="rd-k num">${r.km==null?"km not given":kmShort(r.km)}</span></button>
  <span class="lr-a"><button class="ghost" aria-label="Edit ${what}" data-ride="edit:${id}">${PEN}</button><button class="ghost" aria-label="Delete ${what}" data-ride="del:${id}">${CROSS}</button></span></li>`;
}
/* everything about one ride, with Edit and Delete */
function rideDetailHTML(r){
  const id=esc(r.id),fig=(l,v)=>v?`<div class="fig"><span>${l}</span><b class="num">${v}</b></div>`:"";
  return sheetTop(dayDate(r.date)+" "+r.date.slice(0,4))+`<div class="figs">${Outbox.has(r.id)?fig("Google Sheet","Not synced yet"):""}${fig("Ride app",rideApp(r.app))}${fig("Fare",money(r.price))}${fig("Distance",r.km==null?"Not given":kmShort(r.km))}${fig("From",esc(r.from))}${fig("To",esc(r.to))}${fig("Time",clock(r.time))}</div>
  <div class="two sh-b"><button class="ghost danger" data-ride="del:${id}">${ico(BIN,18)}Delete</button><button class="pri" data-ride="edit:${id}">${PEN}Edit</button></div>`;
}
function rideMonthsHTML(app){
  const l=RideService.list(app);
  return [...new Set(l.map(r=>r.date.slice(0,7)))].map(ym=>`<section class="lg"><h2 class="lg-h"><span>${fmtMonth(ym)}</span><span class="num">${money(RideService.stats(ym,app).spent)}</span></h2><ul class="card lg-l">${l.filter(r=>r.date.startsWith(ym)).map(rideRowHTML).join("")}</ul></section>`).join("");
}
function rideSumHTML(app){
  const s=RideService.stats(todayYM(),app),fig=(l,v)=>`<div><b class="num">${v}</b><span>${l}</span></div>`;
  return `<div class="card rd-sum"><span class="rd-l">Spent on rides this month</span><b class="rd-n num">${money(s.spent)}</b>
    <div class="rd-f">${fig("Rides",s.n)}${fig("Distance",s.km?kmShort(s.km):"–")}${fig("Cost per km",s.perKm?"Rs "+s.perKm.toFixed(1):"–")}</div>
    ${s.noKm&&s.n?`<p class="hint">${rideCount(s.noKm)} without km ${s.noKm===1?"is":"are"} left out of the distance and cost per km.</p>`:""}</div>`;
}
const appSelect=apps=>`<label for="rd_app">Ride app</label><select id="rd_app">${apps.map(([k,n])=>`<option value="${k}"${k===RideUI.pick?" selected":""}>${n}</option>`).join("")}</select>`;
function rideAppsHTML(){
  const links=RideService.links(),on=RIDE_APPS.filter(a=>links[a[0]]),off=RIDE_APPS.filter(a=>!links[a[0]]);
  return `<div class="card rd-apps"><h2>Connected apps</h2>${on.map(([k,n])=>{const l=links[k];
      return `<button class="rd-a" data-ride="${l.expired?"consent":"manage"}:${k}" aria-haspopup="dialog"><span><b>${n}</b><small class="${l.expired?"bad":""}">${l.expired?"Log in again to get new rides":l.last?"Checked "+ago(l.last):"Not checked yet"}</small></span>${ico(RIDE_GO)}</button>`}).join("")}
    ${off.map(([k,n])=>`<button class="rd-a" data-ride="consent:${k}" aria-haspopup="dialog"><span><b>Connect ${n}</b></span>${ico("M12 5v14M5 12h14")}</button>`).join("")}</div>`;
}
const ADD_ICON="M12 5v14M5 12h14";
const RIDE_PICK=app=>`<div class="seg rd-pick" role="group" aria-label="Ride app">${RIDE_ADD.map(([k,n])=>`<button type="button" data-ridepick="${k}" aria-pressed="${k===app}">${n}</button>`).join("")}</div>`;
function rideStartHTML(){
  return `<div class="card rd-start"><span class="rd-start-i"><svg viewBox="0 0 24 24" width="30" height="30" aria-hidden="true">${IC.rides}</svg></span><h2>Log your rides</h2>
    <p>Add an inDrive or Yango ride in seconds: pick the app and type the fare. Safri keeps a monthly total beside your fuel costs${Auth.synced()?" and saves each ride to your Google Sheet":""}.</p>
    <button class="pri rd-go" data-ride="add">${ico(ADD_ICON,18)}Add your first ride</button></div>`;
}
/* Quick Add: pick the app, type the fare. Distance and route are optional; the date is today unless changed. r = the ride being edited, or nothing for a new one */
function rideFormHTML(r){
  const val=v=>r&&v!=null?`value="${esc(v)}"`:"";
  return sheetTop(r?"Edit ride":"Add ride")+`<label>Ride app</label>${RIDE_PICK(r?r.app:RideUI.pick)}
    <label for="rd_dt">Date</label>${dateField("rd_dt",r?r.date:todayISO())}
    <div class="two"><div><label for="rd_pr">Fare (${Prefs.sym()})</label><input id="rd_pr" type="number" inputmode="decimal" step="0.01" min="0" placeholder="e.g. 450" ${val(r?.price)}></div>
      <div><label for="rd_km">Distance (km) <span class="opt">optional</span></label><input id="rd_km" type="number" inputmode="decimal" step="0.1" min="0" placeholder="Shown in the app" ${val(r?.km)}></div></div>
    <div class="two"><div><label for="rd_fr">From <span class="opt">optional</span></label><input id="rd_fr" maxlength="120" placeholder="e.g. Home" ${val(r?.from)}></div>
      <div><label for="rd_to">To <span class="opt">optional</span></label><input id="rd_to" maxlength="120" placeholder="e.g. Office" ${val(r?.to)}></div></div>
    ${r?"":`<p class="hint rd-fh">Open your ride app, read the fare and distance from the finished ride, and type them in.</p>`}
    <div class="err" id="ferr" role="alert"></div>
    <div class="two sh-b"><button class="ghost" data-act="close">Cancel</button><button class="pri" data-ride="save${r?":"+esc(r.id):""}">${r?"Save changes":"Save ride"}</button></div>`;
}
function viewRides(){
  const linked=Object.keys(RideService.links()).length,rides=RideService.list(),apps=new Set(rides.map(r=>r.app));
  if(!apps.has(RideUI.show))RideUI.show="all";
  const b=RideUI.busy,fetchBtn=linked?`<button class="ghost rd-fetch" data-ride="fetch" ${b?'disabled aria-busy="true"':""}>${b?'<span class="spin" aria-hidden="true"></span>Fetching':ico(REFRESH,18)+"Fetch"}</button>`:"";
  const addBtn=`<button class="pri rd-add" data-ride="add">${ico(ADD_ICON,18)}Add ride</button>`;
  const head=`<div class="pt-sub rd-h"><button class="hd-b" data-act="back" aria-label="Back">${ico("M15 5l-7 7 7 7",24)}</button><h1>Rides</h1>${fetchBtn}${addBtn}</div>`;
  const note=ridesDemo()?`<div class="pend" role="note"><div><b>Preview: Made-up rides</b><small>Nothing here comes from inDrive or Yango, and nothing is saved to your Google Sheet.</small></div><button class="ghost" data-ride="off">End preview</button></div>`:"";
  const err=RideUI.err?`<div class="rd-err" role="alert">${esc(RideUI.err)}</div>`:"";
  if(!linked&&!rides.length)return note+head+err+rideStartHTML();
  const seg=apps.size>1?`<div class="seg rd-seg" role="group" aria-label="Show rides from">${[["all","All"],...RIDE_ADD.filter(a=>apps.has(a[0]))].map(([k,n])=>`<button data-ride="show:${k}" aria-pressed="${RideUI.show===k}">${n}</button>`).join("")}</div>`:"";
  return note+head+err+`<div class="rd-top${linked?" two-col":""}">${rideSumHTML(RideUI.show)}${linked?rideAppsHTML():""}</div>${seg}${rides.length?`<div class="rd-list">${rideMonthsHTML(RideUI.show)}</div>`:`<div class="card empty">No rides yet. Tap Add ride to log your first one.</div>`}`;
}

/* ---- connecting: consent, the ride app's own login page, done ---- */
function rideConsentHTML(app){
  const n=rideApp(app),li=(d,t)=>`<li>${ico(d,20,2.2)}<span>${t}</span></li>`;
  return sheetTop("Connect "+n)+`<div class="rd-c"><h2>Safri will read</h2><ul>${["Price of each ride","Distance in km","Date and time","Pick-up and drop-off names"].map(t=>li(TICK,t)).join("")}</ul>
    <h2>Good to know</h2><ul class="rd-no">${[`You log in on ${n}'s own page. Safri never sees your ${n} password.`,"Safri cannot book, change or pay for a ride.",`Rides are saved on this device${Auth.synced()?" and in your Google Sheet":", and in your Google Sheet if you connect one"}.`,"You can disconnect and delete these rides at any time."].map(t=>`<li>${t}</li>`).join("")}</ul></div>
    <div class="err" id="ferr" role="alert"></div><div class="two sh-b"><button class="ghost" data-act="close">Not now</button><button class="pri" data-ride="agree:${app}">Agree and log in</button></div>`;
}
/* preview only: stands where the ride company's own page will open */
const rideStandInHTML=app=>sheetTop(rideApp(app)+" login")+`<div class="rd-stand"><b>${rideApp(app)}'s own login page opens here</b><p>This is a stand-in for the preview. It is not ${rideApp(app)}, and there is nothing to type.</p></div>
  <div class="two sh-b"><button class="ghost" data-act="close">Cancel</button><button class="pri" data-ride="allow:${app}">Allow access</button></div>`;
const rideWaitHTML=app=>`<div class="rd-wait" role="status" aria-live="polite"><span class="spin" aria-hidden="true"></span><h1>Getting your ${rideApp(app)} rides</h1><p>Please keep Safri open.</p></div>`;
function rideDoneHTML(app,r){
  const total=RideService.list(app).reduce((s,x)=>s+x.price,0);
  if(r.errors.length)return sheetTop(rideApp(app)+" is connected")+`<p>Your rides could not be fetched yet. Tap Fetch on the Rides page to try again.</p><div class="err">${esc(r.errors[0])}</div><div class="sh-b"><button class="pri rd-go" data-act="close">See my rides</button></div>`;
  return sheetTop(rideApp(app)+" is connected")+`<div class="rd-done"><span>${ico(TICK,30,2.8)}</span><b class="num">${rideCount(r.added)} added</b><small class="num">${money(total)} in total</small></div>
    <p>Safri checks for new rides each time you open it. You can also tap Fetch.</p><div class="sh-b"><button class="pri rd-go" data-act="close">See my rides</button></div>`;
}
function rideManageHTML(app){
  const l=RideService.links()[app],n=RideService.list(app).length,name=rideApp(app);
  return sheetTop(name)+`<div class="figs"><div class="fig"><span>Rides in Safri</span><b class="num">${n}</b></div><div class="fig"><span>Connected</span><b>${fmtDate(isoLocal(l.at))}</b></div><div class="fig"><span>Last checked</span><b>${l.last?ago(l.last):"–"}</b></div></div>
    <div class="sw"><label id="rd_el" for="rd_e">Also delete these rides from Safri${Auth.synced()&&!ridesDemo()?" and my Google Sheet":""}</label><input id="rd_e" type="checkbox" role="switch" aria-labelledby="rd_el"></div>
    <div class="err" id="ferr" role="alert"></div><div class="two sh-b"><button class="ghost" data-act="close">Close</button><button class="ghost danger" data-ride="drop:${app}">Disconnect</button></div>`;
}
const isoLocal=ms=>{const d=new Date(ms);return d.getFullYear()+"-"+String(d.getMonth()+1).padStart(2,"0")+"-"+String(d.getDate()).padStart(2,"0")};
