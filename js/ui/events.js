/* Click / change handlers, sync */
document.addEventListener("click",async e=>{
  if(S.lfOpen&&!e.target.closest("#lfPanel,[data-act=lfopen]"))lfToggle(false);
  const t=e.target.closest("button,.sheet-bg");if(!t)return;
  if(t.id==="sheet"&&e.target===t)return closeSheet();
  if(t.dataset.av){Account.dropLink();S.av=t.dataset.av;S.aerr="";S.sync="";return render()}                      /* sign-in screen: Sign in / Create account / Forgot password */
  if(t.dataset.t){S.tab=t.dataset.t;S.svcForm=null;S.flash="";scrollTo(0,0);return render()}
  if(t.dataset.theme){Prefs.set("theme",t.dataset.theme);return render()}
  if(t.dataset.del){const rec=findLog(t.dataset.del);try{await api("DELETE","/logs/"+t.dataset.del);if(rec)undoToast([rec])}catch(e){alert(e.message)}return refresh()}
  if(t.dataset.rmcar){if(confirm("Remove this vehicle and all its entries?")){try{await api("DELETE","/vehicles/"+encodeURIComponent(t.dataset.rmcar))}catch(e){alert(e.message)}refresh()}return}
  if(t.dataset.cal)return Cal.open(t);
  if(t.dataset.evset)return evForm(S.vehicles.find(v=>v.id===t.dataset.evset));
  if(t.dataset.act==="lfopen"){lfToggle(!S.lfOpen);if(S.lfOpen)setTimeout(()=>$("#lf_q")?.focus(),30);return}
  if(t.dataset.act==="lfclose"){lfToggle(false);document.querySelector("[data-act=lfopen]")?.focus();return}
  if(t.dataset.act==="lfclear"){S.lf={...LF0};$("#lf_q").value="";["tmin","tmax","kmin","kmax"].forEach(k=>$("#lf_"+k).value="");$("#lf_type").value="all";drawLog();return}
  if(t.dataset.act==="lfsel0"){S.sel.clear();document.querySelectorAll("#dtBody .dt-ck").forEach(c=>{c.checked=false;c.closest(".dt-r").classList.remove("on")});drawSel();return}
  if(t.dataset.act==="lfdel"){
    const ids=[...S.sel];if(!ids.length||S.deleting)return;
    if(!confirm("Delete "+ids.length+" "+(ids.length>1?UL(curV()).fills:UL(curV()).fill)+"? This cannot be undone."))return;
    S.deleting=true;drawLog();
    const gone=[];
    for(const id of ids){const rec=findLog(id);try{await api("DELETE","/logs/"+id);S.sel.delete(id);if(rec)gone.push(rec)}catch(err){alert(err.message);break}}
    S.deleting=false;if(gone.length)undoToast(gone);refresh();return}
  if(t.dataset.edit)return logForm(S.data.rows.find(x=>x.id===t.dataset.edit));
  if(t.dataset.sedit){S.svcForm=t.dataset.sedit;S.flash="";S.tab="svc";scrollTo(0,0);return render()}
  if(t.dataset.sdel){const x=S.svc.find(s=>s.id===t.dataset.sdel);if(!x||!confirm("Delete the service on "+fmtDate(x.date)+"? This cannot be undone."))return;
    try{await api("DELETE","/services/"+x.id);S.flash="Service on "+fmtDate(x.date)+" deleted"}catch(e){alert(e.message)}return refresh()}
  const a=t.dataset.act;if(!a)return;
  if(a==="close")closeSheet();
  if(a==="showpw"){const ids=t.dataset.for==="a_p"?["a_p","a_c"]:[t.dataset.for],show=t.getAttribute("aria-pressed")!=="true";ids.forEach(i=>{const el=$("#"+i);if(el)el.type=show?"text":"password"});
    t.setAttribute("aria-pressed",show);t.textContent=show?"Hide":"Show";t.setAttribute("aria-label",show?"Hide password":"Show password")}
  if(a==="opentut")openTutorial(0);
  if(a==="tut-next"){S.tut++;renderTut()}
  if(a==="tut-back"){S.tut--;renderTut()}
  if(a==="tut-connect")connectSheet();
  if(a==="disconnect")disconnectSheet();
  if(a==="backup")downloadBackup();
  if(a==="restorepick")$("#rs_f").click();
  if(a==="dorestore")guard(()=>runRestore(t));
  if(a==="addlog")logForm();
  if(a==="addcar")carForm();
  if(a==="saveev")guard(async()=>{await api("PUT","/vehicles/"+encodeURIComponent(t.dataset.id),{cap:$("#e_c").value,rate:$("#e_r").value});closeSheet();refresh()});
  if(a==="addsvc"){S.svcForm="new";S.flash="";S.tab="svc";scrollTo(0,0);return render()}
  if(a==="svccancel"){S.svcForm=null;return render()}
  if(a==="side"){S.side=!S.side;try{localStorage.setItem("petrol-side",S.side?"1":"0")}catch(e){}return renderSide()}
  if(a==="savesvc"){
    if(t.disabled)return;t.disabled=true;$("#ferr").textContent="";
    try{const id=t.dataset.id,body=readSvcForm($("#app"),S.vid);
      ServiceLogService.build(body,id||"check");                      /* check first, so a photo is never uploaded for a service that is refused */
      const old=id?S.svc.find(x=>x.id===id):null,pic=$("#s_rc")&&$("#s_rc").files[0];let rcErr="";body.receipt=old&&old.receipt||"";
      if(pic)try{body.receipt=await Receipt.upload(pic,Receipt.name(S.vid,body.date,"workshop"))}catch(err){rcErr=err.message}
      const r=await api(id?"PUT":"POST",id?"/services/"+id:"/services",body);
      S.svcForm=null;S.flash=(rcErr?`<b>Receipt photo not uploaded:</b> ${esc(rcErr)}. Edit the service to try again. `:"")+`<b>Service ${id?"updated":"saved"}.</b> ${fmtDate(r.date)} · Total ${money(r.total)}${r.items.length?` (service charge ${money(r.charge)} + ${r.items.length} product${r.items.length>1?"s":""} ${money(svcItemsTotal(r.items))})`:""}`;scrollTo(0,0);refresh()}
    catch(err){t.disabled=false;$("#ferr").textContent=err.message}
    return}
  if(a==="savelog")guard(async()=>{const sb=$("#f_sub"),sub=!!(sb&&sb.checked),src=t.dataset.src||"";if(sub&&!(+$("#f_s").value>0))throw new Error("Enter the subsidy amount, or switch the subsidy off");const id=t.dataset.id;
    const body={vehicleId:S.vid,date:$("#f_d").value,odometer:$("#f_o").value,liters:$("#f_l").value,price:$("#f_p").value,subsidy:sub?$("#f_s").value:0,full:$("#f_f").checked,
      src,bs:src?$("#f_bs").value:"",be:src?$("#f_be").value:""};
    FuelLogService.build(body,id||"check",id);                      /* check the entry first, so a photo is never uploaded for an entry that is refused */
    const old=id?S.data.rows.find(x=>x.id===id):null,pic=$("#f_rc")&&$("#f_rc").files[0];let rcErr="";body.receipt=old&&old.receipt||"";
    if(pic)try{body.receipt=await Receipt.upload(pic,Receipt.name(S.vid,body.date,"fuel"))}catch(err){rcErr=err.message}
    await api(id?"PUT":"POST",id?"/logs/"+id:"/logs",body);
    if(src)try{localStorage.setItem("petrol-src",src)}catch(e){}
    closeSheet();await refresh();
    if(rcErr)alert("Saved, but the receipt photo was not uploaded: "+rcErr+"\nEdit the entry to try again.")});
  if(a==="savecar")guard(async()=>{const v=await api("POST","/vehicles",{name:$("#c_n").value.trim(),plate:$("#c_p").value.trim(),type:$("#c_t").value});S.vid=v.id;closeSheet();refresh()});
  if(a==="signin")doSignIn();
  if(a==="local"){Auth.mode="local";localStorage.setItem("petrol-mode","local");S.sync="";DB.load();refresh()}
  if(a==="signout"){Auth.signOut();S.sync="";S.vid=null;refresh()}
  if(a==="pull")doSync();
  if(a==="reconnect")doReconnect();
  if(["xlsx","pdf","csv"].includes(a))exportReport(a).catch(err=>alert(err.message));
});
document.addEventListener("input",e=>{
  const i=e.target.id;
  if(i&&i.startsWith("lf_")){S.lf[i.slice(3)]=e.target.value;drawLog()}
});
document.addEventListener("change",e=>{
  const i=e.target.id;
  if(i==="rs_f")return startRestore(e.target);
  if(e.target.dataset&&e.target.dataset.row){const on=e.target.checked;on?S.sel.add(e.target.dataset.row):S.sel.delete(e.target.dataset.row);e.target.closest(".dt-r").classList.toggle("on",on);drawSel();return}
  if(i==="dt_all"){const on=e.target.checked;logFiltered().forEach(x=>on?S.sel.add(x.id):S.sel.delete(x.id));document.querySelectorAll("#dtBody .dt-ck").forEach(c=>{c.checked=on;c.closest(".dt-r").classList.toggle("on",on)});drawSel();return}
  if(i==="mail"){Prefs.set("mail",e.target.checked);return}
  if(i==="cur"){Prefs.set("cur",e.target.value);render()}
  if(i==="veh"){S.vid=e.target.value;S.sel.clear();S.flash="";refresh()}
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

function lfToggle(open){
  S.lfOpen=open;const p=$("#lfPanel");if(!p)return;
  p.classList.toggle("open",open);document.querySelector("[data-act=lfopen]")?.setAttribute("aria-expanded",open);
}
document.addEventListener("keydown",ev=>{
  if(ev.key==="Escape"&&S.tab==="svc"&&S.svcForm&&!$("#cal").classList.contains("on")){S.svcForm=null;return render()}
  if(ev.key==="Escape"&&S.lfOpen&&!$("#cal").classList.contains("on")){lfToggle(false);document.querySelector("[data-act=lfopen]")?.focus()}
});

/* One tap renews the Google token (a tap lets the browser open Google's small window), then syncs. */
async function doReconnect(){
  if(S.reconnecting)return;
  S.reconnecting=true;S.sync="";render();
  try{await Auth.request(false);Track.ping();await SyncService.pull();S.sync="Synced with Google Drive ✓"}
  catch(err){Auth.needsReconnect=true;S.sync="Could not reconnect: "+err.message}
  S.reconnecting=false;refresh();
}
