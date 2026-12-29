/* Service form, shared by the phone app (bottom sheet) and the portal (main panel).
   Fields: date, odometer, work done, service charge, products bought outside the workshop (name, qty, unit price)
   with an optional "replace every N km" per product (filled in from this vehicle's history or the usual interval
   when a product name is entered), and an optional next-service reminder. The totals update as you type; the saved total is worked out again by ServiceLogService. */
const SVC_WORK=["General service","Oil change","Tuning","Brake service","Wheel alignment","AC service","Battery check"];
const SVC_PRODUCTS=["Engine oil","Oil filter","Air filter","Fuel filter","Spark plug","Brake pads","Coolant","Battery","Tyre","Wiper blades","Gear oil","Brake oil"];
const svcSummary=x=>x.work||x.items.map(i=>i.name).join(", ")||"Service";
const svcLastOdo=()=>S.vid?ServiceLogService.odo(S.vid):0;

function svcItemRow(it){
  return `<div class="si-r"><input class="si-n" list="s_pl" maxlength="80" autocomplete="off" placeholder="Product, e.g. Engine oil" aria-label="Product name" value="${it?esc(it.name):""}">
  <input class="si-q num" type="number" inputmode="decimal" step="any" min="0" aria-label="Quantity" placeholder="1" value="${it?it.qty:""}">
  <input class="si-p num" type="number" inputmode="decimal" step="0.01" min="0" aria-label="Unit price (${Prefs.sym()})" placeholder="Price" value="${it?it.price:""}">
  <span class="si-t num" aria-label="Line total">${money(0)}</span>
  <button type="button" class="ghost si-x" data-si="rm" aria-label="Remove product">${BIN_SM}</button>
  <div class="si-e"><span>Replace every</span><input class="si-ek num" type="number" inputmode="numeric" min="0" step="100" aria-label="Replace every (km)" placeholder="km" value="${it&&it.everyKm?it.everyKm:""}"><span>km</span><small class="si-eh" aria-live="polite"></small></div></div>`;
}
const BIN_SM=ico(BIN,18);

function svcFormHTML(e){
  const odo=svcLastOdo(),rem=!!(e&&e.nextKm!=null),items=e&&e.items.length?e.items:[null];
  return `<div class="two"><div><label for="s_d_b">Service date</label>${dateField("s_d",e?e.date:todayISO())}</div>
  <div><label for="s_o">Odometer (km)</label><input id="s_o" type="number" inputmode="numeric" min="0" placeholder="${odo?"Last: "+odo:"Optional"}" value="${e&&e.odometer!=null?e.odometer:""}"></div></div>
  <label for="s_w">Work done</label><input id="s_w" list="s_wl" maxlength="200" autocomplete="off" placeholder="e.g. Oil change, tuning" value="${e?esc(e.work):""}">
  <datalist id="s_wl">${SVC_WORK.map(w=>`<option value="${w}">`).join("")}</datalist><datalist id="s_pl">${SVC_PRODUCTS.map(w=>`<option value="${w}">`).join("")}</datalist>
  <label for="s_c">Service charge (${Prefs.sym()}) <span style="font-weight:500">(workshop labour, optional)</span></label><input id="s_c" class="num" type="number" inputmode="decimal" step="0.01" min="0" placeholder="0" value="${e&&e.charge?e.charge:""}">
  <div class="si"><div class="si-h"><b>Products bought</b><span>Bought outside the workshop for this service</span></div>
  <div class="si-cols" aria-hidden="true"><span>Product</span><span>Qty</span><span>Unit price</span><span>Amount</span><span></span></div>
  <div id="s_items">${items.map(svcItemRow).join("")}</div>
  <button type="button" class="ghost si-add" data-si="add">+ Add product</button></div>
  <div class="card si-sum"><div><span>Service charge</span><b class="num" id="s_tc">${money(0)}</b></div><div><span>Products</span><b class="num" id="s_tp">${money(0)}</b></div><div class="si-tot"><span>Total</span><b class="num" id="s_tt">${money(0)}</b></div></div>
  <div class="sw"><label id="s_rl" for="s_r">Remind me of the next service</label><input id="s_r" type="checkbox" role="switch" aria-labelledby="s_rl" ${rem?"checked":""}></div>
  <div id="s_rw" ${rem?"":"hidden"}><label for="s_k">Next service at (km)</label><input id="s_k" type="number" inputmode="numeric" min="0" aria-describedby="s_kh" placeholder="${odo?"e.g. "+(odo+3000):"e.g. 15000"}" value="${e&&e.nextKm!=null?e.nextKm:""}">
  <div class="hint" id="s_kh">${odo?"Now at "+odo.toLocaleString()+" km. ":""}The km come from your fuel logs. ${Reminder.on()?"When a log reaches this km, we email you at "+esc(Auth.user.email||"your address")+".":"When a log reaches this km, it shows as due on the Service page."}</div></div>
  ${receiptField(e,"s_rc")}
  <div class="err" id="ferr" role="alert"></div>`;
}

