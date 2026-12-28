/* log view: fill-ups grouped by month. Tap one for its details (edit, delete, receipt); on phones swipe it left to delete; Select deletes several at once.
   Wide screens put each fill-up on one line with its buttons at the end. */
const PEN='<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M4 20h4L19 9l-4-4L4 16zM13 7l4 4" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/></svg>',CROSS='<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>',LENS='<svg class="dt-lens" viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><path d="M11 4a7 7 0 100 14 7 7 0 000-14zM20 20l-4-4" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>';
const LF0={q:"",tmin:"",tmax:"",type:"all",kmin:"",kmax:""};
const rowTotal=x=>x.src==="home"?x.cost:x.liters*x.price-(x.subsidy||0);   /* home charge: estimated cost, null when unknown */
const rowKmL=x=>x.eff!==null?x.eff:x.est;                       /* exact km/L, else the odometer estimate, else null */
const numOrNull=v=>{const s=String(v).trim();if(s==="")return null;const n=+s.replace(",",".");return Number.isFinite(n)?n:null};

/* all entries, newest first, numbered oldest = 1 */
function logAll(){return S.data?S.data.rows.map((x,i)=>({...x,n:i+1})).reverse():[]}
function logFiltered(){
  const f=S.lf,q=f.q.trim().toLowerCase().replace(/,/g,""),tmin=numOrNull(f.tmin),tmax=numOrNull(f.tmax),kmin=numOrNull(f.kmin),kmax=numOrNull(f.kmax);
  return logAll().filter(x=>{
    if(q&&!(x.date+" "+fmtDate(x.date)+" "+(x.odometer??"")).toLowerCase().includes(q))return false;
    if(f.type==="full"&&!x.full||f.type==="partial"&&x.full)return false;
    const t=rowTotal(x),k=rowKmL(x);
    if(tmin!==null&&t<tmin||tmax!==null&&t>tmax)return false;
    if((kmin!==null||kmax!==null)&&k===null)return false;          /* no km/L yet: can't match a km/L filter */
    if(kmin!==null&&k<kmin||kmax!==null&&k>kmax)return false;
    return true;
  });
}
const lfActive=()=>Object.keys(LF0).filter(k=>String(S.lf[k])!==String(LF0[k])).length;
/* one section per month with what it cost ("≥" when a home charge has no cost yet) */
function logMonths(list){
  return [...new Set(list.map(x=>x.date.slice(0,7)))].map(ym=>{
    const rows=list.filter(x=>x.date.startsWith(ym)),costs=rows.map(rowTotal),known=costs.filter(c=>c!=null);
    return{ym,rows,total:known.length?(known.length<costs.length?"≥ ":"")+money(known.reduce((s,c)=>s+c,0)):"–"};
  });
}

const qty=n=>+n.toFixed(2);                                       /* 29.3, 19.1: no trailing zeros */
const kmText=x=>x.odometer!=null?x.odometer.toLocaleString()+" km":"";
const totalText=x=>{const t=rowTotal(x);return t==null?"–":(x.src==="home"?"≈ ":"")+money(t)};
const effText=(x,L)=>x.eff!==null?x.eff.toFixed(1)+" "+L.eff:x.est?"~"+x.est.toFixed(1)+" "+L.eff:"";
const isPartial=x=>!x.full&&x.src!=="home";
const pendTag=x=>Outbox.has(x.id)?` <span class="pend-tag">Not synced</span>`:"";

