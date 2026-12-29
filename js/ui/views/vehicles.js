/* vehicles view */
function viewVehicles(){
  const row=v=>`<div class="row"><div><div class="t">${esc(v.plate)}</div><div class="s">${esc(v.name)} · ${vTypeName(v)}</div></div><span class="btns row-b">${isEV(v)?`<button class="ghost" data-evset="${esc(v.id)}">Charging</button>`:""}<button class="ghost" data-editcar="${esc(v.id)}" aria-label="Edit ${esc(v.plate)}">${PEN}Edit</button></span></div>`;
  return subTop("Vehicles",true)+`<div class="card">${S.vehicles.map(row).join("")||`<div class="empty">No vehicles.</div>`}</div><div class="btns"><button class="pri" data-act="addcar">Add vehicle</button></div>`;
}
/* Removing a vehicle takes its records with it and has no Undo, so the question says exactly what would go */
function carRemoveHTML(v){
  const n=(c,one,many)=>c+" "+(c===1?one:many),L=UL(v),fills=(DB.l[v.id]||[]).length,visits=(DB.s[v.id]||[]).length;
  return `<h1>Remove ${esc(v.plate)}?</h1><p>This also deletes ${n(fills,L.fill,L.fills)} and ${n(visits,"service","services")}${Auth.synced()?", here and in your Google Sheet":""}. It cannot be undone.</p>
  <p class="hint">To keep a copy, download a backup first: Account, then Backup.</p><div class="err" id="ferr" role="alert"></div>
  <div class="two sh-b"><button data-act="close">Keep vehicle</button><button class="ghost danger" data-rmcar="${esc(v.id)}">${ico(BIN,18)}Remove</button></div>`;
}