/* live totals, add/remove product rows; root = the element holding the form */
function svcCalc(root){
  const box=root.querySelector("#s_items");if(!box)return;let p=0;
  box.querySelectorAll(".si-r").forEach(r=>{const q=r.querySelector(".si-q").value,pr=+r.querySelector(".si-p").value||0,l=(q===""?1:+q||0)*pr;p+=l;r.querySelector(".si-t").textContent=money(l)});
  const c=+root.querySelector("#s_c").value||0;
  root.querySelector("#s_tc").textContent=money(c);root.querySelector("#s_tp").textContent=money(p);root.querySelector("#s_tt").textContent=money(c+p);
}
function bindSvcForm(root){
  if(!root._svc){root._svc=1;                         /* the container outlives the form, so its listeners are added once */
    root.addEventListener("input",ev=>{if(ev.target.closest(".si-r")||ev.target.id==="s_c")svcCalc(root)});
    root.addEventListener("change",ev=>{
      if(ev.target.id==="s_r")root.querySelector("#s_rw").hidden=!ev.target.checked;
      if(ev.target.classList.contains("si-n"))svcFillInterval(ev.target.closest(".si-r"));
    });
    root.addEventListener("click",ev=>{
      const b=ev.target.closest("[data-si]"),box=root.querySelector("#s_items");if(!b||!box)return;
      if(b.dataset.si==="add"){box.insertAdjacentHTML("beforeend",svcItemRow());box.lastElementChild.querySelector(".si-n").focus()}
      if(b.dataset.si==="rm"){const r=b.closest(".si-r");if(box.children.length>1)r.remove();else r.querySelectorAll("input").forEach(i=>i.value="");svcCalc(root);S.svcDirty=true}
    });
  }
  svcCalc(root);
}

/* A product name was entered: if its interval fields are empty, offer the interval used last time on this vehicle, or the usual one */
function svcFillInterval(r){
  const ek=r.querySelector(".si-ek"),h=r.querySelector(".si-eh");h.textContent="";
  if(ek.value||!S.vid)return;
  const iv=ServiceLogService.interval(S.vid,r.querySelector(".si-n").value);if(!iv)return;
  ek.value=iv.everyKm;
  h.textContent=iv.from==="history"?"Same as last time":"Usual interval. Change it to match your manual, or clear it to stop tracking";
}
function readSvcForm(root,vid){
  const v=s=>root.querySelector(s).value,rem=root.querySelector("#s_r").checked;
  return{vehicleId:vid,date:v("#s_d"),odometer:v("#s_o"),work:v("#s_w"),charge:v("#s_c"),
    items:[...root.querySelectorAll("#s_items .si-r")].map(r=>({name:r.querySelector(".si-n").value,qty:r.querySelector(".si-q").value,price:r.querySelector(".si-p").value,everyKm:r.querySelector(".si-ek").value})),
    remind:rem,nextKm:rem?v("#s_k"):""};
}

/* "Show all 7 visits" under a list that starts short; nothing when it is all there */
const shortTo=(n,want)=>n<=want+1?n:want;                           /* never hide just one */
const moreBtn=(what,n,short,all)=>n>short?`<button class="ghost more" data-more="${what}" aria-expanded="${!!all}">${all?"Show fewer":`Show all ${n} ${what}`}</button>`:"";

/* Parts due: one row per part that has an interval, most urgent first, with a bar showing how much of the interval is used.
   Starts with the first few, but never hides one that is due soon or overdue; all = show every part. */
const PARTS_SHORT=3;
const SVC_ST={overdue:["Overdue","bad"],soon:["Due soon","soon"],ok:["OK","good"],none:["Needs km","soon"]};
function partsHTML(parts,all){
  if(!parts.length)return`<div class="empty">No parts tracked yet. Set "Replace every" on a product (for example engine oil every 3,000 km) and its next change shows here.</div>`;
  const short=shortTo(parts.length,Math.max(PARTS_SHORT,parts.filter(p=>p.status!=="ok").length));
  const rows=(all?parts:parts.slice(0,short)).map(p=>{
    const st=SVC_ST[p.status];
    const due=p.dueKm==null?"Edit this service and add its odometer":`Due ${p.dueKm.toLocaleString()} km <span class="${p.kmLeft<=0?"bad":""}">(${p.kmLeft<0?(-p.kmLeft).toLocaleString()+" km over":p.kmLeft===0?"due now":p.kmLeft.toLocaleString()+" km to go"})</span>`;
    return`<div class="pd-r"><div class="pd-h"><b>${esc(p.name)}</b><span class="pd-st ${st[1]}">${st[0]}</span></div>
    <div class="pd-m"><span>Changed ${fmtDate(p.date)}${p.odometer!=null?" at "+p.odometer.toLocaleString()+" km":""} · every ${p.everyKm.toLocaleString()} km</span><span class="num">${due}</span></div>
    <div class="pd-bar ${st[1]}" role="progressbar" aria-label="${esc(p.name)} interval used" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${Math.round(Math.min(p.used,1)*100)}"><i style="width:${Math.min(p.used,1)*100}%"></i></div></div>`;
  }).join("");
  return rows+moreBtn("parts",parts.length,short,all);
}