function logRowHTML(x){
  const L=UL(curV()),id=esc(x.id),on=S.sel.has(x.id),day=fmtDate(x.date),nw=s=>`<span class="nw">${s}</span>`;
  const sub=[kmText(x),x.src==="home"?`<span class="lr-h">Home </span>${x.bs}% → ${x.be}%`:x.src==="public"?"Public":"",x.src==="home"?"":`${qty(x.liters)} ${L.u}`].filter(Boolean).map(nw).join(" · ");
  const more=x.src==="home"?(x.liters?` · ≈ ${qty(x.liters)} kWh`:""):` × Rs ${x.price}${x.subsidy?` − Rs ${x.subsidy} subsidy`:""}`;   /* wide screens only; phones have it in the details */
  const eff=effText(x,L)||(isPartial(x)?"":x.n===1?"First "+L.fill:"–");
  return `<li class="lr" data-id="${id}">${S.picking?"":`<button class="lr-del" data-del="${id}" tabindex="-1" aria-hidden="true">Delete</button>`}
  <button class="lr-f" ${S.picking?`data-pick="${id}" aria-pressed="${on}"`:`data-open="${id}" aria-haspopup="dialog"`}>${S.picking?`<span class="lr-c">${ico(TICK,16,3)}</span>`:""}
    <span class="lr-d"><b>${dayDate(x.date)}</b>${x.receipt?`<span class="lr-r" title="Has a receipt photo">${CLIP}</span>`:""}${pendTag(x)}</span> <b class="lr-t num">${totalText(x)}</b> <span class="lr-s num">${sub}<span class="lr-w">${more}</span></span> <span class="lr-k num" ${x.eff===null&&x.est?`title="Estimate from odometer readings"`:""}>${isPartial(x)?`<i class="part">Partial</i> `:""}${eff}</span></button>
  ${S.picking?"":`<span class="lr-a">${receiptLink(x.receipt)}<button class="ghost" aria-label="Edit ${L.fill} on ${day}" data-edit="${id}">${PEN}</button><button class="ghost" aria-label="Delete ${L.fill} on ${day}" data-del="${id}">${CROSS}</button></span>`}</li>`;
}
function logRowsHTML(list){
  if(!list.length)return `<div class="card empty">No ${UL(curV()).fills} match these filters.<br><br><button class="ghost" data-act="lfclear">Clear filters</button></div>`;
  return logMonths(list).map(m=>`<section class="lg"><h2 class="lg-h"><span>${fmtMonth(m.ym)}</span><span class="num">${m.total}</span></h2><ul class="card lg-l">${m.rows.map(logRowHTML).join("")}</ul></section>`).join("");
}
const logCountText=(n,all)=>n===all?`${all} ${all===1?UL(curV()).fill:UL(curV()).fills}`:`Showing ${n} of ${all}`;

/* everything about one fill-up or charge, with Edit and Delete */
function logDetailHTML(x){
  const L=UL(curV()),home=x.src==="home",total=rowTotal(x),fig=(l,v)=>v?`<div class="fig"><span>${l}</span><b class="num">${v}</b></div>`:"";
  return sheetTop(dayDate(x.date)+" "+x.date.slice(0,4))+`<div class="figs">${Outbox.has(x.id)?fig("Google Sheet","Not synced yet"):""}${fig("Total",total==null?"Not set":totalText(x))}
    ${x.src?fig("Charged at",home?"Home":"Public charger"):""}${evPct(x)?fig("Battery",`${x.bs}% → ${x.be}%`):""}${home?fig("Energy",x.liters?`≈ ${qty(x.liters)} kWh`:""):fig(L===UNITS.fuel?"Litres":"Energy",qty(x.liters)+" "+L.u)+fig("Price per "+L.per,"Rs "+x.price)}
    ${x.subsidy?fig("Subsidy","Rs "+x.subsidy.toLocaleString()):""}${fig("Odometer",kmText(x)||"–")}${fig("Efficiency",effText(x,L)||"–")}${home?"":fig(L===UNITS.fuel?"Tank":"Battery level",x.full?L.full:"Partial")}</div>
  ${x.receipt?`<a class="lnkbtn" href="${Receipt.link(x.receipt)}" target="_blank" rel="noopener">View receipt</a>`:""}
  <div class="two sh-b"><button class="ghost danger" data-del="${esc(x.id)}">${ico(BIN,18)}Delete</button><button class="pri" data-edit="${esc(x.id)}">${PEN}Edit</button></div>`;
}
function logSheet(id){const x=logAll().find(r=>r.id===id);if(x)sheet(logDetailHTML(x))}

