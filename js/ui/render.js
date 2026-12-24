/* Data refresh + page render */
async function refresh(){
  S.vehicles=await api("GET","/vehicles");
  if(!S.vehicles.find(v=>v.id===S.vid))S.vid=S.vehicles[0]?.id||null;
  S.data=S.vid?await api("GET","/analytics?vehicle="+encodeURIComponent(S.vid)):null;
  S.svc=S.vid?await api("GET","/services?vehicle="+encodeURIComponent(S.vid)):[];
  S.report=await api("GET","/reports?month="+S.month+"&vehicle="+encodeURIComponent(S.rv));
  render();
  Reminder.flush();                                             /* emails that could not be sent earlier; does nothing when none wait */
}

function render(){
  const app=$("#app"),view=Auth.mode?S.tab:"login";
  S.entering=view!==S.view;S.view=view;if(S.entering)S.lfOpen=false; /* the filter dropdown starts closed on every visit */ /* a view change animates in; re-rendering the same view does not replay it */
  document.querySelector(".tabs").style.display=Auth.mode?"":"none";
  app.classList[Auth.mode?"remove":"add"]("landing");
  document.querySelectorAll('meta[name="theme-color"]').forEach(m=>{m.dataset.c=m.dataset.c||m.content;m.content=Auth.mode?m.dataset.c:"#173e2f"});  /* the sign-in screen is all brand green */
  if(!Auth.mode){renderSide();$("#tabs").innerHTML="";app.classList.remove("enter");app.innerHTML=viewLogin();return settle(app)}
  const tabs=$("#tabs");
  if(!tabs.children.length)tabs.innerHTML=TABS.map(([k,l])=>`<button role="tab" data-t="${k}"><svg viewBox="0 0 24 24">${IC[k==="cars"?"car":k]}</svg>${l}</button>`).join("");
  tabs.querySelectorAll("button").forEach(b=>b.setAttribute("aria-selected",b.dataset.t===S.tab)); /* same buttons stay in the DOM, so the highlight can transition */
  renderSide();app.dataset.view=S.tab;
  if(S.tab==="svc"&&S.svcForm&&app.querySelector(".pt-form")){        /* a service form being filled stays as typed; only the reconnect banner updates */
    const old=app.querySelector(".recon"),b=reconnectBanner();
    if(old)old.outerHTML=b;else if(b)app.insertAdjacentHTML("afterbegin",b);
    return;
  }
  const views={home:viewHome,log:viewLog,svc:viewService,rep:viewReports,cars:viewVehicles,srv:viewAccount};
  app.innerHTML=reconnectBanner()+pendingBanner()+connectBanner()+views[S.tab]();
  if(S.tab==="svc"&&S.svcForm){bindSvcForm(app);if(S.entering||!app.dataset.formOpen)setTimeout(()=>$("#s_o")?.focus(),30)}
  app.dataset.formOpen=S.tab==="svc"&&S.svcForm?"1":"";
  if(S.tab==="log"&&$("#dtBody"))drawLog(); /* sets the select-all checkbox state */
  app.classList[S.entering?"add":"remove"]("enter");
  if(S.entering)[...app.children].forEach((c,i)=>c.style.setProperty("--d",Math.min(i,8)*.06+"s"));
  settle(app);
}
/* Elements that carry data-to start at an "empty" value (gauge arc, chart bars); one frame later they move to the real value so the CSS transition runs */
function settle(app){
  requestAnimationFrame(()=>requestAnimationFrame(()=>app.querySelectorAll("[data-to]").forEach(e=>{e.style.setProperty(e.dataset.prop,e.dataset.to)})));
}
