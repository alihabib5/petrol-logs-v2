/* home view */
/* the top of the gauge: a little above this vehicle's own best, so a good car and a good motorbike both look good */
const gaugeMax=(d,L)=>{const top=d.best||d.avg;return top?Math.ceil(top*1.15/5)*5:L.gauge};
/* What this vehicle needs next: the part, or the next service, with the fewest km left; null when nothing is tracked */
function nextDue(){
  const odo=svcLastOdo(),last=ServiceLogService.list(S.vid)[0];
  const parts=ServiceLogService.parts(S.vid).filter(p=>p.kmLeft!=null).map(p=>({name:p.name,left:p.kmLeft,used:p.used}));
  const from=last&&ServiceLogService.odoAt(last),visit=last&&last.nextKm!=null&&odo?[{name:"Next service",left:last.nextKm-odo,used:from!=null&&last.nextKm>from?(odo-from)/(last.nextKm-from):null}]:[];
  return [...parts,...visit].sort((a,b)=>a.left-b.left)[0]||null;
}
function dueHTML(){
  const n=nextDue();if(!n)return"";
  const km=`<span class="num nw">${Math.abs(n.left).toLocaleString()} km</span>`,st=n.left<=0?"bad":n.used>=.85?"soon":"good";
  return `<button class="card due ${st}" data-t="svc"><span class="due-i"><svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true">${IC.svc}</svg></span>
    <span class="due-t"><b>${esc(n.name)} ${n.left>0?"due in "+km:n.left===0?"due now":"overdue by "+km}</b>${n.used==null?"":`<span class="pd-bar ${st}"><i style="width:${Math.max(4,Math.min(n.used,1)*100)}%"></i></span>`}</span>${ico("M9 6l6 6-6 6")}</button>`;
}
/* notes = messages for the whole app (reconnect, waiting to sync); they go under the efficiency card, which is joined to the header */
function viewHome(notes=""){
  const d=S.data,L=UL(curV());
  let h=pageTop("Home",S.vid?`<button class="pri" data-act="addlog">${PLUS}${L.Fill}</button>`:"");
  if(!S.vid)return h+notes+`<div class="card empty">Add a vehicle to start tracking.<br><br><button class="pri" data-act="addcar">Add vehicle</button></div>`+ridesCard();
  const eff=n=>n==null?"–":f1(n,d.approx)+" "+L.eff,fig=(l,v)=>`<div class="fig"><span>${l}</span><b class="num">${v}</b></div>`;
  h+=`<div class="card eff"><div class="eff-m"><div class="eff-g">${gauge(d.avg,gaugeMax(d,L))}<div class="eff-n num" id="effN">${f1(d.avg,d.approx)}</div></div><div class="eff-u num" id="effU">${d.approx?"estimated":"average"} ${L.effLong}</div>
    ${d.approx?`<div class="hint">Estimated from odometer readings. ${L.twoFull}</div>`:""}</div><div class="eff-c">${chartHTML(d.avg,L)}</div></div>`;
  h+=notes+dueHTML();
  h+=`<div class="card figs">${fig("Last "+L.fill,eff(d.last))}${fig("Best",eff(d.best))}${fig("Cost per km",d.costKm?"Rs "+d.costKm.toFixed(1):"–")}
    ${fig(`Total spent${vType(curV())==="petrol"?" (after subsidy)":""}`,d.unknownCost&&!d.spend?"–":(d.unknownCost?"≥ ":"")+money(d.spend))}</div>`+ridesCard();
  if(d.unknownCost)h+=`<div class="card hint-card"><div><b>Home charging cost not set</b><small>Add your electricity rate${d.cap?"":" and battery size"} to see what home charging costs.</small></div><button class="ghost" data-evset="${esc(S.vid)}">Charging settings</button></div>`;
  return h;
}