/* redraw only the rows and the count, so typing in a filter never loses focus */
function drawLog(){
  const list=logFiltered();
  $("#dtBody").innerHTML=logRowsHTML(list);
  $("#dtCount").textContent=logCountText(list.length,logAll().length);
  const c=lfActive();$("#lfN").textContent=c?` · ${c}`:"";$("#lfClr").hidden=!c;
}
/* selecting: rows and buttons change in place, so keyboard focus stays on the row */
const selCount=()=>S.sel.size+" selected";
const allPicked=()=>{const l=logFiltered();return l.length>0&&l.every(x=>S.sel.has(x.id))};
function drawSel(){
  document.querySelectorAll("#dtBody [data-pick]").forEach(b=>b.setAttribute("aria-pressed",S.sel.has(b.dataset.pick)));
  $("#dtCount").textContent=selCount();$("#dtDel").disabled=!S.sel.size;$("#dtAll").textContent=allPicked()?"Select none":"Select all";
}
function logPickBarHTML(){
  return `<div class="dt-bar"><span id="dtCount" class="num" role="status">${selCount()}</span><span class="dt-bt"><button class="ghost" id="dtAll" data-act="lfall">${allPicked()?"Select none":"Select all"}</button><button class="ghost" data-act="lfsel0">Cancel</button><button class="ghost danger" id="dtDel" data-act="lfdel" ${S.sel.size&&!S.deleting?"":"disabled"} ${S.deleting?`aria-busy="true"`:""}>${S.deleting?"Deleting…":"Delete"}</button></span></div>`;
}
function logBarHTML(list,all){
  const f=S.lf,c=lfActive(),L=UL(curV());
  return `<div class="dt-bar"><span id="dtCount" class="num" role="status">${logCountText(list.length,all.length)}</span>
      <span class="dt-bt"><button class="ghost dt-clr" id="lfClr" data-act="lfclear" ${c?"":"hidden"}>Clear</button><button class="ghost" id="dtPick" data-act="lfpick">Select</button><button class="ghost dt-ftog" data-act="lfopen" aria-haspopup="true" aria-expanded="${S.lfOpen}" aria-controls="lfPanel">${ico("M4 7h16M7 12h10M10 17h4",18)}Filter<span id="lfN">${c?` · ${c}`:""}</span></button></span>
      <div class="dt-fil ${S.lfOpen?"open":""}" id="lfPanel" role="group" aria-label="Filters">
      <div class="dt-f dt-f-q"><label for="lf_q">Search</label><div class="dt-sw">${LENS}<input id="lf_q" type="search" inputmode="search" placeholder="Date or km" value="${esc(f.q)}" autocomplete="off"></div></div>
      <div class="dt-f dt-f-w"><label for="lf_type">Type</label><select id="lf_type"><option value="all" ${f.type==="all"?"selected":""}>All</option><option value="full" ${f.type==="full"?"selected":""}>${L.full}</option><option value="partial" ${f.type==="partial"?"selected":""}>Partial</option></select></div>
      <div class="dt-f"><label for="lf_tmin">Total (Rs)</label><div class="pair"><input id="lf_tmin" type="number" inputmode="decimal" min="0" placeholder="Min" value="${esc(f.tmin)}" aria-label="Minimum total"><input id="lf_tmax" type="number" inputmode="decimal" min="0" placeholder="Max" value="${esc(f.tmax)}" aria-label="Maximum total"></div></div>
      <div class="dt-f"><label for="lf_kmin">${L.eff}</label><div class="pair"><input id="lf_kmin" type="number" inputmode="decimal" min="0" step="0.1" placeholder="Min" value="${esc(f.kmin)}" aria-label="Minimum ${L.eff}"><input id="lf_kmax" type="number" inputmode="decimal" min="0" step="0.1" placeholder="Max" value="${esc(f.kmax)}" aria-label="Maximum ${L.eff}"></div></div>
        <div class="dt-ff"><button class="ghost" data-act="lfclear">Clear filters</button><button class="pri" data-act="lfclose">Done</button></div>
      </div></div>`;
}

function viewLog(){
  const L=UL(curV()),all=logAll(),ids=new Set(all.map(x=>x.id));
  S.sel=new Set([...S.sel].filter(id=>ids.has(id)));if(!all.length)S.picking=false;
  const h=pageTop(L.log,S.vid?`<button class="pri" data-act="addlog">${PLUS}${L.Fill}</button>`:"");
  if(!S.vid)return h+`<div class="card empty">Add a vehicle to start tracking.<br><br><button class="pri" data-act="addcar">Add vehicle</button></div>`;
  if(!all.length)return h+`<div class="card empty">No ${L.fills} yet. Use the ${L.Fill} button to add your first one.</div>`;
  const list=logFiltered();
  return h+(S.picking?logPickBarHTML():logBarHTML(list,all))+`<div id="dtBody">${logRowsHTML(list)}</div>`;
}
