/* Click / change handlers, sync */
document.addEventListener("click",async e=>{
  if(S.lfOpen&&!e.target.closest("#lfPanel,[data-act=lfopen]"))lfToggle(false);
  const t=e.target.closest("button,.sheet-bg");if(!t)return;
  if(t.id==="sheet"&&e.target===t)return leaveSheet();
  if(t.dataset.av){Account.dropLink();S.av=t.dataset.av;S.aerr="";S.sync="";return render()}                      /* sign-in screen: Sign in / Create account / Forgot password */
  if(t.dataset.t){const k=t.dataset.t,inSwitch=!!t.closest(".log-sw");return leavePage(()=>{goTab(k);if(inSwitch)document.querySelector(".log-sw [aria-current]")?.focus({preventScroll:true})})}
  if(t.dataset.more){const k=t.dataset.more;S.more={...S.more,[k]:!S.more[k]};render();document.querySelector(`[data-more="${k}"]`)?.focus({preventScroll:true});return}
  if(t.dataset.editcar)return carForm(S.vehicles.find(v=>v.id===t.dataset.editcar));
  if(t.dataset.askrm)return sheet(carRemoveHTML(S.vehicles.find(v=>v.id===t.dataset.askrm)));
  if(t.dataset.setv){closeSheet();return setVehicle(t.dataset.setv)}
  if(t.dataset.open)return logSheet(t.dataset.open);
  if(t.dataset.pick){const id=t.dataset.pick;S.sel.has(id)?S.sel.delete(id):S.sel.add(id);return drawSel()}
  if(t.dataset.theme){Prefs.set("theme",t.dataset.theme);return render()}
  if(t.dataset.del)return deleteLog(t.dataset.del);
  if(t.dataset.month){S.month=t.dataset.month;await refresh();return $("#rm_b")?.focus({preventScroll:true})}
  if(t.dataset.rmcar){const id=t.dataset.rmcar;t.disabled=true;await guard(async()=>{await api("DELETE","/vehicles/"+encodeURIComponent(id));closeSheet();await refresh();toast(id+" removed",null,5000)});t.disabled=false;return}
  if(t.dataset.cal)return Cal.open(t);
  if(t.dataset.evset)return evForm(S.vehicles.find(v=>v.id===t.dataset.evset));
  if(t.dataset.act==="lfopen"){lfToggle(!S.lfOpen);if(S.lfOpen)setTimeout(()=>$("#lf_q")?.focus(),30);return}
  if(t.dataset.act==="lfclose"){lfToggle(false);document.querySelector("[data-act=lfopen]")?.focus();return}
  if(t.dataset.act==="lfclear"){S.lf={...LF0};$("#lf_q").value="";["tmin","tmax","kmin","kmax"].forEach(k=>$("#lf_"+k).value="");$("#lf_type").value="all";drawLog();return}
  if(t.dataset.act==="lfpick"){S.picking=true;S.lfOpen=false;S.sel=new Set();render();$("#dtAll")?.focus();return}
  if(t.dataset.act==="lfsel0"){S.picking=false;S.sel=new Set();render();$("#dtPick")?.focus();return}
  if(t.dataset.act==="lfall"){const none=allPicked();S.sel=new Set(none?[]:logFiltered().map(x=>x.id));return drawSel()}
  if(t.dataset.act==="lfdel"){
    const ids=[...S.sel];if(!ids.length||S.deleting)return;
    if(!await ask({title:"Delete "+ids.length+" "+(ids.length>1?UL(curV()).fills:UL(curV()).fill)+"?",text:"You can undo this right after.",yes:"Delete",danger:true}))return;
    S.deleting=true;render();
    const gone=[];let problem="";
    for(const id of ids){const rec=findLog(id);try{await api("DELETE","/logs/"+id);S.sel.delete(id);if(rec)gone.push(rec)}catch(err){problem=err.message;break}}
    S.deleting=false;S.picking=S.sel.size>0;if(gone.length)undoToast(gone,problem);else if(problem)oops(problem);refresh();return}   /* anything that could not be deleted stays selected */
  if(t.dataset.edit)return logForm(S.data.rows.find(x=>x.id===t.dataset.edit));
  if(t.dataset.sedit){S.svcDirty=false;S.svcForm=t.dataset.sedit;S.flash="";S.tab="svc";scrollTo(0,0);return render()}
  if(t.dataset.sdel){const x=S.svc.find(s=>s.id===t.dataset.sdel);if(!x)return;t.disabled=true;S.flash="";return deleteService(x)}
  const a=t.dataset.act;if(!a)return;
  if(a==="close")return leaveSheet();
  if(a==="answer")return answerSheet();
  if(a==="keepon"){document.querySelector(".keep").remove();return $("#sheetBody input:not([type=hidden])")?.focus()}
  if(a==="discard")return closeSheet();
  if(a==="discardpage")return discardPage();
  if(a==="back")return leavePage(()=>goTab(S.trail.at(-1)||"home"));
  if(a==="vehsheet")return vehicleSheet();
  if(a==="showpw"){const ids=t.dataset.for==="a_p"?["a_p","a_c"]:[t.dataset.for],show=t.getAttribute("aria-pressed")!=="true";ids.forEach(i=>{const el=$("#"+i);if(el)el.type=show?"text":"password"});
    t.setAttribute("aria-pressed",show);t.textContent=show?"Hide":"Show";t.setAttribute("aria-label",show?"Hide password":"Show password")}
  if(a==="opentut")openTutorial(0);
  if(a==="tut-next"){S.tut++;renderTut()}
  if(a==="tut-back"){S.tut--;renderTut()}
  if(a==="tut-connect")connectSheet();
  if(a==="disconnect")disconnectSheet();
  if(a==="backup")guard(downloadBackup);
  if(a==="delacct")sheet(deleteAccountHTML());
  if(a==="delacctgo"){setBusy(t,true);return guard(async()=>{
    try{await Account.remove()}catch(err){setBusy(t,false);throw err}
    closeSheet();S.vid=null;S.tab="home";S.av="in";S.sync="";await refresh();toast("Your account was deleted.",null,8000)})}
  if(a==="restorepick")$("#rs_f").click();
  if(a==="dorestore")guard(()=>runRestore(t));
  if(a==="addlog")logForm();
  if(a==="addcar")carForm();
  if(a==="saveev")saving(t,async()=>{await api("PUT","/vehicles/"+encodeURIComponent(t.dataset.id),{cap:$("#e_c").value,rate:$("#e_r").value});return "Charging settings saved"});
  if(a==="addsvc"){if(S.tab==="svc"&&S.svcForm)return $("#s_o")?.focus();S.svcDirty=false;S.svcForm="new";S.flash="";S.tab="svc";scrollTo(0,0);return render()}
  if(a==="svccancel")return leavePage(closeSvcForm);
  if(a==="side"){S.side=!S.side;try{localStorage.setItem("petrol-side",S.side?"1":"0")}catch(e){}return renderSide()}
  if(a==="savesvc"){
    if(t.disabled)return;t.disabled=true;S.svcDirty=false;$("#app #ferr").textContent="";   /* being saved: leaving now loses nothing */
    try{const id=t.dataset.id,body=readSvcForm($("#app"),S.vid);
      ServiceLogService.build(body,id||"check");                      /* check first, so a photo is never uploaded for a service that is refused */
      const old=id?S.svc.find(x=>x.id===id):null,pic=$("#s_rc")&&$("#s_rc").files[0];let rcErr="";body.receipt=old&&old.receipt||"";
      if(pic)try{body.receipt=await Receipt.upload(pic,Receipt.name(S.vid,body.date,"workshop"))}catch(err){rcErr=err.message}
      const r=await api(id?"PUT":"POST",id?"/services/"+id:"/services",body);
      S.svcForm=null;S.svcDirty=false;S.flash=(rcErr?`<b>Receipt photo not uploaded:</b> ${esc(rcErr)}. Edit the service to try again. `:"")+`<b>Service ${id?"updated":"saved"}.</b> ${fmtDate(r.date)} · Total ${money(r.total)}${r.items.length?` (service charge ${money(r.charge)} + ${r.items.length} product${r.items.length>1?"s":""} ${money(svcItemsTotal(r.items))})`:""}`;scrollTo(0,0);refresh()}
    catch(err){
      if(!t.isConnected)oops("The service was not saved: "+err.message);           /* the page was left while it was saving */
      else{t.disabled=false;S.svcDirty=true;showErr($("#app"),err.message,true)}}
    return}
  if(a==="savelog")saving(t,async()=>{const sb=$("#f_sub"),sub=!!(sb&&sb.checked),src=t.dataset.src||"";if(sub&&!(+$("#f_s").value>0))throw new Error("Enter the subsidy amount, or switch the subsidy off");const id=t.dataset.id;
    const body={vehicleId:S.vid,date:$("#f_d").value,odometer:$("#f_o").value,liters:$("#f_l").value,price:$("#f_p").value,subsidy:sub?$("#f_s").value:0,full:$("#f_f").checked,
      src,bs:src?$("#f_bs").value:"",be:src?$("#f_be").value:""};
    FuelLogService.build(body,id||"check",id);                      /* check the entry first, so a photo is never uploaded for an entry that is refused */
    const old=id?S.data.rows.find(x=>x.id===id):null,pic=$("#f_rc")&&$("#f_rc").files[0];let rcErr="";body.receipt=old&&old.receipt||"";
    if(pic)try{body.receipt=await Receipt.upload(pic,Receipt.name(S.vid,body.date,"fuel"))}catch(err){rcErr=err.message}
    const r=await api(id?"PUT":"POST",id?"/logs/"+id:"/logs",body),net=r.liters*r.price-(r.subsidy||0);
    if(src)try{localStorage.setItem("petrol-src",src)}catch(e){}
    return rcErr?"Saved, but the receipt photo was not uploaded: "+rcErr+". Edit the entry to try again.":UL(curV()).Fill+(id?" updated":" saved")+(net>0?" · "+money(net):"")});
  if(a==="savecar")saving(t,async()=>{const id=t.dataset.id,name=$("#c_n").value.trim(),type=$("#c_t").value;
    const v=await(id?api("PUT","/vehicles/"+encodeURIComponent(id),{name,type}):api("POST","/vehicles",{name,plate:$("#c_p").value.trim(),type}));if(!id)S.vid=v.id;return v.plate+(id?" updated":" added")});
  if(a==="signin")doSignIn();
  if(a==="local"){Auth.mode="local";localStorage.setItem("petrol-mode","local");S.sync="";DB.load();refresh()}
  if(a==="signout")return leavePage(()=>{S.svcForm=null;S.svcDirty=false;Auth.signOut();S.sync="";S.vid=null;refresh()});
  if(a==="pull")doSync();
  if(a==="reconnect")doReconnect();
  if(["xlsx","pdf","csv"].includes(a))guard(()=>exportReport(a));
});
document.addEventListener("input",e=>{
  const i=e.target.id;
  if(i&&i.startsWith("lf_")){S.lf[i.slice(3)]=e.target.value;drawLog()}
});
document.addEventListener("change",e=>{
  const i=e.target.id;
  if(i==="rs_f")return startRestore(e.target);
  if(i==="mail"){Prefs.set("mail",e.target.checked);return}
  if(i==="veh")setVehicle(e.target.value);
  if(i==="rm"&&/^\d{4}-(0[1-9]|1[0-2])$/.test(e.target.value)){S.month=e.target.value;refresh()}
  if(i==="rv"){S.rv=e.target.value;refresh()}
});
document.addEventListener("submit",e=>{const f=e.target.closest("form[data-form]");if(!f)return;e.preventDefault();submitAuth(f)});
async function doSignIn(){
  S.busy=true;S.sync="";render();
  try{await Auth.signIn(false);Track.ping(true);DB.load();await SyncService.pull();S.vid=null}   /* Track: sign-in record, not awaited */
  catch(err){Auth.mode=null;S.sync=err.message}
  S.busy=false;refresh();
}
async function doSync(){
  if(S.syncing)return;
  S.syncing=true;S.sync="";render();
  try{await Promise.all([SyncService.pull(),new Promise(r=>setTimeout(r,600))]);S.sync="Synced with Google Drive ✓"}catch(err){S.sync="Sync failed: "+err.message}
  S.syncing=false;refresh();
}

