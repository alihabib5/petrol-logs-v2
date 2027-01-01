/* Monthly report export: XLSX / CSV / PDF */
/* ===== MONTHLY REPORTS: XLSX / PDF / CSV ===== */
const RH=v=>{const L=UL(v);return["Date","Odometer (km)",L.amount,"Price/"+L.u+" (Rs)","Subsidy (Rs)","Net total (Rs)",L.eff]}; /* headers follow the vehicle type */
const RL=x=>[x.date,x.odometer!=null?x.odometer:"",x.liters,x.price,x.subsidy||0,+(x.liters*x.price-(x.subsidy||0)).toFixed(2),x.eff!==null?+x.eff.toFixed(2):x.est?"~"+x.est.toFixed(2):""];
/* keep: a file to store (a backup) rather than to send to someone. Only the phone app makes a difference. Returns false when the person closed the phone's save screen */
function dl(name,blob,keep){if(Platform.native)return Platform.n.saveFile(name,blob,keep);const a=document.createElement("a");a.href=URL.createObjectURL(blob);a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(a.href),2000)}
/* The Excel and PDF libraries are big, so they are fetched the first time they are needed (the service worker keeps them for offline use) */
const LIBS={xlsx:["Excel","https://cdnjs.cloudflare.com/ajax/libs/xlsx/0.18.5/xlsx.full.min.js"],jspdf:["PDF","https://cdnjs.cloudflare.com/ajax/libs/jspdf/2.5.1/jspdf.umd.min.js"]},libP={};
if(Platform.native){LIBS.xlsx[1]="vendor/xlsx.full.min.js";LIBS.jspdf[1]="vendor/jspdf.umd.min.js"}   /* the app carries its own copies: stores do not allow apps to download code */
function loadLib(k){
  return libP[k]||(libP[k]=new Promise((res,rej)=>{
    const s=document.createElement("script");s.src=LIBS[k][1];s.onload=res;
    s.onerror=()=>{delete libP[k];s.remove();rej(new Error("Could not load the "+LIBS[k][0]+" tool. Check your connection and try again."))};
    document.head.appendChild(s);
  }));
}
async function exportReport(fmt){
  const R=S.report,m=R.month,fn="safri-report-"+m;
  if(!R.items.some(i=>i.rows.length))return toast("No fill-ups or charges in "+fmtMonth(m)+".");
  if(fmt==="xlsx"){
    await loadLib("xlsx");
    const wb=XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb,XLSX.utils.aoa_to_sheet([["Plate","Vehicle","Type","Fill-ups / charges","Amount","Unit","Km driven","Avg efficiency (~ = estimate)","Efficiency unit","Gross (Rs)","Subsidy (Rs)","Net (Rs)"],...R.items.map(i=>[i.v.plate,i.v.name,vTypeName(i.v),i.s.fills,+i.s.litres.toFixed(2),UL(i.v).u,i.s.km,i.s.avg?(i.s.approx?"~":"")+i.s.avg.toFixed(2):"",UL(i.v).eff,+i.s.gross.toFixed(2),i.s.subsidy,+i.s.net.toFixed(2)])]),"Summary");
    R.items.forEach(i=>XLSX.utils.book_append_sheet(wb,XLSX.utils.aoa_to_sheet([RH(i.v),...i.rows.map(RL)]),i.v.plate.slice(0,31)));
    await dl(fn+".xlsx",new Blob([XLSX.write(wb,{bookType:"xlsx",type:"array"})],{type:"application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"}));
  }
  if(fmt==="csv"){
    const q=v=>/[",\n]/.test(v)?'"'+String(v).replace(/"/g,'""')+'"':v,L=[["Report",m]];
    R.items.forEach(i=>L.push([],["Plate",i.v.plate,"Vehicle",i.v.name,"Type",vTypeName(i.v)],RH(i.v),...i.rows.map(RL)));
    await dl(fn+".csv",new Blob(["\ufeff"+L.map(r=>r.map(q).join(",")).join("\n")],{type:"text/csv"}));
  }
  if(fmt==="pdf"){await loadLib("jspdf");await exportPdf(R,fn)}
}
