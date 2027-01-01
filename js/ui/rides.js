/* Rides: what the buttons do (data-ride="action:app" or "action:ride id"), and the quiet fetch when Safri opens */
const pause=ms=>new Promise(r=>setTimeout(r,ms));                    /* so a very quick fetch does not flash */
const nowHM=()=>{const d=new Date();return String(d.getHours()).padStart(2,"0")+":"+String(d.getMinutes()).padStart(2,"0")};
async function rideFetch(quiet){
  if(RideUI.busy)return;
  RideUI.busy=true;RideUI.err="";if(S.tab==="rides")render();
  let r={added:0,errors:[]};
  try{[r]=await Promise.all([RideService.fetch(),pause(quiet?0:600)])}catch(e){r.errors=[e.message]}
  RideUI.busy=false;RideUI.err=r.errors.join(". ");
  if(S.tab==="rides"||S.tab==="home")render();
  if(r.added)toast(r.added===1?"1 new ride added":r.added+" new rides added",null,5000);
  else if(!quiet&&!r.errors.length)toast("No new rides",null,4000);
}
/* never while a form is open: drawing the page again would lose what was typed */
const rideAuto=()=>{if(RideService.stale()&&!$("#sheet").classList.contains("on"))return rideFetch(true)};
async function rideConnect(app){
  sheet(rideWaitHTML(app));
  try{
    const[r]=await Promise.all([RideService.connect(app),pause(900)]);
    RideUI.err="";render();sheet(rideDoneHTML(app,r));
  }catch(e){sheet(rideConsentHTML(app));$("#sheetBody #ferr").textContent=e.message}
}
const RIDE_DO={
  add:()=>sheet(rideFormHTML()),
  open:id=>{const r=RideService.get(id);if(r)sheet(rideDetailHTML(r))},
  edit:id=>{const r=RideService.get(id);if(r)sheet(rideFormHTML(r))},
  del:async id=>{
    const r=RideService.get(id),row=[...document.querySelectorAll(".rd")].find(x=>x.dataset.id===id);if(!r)return;
    closeSheet();row?.classList.add("busy");
    try{
      await RideService.remove(id);
      toast("Ride deleted",{label:"Undo",run:async()=>{await RideService.restore(r);render()}});
      await rowLeaves(row);
    }catch(e){oops(e.message,()=>RIDE_DO.del(id))}
    render();
  },
  save:async(id,btn)=>{
    if(btn.disabled)return;btn.disabled=true;$("#sheetBody #ferr").textContent="";
    try{
      const b={app:$("#sheetBody [data-ridepick][aria-pressed=true]").dataset.ridepick,date:$("#rd_dt").value,price:$("#rd_pr").value,km:$("#rd_km").value,from:$("#rd_fr").value,to:$("#rd_to").value};
      const r=id?await RideService.update(id,b):await RideService.addManual({...b,time:nowHM()});
      closeSheet();render();toast((id?"Ride updated · ":"Ride added · ")+money(r.price),null,5000);
    }catch(e){btn.disabled=false;showErr($("#sheetBody"),e.message)}
  },
  next:()=>sheet(rideConsentHTML(RideUI.pick)),
  consent:app=>sheet(rideConsentHTML(app)),
  agree:app=>ridesDemo()?sheet(rideStandInHTML(app)):rideConnect(app),
  allow:rideConnect,
  fetch:()=>rideFetch(false),
  show:app=>{RideUI.show=app;render();document.querySelector(`[data-ride="show:${app}"]`)?.focus({preventScroll:true})},
  manage:app=>sheet(rideManageHTML(app)),
  drop:async(app,btn)=>{
    btn.disabled=true;
    try{await RideService.disconnect(app,$("#rd_e").checked);closeSheet();render();toast(rideApp(app)+" disconnected",null,5000)}
    catch(e){btn.disabled=false;$("#sheetBody #ferr").textContent=e.message}
  },
  off:()=>{try{["links","list"].forEach(k=>localStorage.removeItem(RideService.key(k)));localStorage.removeItem(RIDE_PREVIEW)}catch(e){}location.href=location.pathname}
};
document.addEventListener("click",e=>{const b=e.target.closest("[data-ride]");if(!b||b.disabled)return;const[act,...arg]=b.dataset.ride.split(":");RIDE_DO[act]?.(arg.join(":"),b)});
document.addEventListener("change",e=>{if(e.target.id==="rd_app")RideUI.pick=e.target.value});
document.addEventListener("click",e=>{const p=e.target.closest("[data-ridepick]");if(!p)return;RideUI.pick=p.dataset.ridepick;p.parentElement.querySelectorAll("[data-ridepick]").forEach(b=>b.setAttribute("aria-pressed",b===p?"true":"false"))});
document.addEventListener("visibilitychange",()=>{if(!document.hidden)rideAuto()});
