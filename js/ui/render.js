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
  S.entering=view!==S.view;S.view=view;if(S.entering){S.lfOpen=false;S.picking=false;S.sel=new Set()} /* the filter dropdown and selecting start closed on every visit */ /* a view change animates in; re-rendering the same view does not replay it */
  document.querySelector(".tabs").style.display=Auth.mode?"":"none";
  app.classList[Auth.mode?"remove":"add"]("landing");
  document.querySelectorAll('meta[name="theme-color"]').forEach(m=>{m.dataset.c=m.dataset.c||m.content;m.content=Auth.mode?m.dataset.c:"#173e2f"});  /* the sign-in screen is all brand green */
  if(!Auth.mode){renderSide();$("#tabs").innerHTML="";app.classList.remove("enter");app.innerHTML=viewLogin();return settle(app)}
  renderBar();renderSide();app.dataset.view=S.tab;
  if(S.tab==="svc"&&S.svcForm&&app.querySelector(".pt-form")){        /* a service form being filled stays as typed; only the reconnect banner updates */
    const old=app.querySelector(".recon"),b=reconnectBanner();
    if(old)old.outerHTML=b;else if(b)app.insertAdjacentHTML("afterbegin",b);
    return;
  }
  const views={home:viewHome,log:viewLog,svc:viewService,rep:viewReports,cars:viewVehicles,rides:viewRides,srv:viewAccount};
  app.innerHTML=reconnectBanner()+pendingBanner()+connectBanner()+views[S.tab]();
  if(S.tab==="svc"&&S.svcForm){bindSvcForm(app);if(S.entering||!app.dataset.formOpen)setTimeout(()=>$("#s_o")?.focus(),30)}
  app.dataset.formOpen=S.tab==="svc"&&S.svcForm?"1":"";
  if(S.tab==="home")bindChart();
  app.classList[S.entering?"add":"remove"]("enter");
  if(S.entering)[...app.children].forEach((c,i)=>c.style.setProperty("--d",Math.min(i,8)*.06+"s"));
  settle(app);
}
/* Phone bottom bar: two pages, the add button, two pages. The same buttons stay in the DOM, so the highlight can transition */
function renderBar(){
  const bar=$("#tabs");
  if(!bar.children.length){
    const b=BAR.map(k=>`<button data-t="${k}"><svg viewBox="0 0 24 24" aria-hidden="true">${IC[k]}</svg>${TABS.find(t=>t[0]===k)[1]}</button>`);
    bar.innerHTML=[...b.slice(0,2),`<button class="tb-add" id="barAdd">${ico("M12 5v14M5 12h14",26,2.6)}<span></span></button>`,...b.slice(2)].join("");
  }
  bar.querySelectorAll("[data-t]").forEach(b=>b.dataset.t===S.tab?b.setAttribute("aria-current","page"):b.removeAttribute("aria-current"));
  const add=$("#barAdd"),label=S.vid?UL(curV()).Fill:"Vehicle";
  add.dataset.act=S.vid?"addlog":"addcar";add.setAttribute("aria-label","Add "+label.toLowerCase());add.lastElementChild.textContent=label;
}
/* Elements that carry data-to start at an "empty" value (gauge arc, chart bars); one frame later they move to the real value so the CSS transition runs */
function settle(app){
  requestAnimationFrame(()=>requestAnimationFrame(()=>app.querySelectorAll("[data-to]").forEach(e=>{e.style.setProperty(e.dataset.prop,e.dataset.to)})));
}
