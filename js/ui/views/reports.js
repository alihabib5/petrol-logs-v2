/* reports view */
function viewReports(){
  const d=S.data;let h="";
    const R=S.report||{items:[],t:{}},t=R.t,L=t.unit||UNITS.fuel;
    const stat=(v,l,main)=>`<div class="card stat ${main?"rep-main":""}"><div class="v num">${v}</div><div class="l">${l}</div></div>`;
    const kwh=`${(t.kwh||0).toFixed(1)} kWh`,litres=`${(t.litres||0).toFixed(1)} L`;
    const stats=stat(money(t.net||0),"Net cost"+(t.subsidy?` (after ${money(t.subsidy)} subsidy)`:""),true)+stat(t.fills||0,t.mixed?"Fill-ups and charges":L.Fill+"s")
      +stat(t.mixed?litres+" · "+kwh:L===UNITS.ev?kwh:litres,t.mixed?"Fuel and energy":L.bought)+(t.avg?stat(f1(t.avg,t.approx),"Avg "+L.eff,true):"");
    h=subTop("Reports")+`<div class="two"><div><label style="margin-top:0" for="rm_b">Month</label>${monthField("rm",S.month)}</div><div><label style="margin-top:0">Vehicle</label><select id="rv"><option value="*">All vehicles</option>${S.vehicles.map(v=>`<option value="${esc(v.id)}" ${v.id===S.rv?"selected":""}>${esc(v.plate)}</option>`).join("")}</select></div></div>
    <div class="grid">${stats}</div>
    <h2>By vehicle</h2><div class="card">${R.items.length?R.items.map(i=>`<div class="row"><div><div class="t">${esc(i.v.plate)}</div><div class="s num">${i.s.fills} ${i.s.fills===1?UL(i.v).fill:UL(i.v).fills} · ${i.s.litres.toFixed(1)} ${UL(i.v).u} · ${money(i.s.net)}</div></div><span class="pill num ${i.s.avg===null||i.s.approx?"na":""}" title="${UL(i.v).eff}">${f1(i.s.avg,i.s.approx)} <small>${UL(i.v).eff}</small></span></div>`).join(""):`<div class="empty">No vehicles yet.</div>`}</div>
    <h2>Download</h2><div class="btns"><button class="pri" data-act="pdf">Download PDF</button><button class="ghost" data-act="xlsx">Excel</button><button class="ghost" data-act="csv">CSV</button></div>`;
  return h;
}
