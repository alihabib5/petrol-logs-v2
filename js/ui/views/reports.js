/* reports view */
/* A month with no fill-ups: say so, and offer the newest month that has some. rows of zeros looked like lost records */
function repEmpty(){
  const box=(title,text,btn)=>`<div class="card pt-empty" style="margin-top:16px"><b>${title}</b><p>${text}</p>${btn}</div>`;
  const shown=S.vehicles.filter(v=>S.rv==="*"||v.id===S.rv),fills=[...new Set(shown.map(v=>UL(v).fills))].join(" or ");
  const last=shown.flatMap(v=>FuelLogService.list(v.id)).map(l=>l.date.slice(0,7)).sort().at(-1);
  if(last)return box(`No ${fills} in ${fmtMonth(S.month)}`,`Your records are safe. The newest are in ${fmtMonth(last)}.`,`<button class="pri" data-month="${last}">Show ${fmtMonth(last)}</button>`);
  return box(`No ${fills} yet`,"Each month's cost and efficiency show here once you start logging.",shown.some(v=>v.id===S.vid)?`<button class="pri" data-act="addlog">${PLUS}New ${UL(curV()).fill}</button>`:"");
}
function viewReports(){
  let h="";
    if(!S.vehicles.length)return subTop("Reports")+`<div class="card pt-empty"><b>No vehicles yet</b><p>Add a vehicle and log its fill-ups. Each month's cost shows here.</p><button class="pri" data-act="addcar">Add vehicle</button></div>`;
    const R=S.report||{items:[],t:{}},t=R.t,L=t.unit||UNITS.fuel;
    const stat=(v,l,main)=>`<div class="card stat ${main?"rep-main":""}"><div class="v num">${v}</div><div class="l">${l}</div></div>`;
    const kwh=`${(t.kwh||0).toFixed(1)} kWh`,litres=`${(t.litres||0).toFixed(1)} L`;
    const stats=stat(money(t.net||0),"Net cost"+(t.subsidy?` (after ${money(t.subsidy)} subsidy)`:""),true)+stat(t.fills||0,t.mixed?"Fill-ups and charges":L.Fill+"s")
      +stat(t.mixed?litres+" · "+kwh:L===UNITS.ev?kwh:litres,t.mixed?"Fuel and energy":L.bought)+(t.avg?stat(f1(t.avg,t.approx),"Avg "+L.eff,true):"");
    h=subTop("Reports")+`<div class="two"><div><label style="margin-top:0" for="rm_b">Month</label>${monthField("rm",S.month)}</div><div><label style="margin-top:0" for="rv">Vehicle</label><select id="rv"><option value="*">All vehicles</option>${S.vehicles.map(v=>`<option value="${esc(v.id)}" ${v.id===S.rv?"selected":""}>${esc(v.plate)}</option>`).join("")}</select></div></div>`;
    if(!R.items.some(i=>i.rows.length))return h+repEmpty();
    h+=`<div class="grid">${stats}</div>
    <h2>By vehicle</h2><div class="card">${R.items.map(i=>`<div class="row"><div><div class="t">${esc(i.v.plate)}</div><div class="s num">${i.s.fills} ${i.s.fills===1?UL(i.v).fill:UL(i.v).fills} · ${i.s.litres.toFixed(1)} ${UL(i.v).u} · ${money(i.s.net)}</div></div><span class="pill num ${i.s.avg===null||i.s.approx?"na":""}" title="${UL(i.v).eff}">${f1(i.s.avg,i.s.approx)} <small>${UL(i.v).eff}</small></span></div>`).join("")}</div>
    <h2>Download</h2><div class="btns"><button class="pri" data-act="pdf">Download PDF</button><button class="ghost" data-act="xlsx">Excel</button><button class="ghost" data-act="csv">CSV</button></div>`;
  return h;
}
