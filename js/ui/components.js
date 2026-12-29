/* Shared UI pieces */
function picker(){
  if(!S.vehicles.length)return"";
  return `<label for="veh" style="margin-top:0">Vehicle</label><select id="veh" aria-label="Vehicle">${S.vehicles.map(v=>`<option value="${esc(v.id)}" ${v.id===S.vid?"selected":""}>${esc(v.plate)} · ${esc(v.name)}</option>`).join("")}</select>`;
}
/* Page header shared by Home, Log and Service: title, vehicle picker and the page's primary action at top right */
const PLUS='<svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12h14" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/></svg>';
function vehSelect(){return S.vehicles.length?`<select id="veh" aria-label="Vehicle">${S.vehicles.map(v=>`<option value="${esc(v.id)}" ${v.id===S.vid?"selected":""}>${esc(v.plate)} · ${esc(v.name)}</option>`).join("")}</select>`:""}
const ico=(d,size=20,w=2)=>`<svg viewBox="0 0 24 24" width="${size}" height="${size}" aria-hidden="true"><path d="${d}" fill="none" stroke="currentColor" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
const DOWN="M6 9l6 6 6-6",TICK="M5 12.5l4.5 4.5L19 7.5",CLOSE="M6 6l12 12M18 6L6 18",BIN="M5 7h14M10 7V4h4v3M7 7l1 13h8l1-13";
/* Phone header (under 900px): the vehicle's plate, which opens the vehicle list, and the account button. title is for screen readers, or shown when there is no vehicle yet */
function accountBtn(){
  const p=Auth.user&&Auth.user.picture;
  return `<button class="hd-u" data-t="srv" aria-label="Account">${p?`<img src="${esc(p)}" alt="" width="44" height="44" referrerpolicy="no-referrer">`:`<svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true">${IC.srv}</svg>`}</button>`;
}
function vehHead(title){
  const v=S.vehicles.find(x=>x.id===S.vid);
  return `<header class="hd">${title?`<h1 class="${v?"sr":""}">${title}</h1>`:""}${v?`<button class="hd-v" data-act="vehsheet" aria-haspopup="dialog" aria-label="${esc(v.plate)}, ${esc(v.name)}. Change vehicle"><span class="hd-p"><span>${esc(v.plate)}</span>${ico(DOWN)}</span><span class="hd-n">${esc(v.name)}</span></button>`:""}${accountBtn()}</header>`;
}
/* Wide screens: title | picker | action. Phones: the header above; the title row stays only where it holds something the header and the bottom bar do not (onPhone) */
function pageTop(title,action,onPhone=false){
  return vehHead(onPhone?"":title)+`<div class="pt-top ${onPhone?"":"pt-wide"}"><h1>${title}</h1><div class="pt-tools">${vehSelect()}</div>${action||""}</div>`;
}
/* Pages without a vehicle: Reports gets the account button; Vehicles and Account, which are not in the phone's bar, get Back */
const subTop=(title,back)=>`<div class="pt-sub">${back?`<button class="hd-b" data-act="back" aria-label="Back">${ico("M15 5l-7 7 7 7",24)}</button>`:""}<h1>${title}</h1>${back?"":accountBtn()}</div>`;
const sheetTop=title=>`<div class="sh-h"><h1>${title}</h1><button class="sh-x" data-act="close" aria-label="Close">${ico(CLOSE,22)}</button></div>`;
function vehicleSheet(){
  sheet(sheetTop("Vehicles")+`<div class="vl">${S.vehicles.map(v=>`<button class="vl-r" data-setv="${esc(v.id)}" aria-pressed="${v.id===S.vid}"><span><b>${esc(v.plate)}</b><small>${esc(v.name)} · ${vTypeName(v)}</small></span>${v.id===S.vid?ico(TICK,22,2.6):""}</button>`).join("")}</div>
  <div class="two sh-b"><button class="ghost" data-t="cars">Manage vehicles</button><button class="ghost" data-act="addcar">Add vehicle</button></div>`);
}
/* Phones: fill-ups and rides are two halves of the Log page */
function logSwitch(on){
  if(!ridesOn())return"";
  return `<nav class="seg phone log-sw" aria-label="Logs">${[["log",UL(curV()).log],["rides","Rides"]].map(([k,l])=>`<button data-t="${k}" ${k===on?'aria-current="page"':""}>${l}</button>`).join("")}</nav>`;
}
/* The efficiency gauge. max = top of its scale, written at the end of the arc. The arc moves from where it was (or from empty on a new view) to the new value */
const ARC=Math.PI*90,arcOffset=(v,max)=>ARC*(1-(v?Math.min(v/max,1):0));
function gauge(avg,max){
  const off=arcOffset(avg,max),from=S.entering||S.gaugeOff==null?ARC:S.gaugeOff;
  S.gaugeOff=off;
  return `<svg viewBox="0 0 220 138" role="img" aria-label="${avg?avg.toFixed(1):"No figure yet,"} on a scale from 0 to ${max}"><path d="M20 110 A90 90 0 0 1 200 110" fill="none" stroke="var(--line)" stroke-width="16" stroke-linecap="round"/>
  <path class="arc" d="M20 110 A90 90 0 0 1 200 110" fill="none" stroke="var(--acc)" stroke-width="16" stroke-linecap="round" stroke-dasharray="${ARC}" stroke-dashoffset="${from}" data-prop="stroke-dashoffset" data-to="${off}"/>
  <text class="g-t num" x="20" y="135">0</text><text class="g-t num" x="200" y="135">${max}</text></svg>`;
}

/* Shown while a remembered Google account has no valid token: the app keeps working on saved data. */
function reconnectBanner(){
  if(!Auth.synced()||!Auth.needsReconnect)return"";
  const b=S.reconnecting;
  return `<div class="recon" role="status"><div><b>Showing your saved data</b><small>${esc(!b&&/^Could not/.test(S.sync)?S.sync:"Reconnect Google to sync with your Drive.")}</small></div><button class="pri" data-act="reconnect" ${b?'disabled aria-busy="true"':""}>${b?'<span class="spin" aria-hidden="true"></span>Connecting':"Reconnect"}</button></div>`;
}

/* Shown while fill-ups made offline are waiting to upload (or Google refused one) */
function pendingBanner(){
  if(!Auth.synced())return"";
  const n=Outbox.list().length;if(!n)return"";
  const bad=Outbox.failed(),w=n===1?"1 entry":n+" entries";
  const msg=bad.length?`${bad.length} could not be uploaded: ${esc(bad[0].err)}`:"Saved on this device. They upload when you are back online.";
  return `<div class="pend" role="status"><div><b>${w} waiting to sync</b><small>${msg}</small></div><button class="ghost" data-act="pull" ${S.syncing?"disabled":""}>Sync now</button></div>`;
}