function goTab(k){
  S.trail=nextTrail(S.trail,S.tab,k);S.tab=k;S.svcForm=null;S.flash="";
  closeSheet();scrollTo(0,0);render();
}
const closeSvcForm=()=>{S.svcForm=null;render()};
function setVehicle(id){S.vid=id;S.more={};S.sel=new Set();S.picking=false;S.flash="";return refresh()}
async function deleteLog(id){
  const rec=findLog(id),row=[...document.querySelectorAll(".lr")].find(r=>r.dataset.id===id);
  closeSheet();row?.classList.add("busy");
  try{await api("DELETE","/logs/"+id);if(rec)undoToast([rec]);await rowLeaves(row)}catch(e){oops("Not deleted: "+e.message,()=>deleteLog(id))}
  return refresh();
}
async function deleteService(x){
  try{await api("DELETE","/services/"+x.id);undoService(x)}catch(e){oops("Not deleted: "+e.message,()=>deleteService(x))}
  return refresh();
}
/* a deleted fill-up closes up before the list is redrawn */
function rowLeaves(row){
  if(!row||!row.isConnected||matchMedia("(prefers-reduced-motion:reduce)").matches)return;
  row.style.height=row.offsetHeight+"px";row.offsetHeight;row.classList.add("gone");
  return new Promise(r=>setTimeout(r,ROW_LEAVE_MS));
}
const ROW_LEAVE_MS=200;                                             /* matches .lr.gone in components.css */

