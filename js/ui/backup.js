/* Backup, restore and the undo message */
/* One message at a time, at the bottom of the screen. action = {label, run}; it goes away by itself. */
let toastTimer=0;
function toast(msg,action,ms=10000){
  let el=$("#toast");if(!el){el=document.createElement("div");el.id="toast";el.className="toast";el.setAttribute("role","status");document.body.appendChild(el)}
  clearTimeout(toastTimer);el.textContent="";
  const s=document.createElement("span");s.textContent=msg;el.appendChild(s);
  if(action){const b=document.createElement("button");b.type="button";b.textContent=action.label;b.addEventListener("click",async()=>{el.hidden=true;clearTimeout(toastTimer);try{await action.run()}catch(e){oops(e.message,action.run)}});el.appendChild(b)}
  el.hidden=false;toastTimer=setTimeout(()=>{el.hidden=true},ms);
}
/* Something went wrong and there is no form to say it in. run = what Try again does */
const oops=(msg,run)=>toast(msg,run&&{label:"Try again",run});
function undoService(r){
  toast("Service on "+fmtDate(r.date)+" deleted",{label:"Undo",run:async()=>{await ServiceLogService.restore(r);await refresh()}});
}
/* recs = the fill-ups just deleted; Undo puts them back with the same ids. problem = why the rest could not be deleted */
function undoToast(recs,problem=""){
  let left=recs;                                                    /* what is not back yet, so Try again never adds one twice */
  toast((recs.length>1?recs.length+" entries":"Entry")+" deleted"+(problem&&". The rest were not: "+problem),{label:"Undo",run:async()=>{while(left.length){await FuelLogService.restore(left[0]);left=left.slice(1)}await refresh()}});
}
const findLog=id=>{for(const k of Object.keys(DB.l)){const x=DB.l[k].find(l=>l.id===id);if(x)return{...x}}return null};

async function downloadBackup(){
  const d=BackupService.make();
  if(!d.vehicles.length&&!d.rides.length)return toast("There is nothing to back up yet. Add a vehicle first.");
  const done=await dl("safri-backup-"+new Date().toISOString().slice(0,10)+".json",new Blob([JSON.stringify(d)],{type:"application/json"}),true);
  if(done!==false)toast("Backup downloaded. Keep the file somewhere safe.");
}
async function startRestore(input){
  const f=input.files[0];input.value="";if(!f)return;
  if(f.size>20e6)return oops("This file is too big to be a Safri backup.");
  let p;try{p=BackupService.plan(BackupService.parse(await f.text()))}catch(e){return oops(e.message)}
  S.restore=p;
  const n=p.logs+p.services+p.rides.length,newV=p.vehicles.filter(v=>v.isNew).length,when=p.exported?new Date(p.exported).toLocaleDateString("en-GB",{day:"numeric",month:"short",year:"numeric"}):"";
  const li=(c,t)=>c?`<li><b class="num">${c}</b> ${t}</li>`:"";
  sheet(`<h1>Restore backup</h1><p class="hint" style="margin:0">${when?"Backup made on "+esc(when)+". ":""}Restoring only adds. Nothing you have now is changed or removed.</p>
  ${n||newV?`<ul class="rs-list">${li(newV,"new vehicle"+(newV>1?"s":""))}${li(p.logs,"fill-up"+(p.logs===1?"":"s")+" and charges to add")}${li(p.services,"service visit"+(p.services===1?"":"s")+" to add")}${li(p.rides.length,"ride"+(p.rides.length===1?"":"s")+" to add")}</ul>`:`<div class="card" style="margin-top:16px"><b>Nothing new to restore.</b> Everything in this file is already here.</div>`}
  ${p.dupes?`<p class="hint">${p.dupes} entr${p.dupes===1?"y is":"ies are"} already here and will be skipped.</p>`:""}
  ${p.skipped.length?`<details class="hint"><summary>${p.skipped.length} could not be restored</summary><ul class="rs-list">${p.skipped.slice(0,8).map(x=>`<li>${esc(x)}</li>`).join("")}${p.skipped.length>8?`<li>and ${p.skipped.length-8} more</li>`:""}</ul></details>`:""}
  ${Auth.synced()&&(n||newV)?`<p class="hint">New rows are added to your Google Sheet, which can take a little while for a big backup.</p>`:""}
  <div class="err" id="ferr" role="alert"></div>
  <div class="two" style="margin-top:8px"><button data-act="close">${n||newV?"Cancel":"Close"}</button>${n||newV?`<button class="pri" data-act="dorestore">Restore</button>`:""}</div>`);
}
async function runRestore(btn){
  const p=S.restore;if(!p)return;
  btn.disabled=true;btn.setAttribute("aria-busy","true");btn.textContent="Restoring…";
  const rides=p.rides.length;
  try{await BackupService.apply(p)}catch(e){btn.disabled=false;btn.removeAttribute("aria-busy");btn.textContent="Restore";throw e}
  S.restore=null;closeSheet();await refresh();
  toast("Restored "+p.logs+" fill-up"+(p.logs===1?"":"s")+(rides?", ":" and ")+p.services+" service"+(p.services===1?"":"s")+(rides?" and "+rides+" ride"+(rides===1?"":"s"):"")+".");
}