function lfToggle(open){
  S.lfOpen=open;const p=$("#lfPanel");if(!p)return;
  p.classList.toggle("open",open);document.querySelector("[data-act=lfopen]")?.setAttribute("aria-expanded",open);
}
document.addEventListener("keydown",ev=>{
  if(ev.key==="Escape"&&$("#sheet").classList.contains("on")&&!$("#cal").classList.contains("on")){if($("#sheetBody button"))leaveSheet();return}   /* asks first when something was typed; a sheet without buttons is busy and stays */
  if(ev.key==="Escape"&&S.tab==="svc"&&S.svcForm&&!$("#cal").classList.contains("on"))return leavePage(closeSvcForm);
  if(ev.key==="Escape"&&S.lfOpen&&!$("#cal").classList.contains("on")){lfToggle(false);document.querySelector("[data-act=lfopen]")?.focus()}
});

/* The phone's Back button (phone app): step out of what is open, then to Home. False: nothing left to close, so the app may leave the screen */
function goBack(){
  if($("#cal").classList.contains("on"))Cal.close();
  else if($("#sheet").classList.contains("on")){if($("#sheetBody button"))leaveSheet()}   /* a sheet without buttons is busy and stays */
  else if(!Auth.mode){if(!S.av||S.av==="in")return false;Account.dropLink();S.av="in";S.sync="";render()}
  else if(S.tab==="svc"&&S.svcForm)leavePage(closeSvcForm);
  else if(S.lfOpen)lfToggle(false);
  else if(S.tab!=="home")goTab(S.trail.at(-1)||"home");
  else return false;
  return true;
}

/* One tap renews the Google token (a tap lets the browser open Google's small window), then syncs. */
async function doReconnect(){
  if(S.reconnecting)return;
  S.reconnecting=true;S.sync="";render();
  try{await Auth.request(false);Track.ping();await SyncService.pull();S.sync="Synced with Google Drive ✓"}
  catch(err){Auth.needsReconnect=true;S.sync="Could not reconnect: "+err.message}
  S.reconnecting=false;refresh();
}
