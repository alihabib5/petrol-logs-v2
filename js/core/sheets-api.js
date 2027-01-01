/* Google Sheets / Drive REST calls. One spreadsheet "Safri" in the customer's Drive; one tab per plate number.
   The app was called Petrol Log until 2.9.0 and Sawari until 2.13.0: a sheet still under an old name is found as before and renamed to "Safri" in place. */
const SHEET_NAME="Safri",OLD_SHEET_NAMES=["Sawari","Petrol Log"];
const SHEETS="https://sheets.googleapis.com/v4/spreadsheets",DRIVE="https://www.googleapis.com/drive/v3/files";
const HEAD=["ID","Date","Odometer (km)","Litres","Price per litre (Rs)","Subsidy (Rs)","Full tank","Net total (Rs)"];
const RC_COL="Receipt";   /* a link to the receipt photo in the customer's Drive: column L on vehicle tabs, M on the Service log tab (2.17.0) */
const rcUrl=id=>id?"https://drive.google.com/file/d/"+id+"/view":"",rcId=v=>{const m=/\/d\/([\w-]+)/.exec(String(v||""));return m?m[1]:""};
const rcHeadDone=new Set();
const EV_COLS=["Battery % at plug-in","Battery % at unplug","Where"];   /* columns I-K on electric vehicles' tabs (2.11.0) */
const HEAD_EV=["ID","Date","Odometer (km)","kWh","Price per kWh (Rs)","Subsidy (Rs)","Full charge","Net total (Rs)",...EV_COLS,RC_COL];
const logRow=l=>[l.id,"'"+l.date,l.odometer==null?"":l.odometer,l.liters,l.price,l.subsidy||0,l.full?"Yes":"No",+(l.liters*l.price-(l.subsidy||0)).toFixed(2),
  l.bs??"",l.be??"",l.src==="home"?"Home":l.src==="public"?"Public":"",rcUrl(l.receipt)];
const evHeadDone=new Set();
/* Service log tab, columns A-L. A (ID) and L (the products as data, read back by the app) are hidden; G is the same list for people to read. */
const SVC_HEAD=["ID","Plate","Date","Odometer (km)","Work done","Service charge (Rs)","Products bought","Products total (Rs)","Total (Rs)","Next service date","Next service at (km)","Items (app data)",RC_COL];
const svcRow=s=>[s.id,s.vehicleId,"'"+s.date,s.odometer==null?"":s.odometer,"'"+s.work,s.charge||0,"'"+s.items.map(x=>x.name+" x"+x.qty+" @ "+x.price+svcEvery(x)).join("; "),svcItemsTotal(s.items),s.total,
  s.nextDate?"'"+s.nextDate:"",s.nextKm==null?"":s.nextKm,"'"+JSON.stringify(s.items),rcUrl(s.receipt)]; /* ' keeps dates and text exactly as typed */
const svcEvery=x=>x.everyKm||x.everyMonths?" (every "+[x.everyKm?x.everyKm+" km":"",x.everyMonths?x.everyMonths+" mo":""].filter(Boolean).join(" / ")+")":"";
const svcItems=v=>{try{const a=JSON.parse(v||"[]");return Array.isArray(a)?a.filter(x=>x&&x.name).map(x=>{const it={name:String(x.name),qty:+x.qty||1,price:+x.price||0};
  if(+x.everyKm>0)it.everyKm=+x.everyKm;if(+x.everyMonths>0)it.everyMonths=+x.everyMonths;return it}):[]}catch(e){return[]}};
const A1=t=>"'"+t.replace(/'/g,"''")+"'";
const enc=encodeURIComponent;
const Gs={
  id:null,tabs:{},
  async call(url,body,method){
    const t=await Auth.bearer();
    const r=await fetch(url,{method:method||(body?"POST":"GET"),headers:{Authorization:"Bearer "+t,"Content-Type":"application/json"},body:body?JSON.stringify(body):undefined});
    if(r.status===401){Auth.expire();throw new Error("Google needs you to reconnect. Tap Reconnect and try again.")}
    const j=await r.json().catch(()=>({}));
    if(!r.ok)throw new Error((j.error&&j.error.message)||"Google error "+r.status);
    return j;
  },
  async ensure(){
    if(this.id)return this.id;
    const k="petrol-sheet:"+Auth.id;let id=localStorage.getItem(k);
    let title="";
    if(id){try{title=(await this.call(`${SHEETS}/${id}?fields=spreadsheetId,properties.title`)).properties.title}catch(e){id=null}}
    if(!id){                                       /* the new name first, then the old one, so an existing sheet is never replaced by an empty one */
      for(const n of[SHEET_NAME,...OLD_SHEET_NAMES]){
        const q="name='"+n+"' and mimeType='application/vnd.google-apps.spreadsheet' and trashed=false";
        const f=await this.call(`${DRIVE}?q=${enc(q)}&fields=files(id)&pageSize=1`);
        if(f.files&&f.files[0]){id=f.files[0].id;title=n;break}
      }
    }
    if(!id){
      const j=await this.call(SHEETS,{properties:{title:SHEET_NAME},sheets:[{properties:{title:"README"},data:[{startRow:0,startColumn:0,rowData:[{values:[{userEnteredValue:{stringValue:"Safri: each vehicle tab is named by its plate number, and services are in the Service log tab. Edit your data through the app."}}]}]}]}]});
      id=j.spreadsheetId;
    }else if(OLD_SHEET_NAMES.includes(title)){              /* rename the old sheet once; if Google refuses, keep using it under its old name */
      try{await this.call(`${SHEETS}/${id}:batchUpdate`,{requests:[{updateSpreadsheetProperties:{properties:{title:SHEET_NAME},fields:"title"}}]})}catch(e){}
    }
    localStorage.setItem(k,id);return this.id=id;
  },
  async all(){
    await this.ensure();
    const m=await this.call(`${SHEETS}/${this.id}?fields=sheets.properties(sheetId,title)`);
    this.tabs={};m.sheets.forEach(s=>this.tabs[s.properties.title]=s.properties.sheetId);
    const titles=Object.keys(this.tabs);if(!titles.length)return{vehicles:[],logs:{},services:{},rides:[]};
    const b=await this.call(`${SHEETS}/${this.id}/values:batchGet?valueRenderOption=UNFORMATTED_VALUE&${titles.map(t=>"ranges="+enc(A1(t)+"!A1:M")).join("&")}`);
    const vehicles=[],logs={},services={},rides=[];
    const day=d=>typeof d==="number"?new Date(Math.round((d-25569)*864e5)).toISOString().slice(0,10):String(d||"");
    const numN=x=>x===""||x==null||!Number.isFinite(+x)?null:+x;
    titles.forEach((t,i)=>{
      const v=(b.valueRanges[i]&&b.valueRanges[i].values)||[];
      if(t===SVC_TAB&&v[0]&&v[0][0]===SVC_TAB){       /* one shared tab for every vehicle's service visits, column B = plate */
        v.slice(2).filter(r=>r[0]&&r[1]).forEach(r=>{const p=String(r[1]);(services[p]=services[p]||[]).push({id:String(r[0]),vehicleId:p,date:day(r[2]),odometer:numN(r[3]),work:String(r[4]||""),charge:numN(r[5])||0,items:svcItems(r[11]),total:numN(r[8])||0,nextDate:r[9]?day(r[9]):"",nextKm:numN(r[10]),receipt:rcId(r[12])})});
        return;
      }
      if(t===RIDE_TAB&&v[0]&&v[0][0]===RIDE_TAB){      /* rides from ride apps; the ID starts with the app's key */
        v.slice(2).forEach(r=>{const x=RideService.build({id:r[0],app:String(r[0]||"").split(":")[0],date:day(r[2]),time:String(r[3]||""),km:r[4],price:r[5],from:r[6],to:r[7]});if(x)rides.push(x)});
        return;
      }
      if(!v[0]||v[0][0]!=="Plate")return;
      const ty=v[0][4]==="Type"?String(v[0][5]||"").toLowerCase():"";      /* E1:F1 = Type | Petrol/Diesel/Electric; older tabs have none = petrol */
      const veh={id:t,plate:t,name:v[0][3]||"",type:VTYPES.some(x=>x[0]===ty)?ty:"petrol"};
      if(v[0][6]==="Battery (kWh)"){veh.cap=numN(v[0][7]);veh.rate=numN(v[0][9])}          /* G1:J1 = EV charging settings */
      vehicles.push(veh);
      logs[t]=v.slice(2).filter(r=>r[0]).map(r=>({id:String(r[0]),vehicleId:t,date:day(r[1]),odometer:r[2]===""||r[2]==null||!Number.isFinite(+r[2])?null:+r[2],liters:+r[3],price:+r[4],subsidy:+r[5]||0,full:r[6]==="Yes"?1:0,
        src:r[10]==="Home"?"home":r[10]==="Public"?"public":"",bs:numN(r[8]),be:numN(r[9]),receipt:rcId(r[11])}));
    });
    return{vehicles,logs,services,rides};
  },
  async sheetId(plate){if(!this.tabs[plate])await this.all();if(!this.tabs[plate])throw new Error("Vehicle tab not found in your sheet");return this.tabs[plate]},
  async addVehicle({plate,name,type}){
    await this.ensure();const sid=Math.floor(Math.random()*2e9);
    await this.call(`${SHEETS}/${this.id}:batchUpdate`,{requests:[
      {addSheet:{properties:{sheetId:sid,title:plate,gridProperties:{frozenRowCount:2}}}},
      {repeatCell:{range:{sheetId:sid,startRowIndex:1,endRowIndex:2},cell:{userEnteredFormat:{backgroundColor:{red:.91,green:.35,blue:.05},textFormat:{bold:true,foregroundColor:{red:1,green:1,blue:1}}}},fields:"userEnteredFormat(backgroundColor,textFormat)"}},
      {updateDimensionProperties:{range:{sheetId:sid,dimension:"COLUMNS",startIndex:0,endIndex:1},properties:{hiddenByUser:true},fields:"hiddenByUser"}}]});
    await this.call(`${SHEETS}/${this.id}/values/${enc(A1(plate)+"!A1:L2")}?valueInputOption=RAW`,{values:[["Plate",plate,"Vehicle",name,"Type",vTypeName({type})],type==="electric"?HEAD_EV:[...HEAD,"","","",RC_COL]]},"PUT");
    this.tabs[plate]=sid;
  },
  async deleteVehicle({plate}){
    await this.ensure();const sid=await this.sheetId(plate);
    const req=[{deleteSheet:{sheetId:sid}}];
    if(this.tabs[SVC_TAB]!=null){                       /* also remove this vehicle's service rows, bottom row first so the indexes stay valid */
      const c=await this.call(`${SHEETS}/${this.id}/values/${enc(A1(SVC_TAB)+"!B:B")}`);
      (c.values||[]).map((r,k)=>k>=2&&String(r[0])===plate?k:-1).filter(k=>k>=0).reverse()
        .forEach(k=>req.push({deleteDimension:{range:{sheetId:this.tabs[SVC_TAB],dimension:"ROWS",startIndex:k,endIndex:k+1}}}));
    }
    await this.call(`${SHEETS}/${this.id}:batchUpdate`,{requests:req});delete this.tabs[plate];
  },
  /* Service log: created the first time a service is saved */
  async svcTab(){
    await this.ensure();if(this.tabs[SVC_TAB]==null)await this.all();
    if(this.tabs[SVC_TAB]!=null)return this.tabs[SVC_TAB];
    const sid=Math.floor(Math.random()*2e9);
    await this.call(`${SHEETS}/${this.id}:batchUpdate`,{requests:[
      {addSheet:{properties:{sheetId:sid,title:SVC_TAB,gridProperties:{frozenRowCount:2}}}},
      {repeatCell:{range:{sheetId:sid,startRowIndex:1,endRowIndex:2},cell:{userEnteredFormat:{backgroundColor:{red:.91,green:.35,blue:.05},textFormat:{bold:true,foregroundColor:{red:1,green:1,blue:1}}}},fields:"userEnteredFormat(backgroundColor,textFormat)"}},
      ...[[0,1],[11,12]].map(([a,z])=>({updateDimensionProperties:{range:{sheetId:sid,dimension:"COLUMNS",startIndex:a,endIndex:z},properties:{hiddenByUser:true},fields:"hiddenByUser"}}))]});
    await this.call(`${SHEETS}/${this.id}/values/${enc(A1(SVC_TAB)+"!A1:M2")}?valueInputOption=RAW`,{values:[[SVC_TAB,"One row per workshop visit, for every vehicle. Edit through the app."],SVC_HEAD]},"PUT");
    return this.tabs[SVC_TAB]=sid;
  },
  async addService({log:s}){
    await this.svcTab();
    await this.call(`${SHEETS}/${this.id}/values/${enc(A1(SVC_TAB)+"!A3")}:append?valueInputOption=USER_ENTERED&insertDataOption=INSERT_ROWS`,{values:[svcRow(s)]});
    await this.rcHead(SVC_TAB,s,"M2");
  },
  async updateService({log:s}){
    await this.svcTab();
    const i=await this.rowOf(SVC_TAB,s.id);
    if(i<0)throw new Error("Service entry not found in your sheet. Tap Sync now and try again.");
    await this.call(`${SHEETS}/${this.id}/values/${enc(A1(SVC_TAB)+"!A"+(i+1)+":M"+(i+1))}?valueInputOption=USER_ENTERED`,{values:[svcRow(s)]},"PUT");
    await this.rcHead(SVC_TAB,s,"M2");
  },
  async deleteService({id}){
    const sid=await this.svcTab(),i=await this.rowOf(SVC_TAB,id);
    if(i<0)return;
    await this.call(`${SHEETS}/${this.id}:batchUpdate`,{requests:[{deleteDimension:{range:{sheetId:sid,dimension:"ROWS",startIndex:i,endIndex:i+1}}}]});
  },
  /* Rides: created the first time rides are fetched */
  async rideTab(){
    await this.ensure();if(this.tabs[RIDE_TAB]==null)await this.all();
    if(this.tabs[RIDE_TAB]!=null)return this.tabs[RIDE_TAB];
    const sid=Math.floor(Math.random()*2e9);
    await this.call(`${SHEETS}/${this.id}:batchUpdate`,{requests:[
      {addSheet:{properties:{sheetId:sid,title:RIDE_TAB,gridProperties:{frozenRowCount:2}}}},
      {repeatCell:{range:{sheetId:sid,startRowIndex:1,endRowIndex:2},cell:{userEnteredFormat:{backgroundColor:{red:.09,green:.243,blue:.184},textFormat:{bold:true,foregroundColor:{red:1,green:1,blue:1}}}},fields:"userEnteredFormat(backgroundColor,textFormat)"}},
      {updateDimensionProperties:{range:{sheetId:sid,dimension:"COLUMNS",startIndex:0,endIndex:1},properties:{hiddenByUser:true},fields:"hiddenByUser"}}]});
    await this.call(`${SHEETS}/${this.id}/values/${enc(A1(RIDE_TAB)+"!A1:H2")}?valueInputOption=RAW`,{values:[[RIDE_TAB,"One row per ride, fetched from your ride apps."],RIDE_HEAD]},"PUT");
    return this.tabs[RIDE_TAB]=sid;
  },
  async rideIds(){return((await this.call(`${SHEETS}/${this.id}/values/${enc(A1(RIDE_TAB)+"!A:A")}`)).values||[]).map(r=>String(r[0]||""))},
  /* rides another device already wrote are left out */
  async addRides({rides}){
    await this.rideTab();
    const have=new Set(await this.rideIds()),fresh=rides.filter(r=>!have.has(r.id));
    for(let i=0;i<fresh.length;i+=200)await this.call(`${SHEETS}/${this.id}/values/${enc(A1(RIDE_TAB)+"!A3")}:append?valueInputOption=USER_ENTERED&insertDataOption=INSERT_ROWS`,{values:fresh.slice(i,i+200).map(rideRow)});
  },
  /* id = the row to change; the ride may carry a new ID (its app was changed). A ride that never reached the sheet is added */
  async updateRide({id,ride}){
    await this.rideTab();
    const i=await this.rowOf(RIDE_TAB,id);
    if(i<0)return this.addRides({rides:[ride]});
    await this.call(`${SHEETS}/${this.id}/values/${enc(A1(RIDE_TAB)+"!A"+(i+1)+":H"+(i+1))}?valueInputOption=USER_ENTERED`,{values:[rideRow(ride)]},"PUT");
  },
  async deleteRide({id}){
    const sid=await this.rideTab(),i=await this.rowOf(RIDE_TAB,id);
    if(i<0)return;
    await this.call(`${SHEETS}/${this.id}:batchUpdate`,{requests:[{deleteDimension:{range:{sheetId:sid,dimension:"ROWS",startIndex:i,endIndex:i+1}}}]});
  },
  async deleteRides({app}){
    const sid=await this.rideTab(),rows=(await this.rideIds()).map((id,k)=>k>=2&&id.startsWith(app+":")?k:-1).filter(k=>k>=0).reverse();   /* bottom row first so the indexes stay valid */
    if(rows.length)await this.call(`${SHEETS}/${this.id}:batchUpdate`,{requests:rows.map(k=>({deleteDimension:{range:{sheetId:sid,dimension:"ROWS",startIndex:k,endIndex:k+1}}}))});
  },
  /* many rows in one go (restore): a few hundred per request */
  async addLogs({plate,logs}){
    await this.ensure();
    for(let i=0;i<logs.length;i+=200)await this.call(`${SHEETS}/${this.id}/values/${enc(A1(plate)+"!A3")}:append?valueInputOption=USER_ENTERED&insertDataOption=INSERT_ROWS`,{values:logs.slice(i,i+200).map(logRow)});
    await this.evHead(plate,logs.find(x=>x.src)||{});await this.rcHead(plate,logs.find(x=>x.receipt)||{},"L2");
  },
  async addServices({logs}){
    await this.svcTab();
    for(let i=0;i<logs.length;i+=200)await this.call(`${SHEETS}/${this.id}/values/${enc(A1(SVC_TAB)+"!A3")}:append?valueInputOption=USER_ENTERED&insertDataOption=INSERT_ROWS`,{values:logs.slice(i,i+200).map(svcRow)});
    await this.rcHead(SVC_TAB,logs.find(x=>x.receipt)||{},"M2");
  },
  async addLog({plate,log:l}){
    await this.ensure();
    await this.call(`${SHEETS}/${this.id}/values/${enc(A1(plate)+"!A3")}:append?valueInputOption=USER_ENTERED&insertDataOption=INSERT_ROWS`,
      {values:[logRow(l)]});
    await this.evHead(plate,l);await this.rcHead(plate,l,"L2");
  },
  /* a header for the receipt column on tabs made before 2.17.0, added once */
  async rcHead(tab,l,cell){
    if(!l.receipt||rcHeadDone.has(tab))return;rcHeadDone.add(tab);
    try{await this.call(`${SHEETS}/${this.id}/values/${enc(A1(tab)+"!"+cell)}?valueInputOption=RAW`,{values:[[RC_COL]]},"PUT")}catch(e){}
  },
  /* electric tabs made before 2.11.0 have no headers for columns I-K; add them once */
  async evHead(plate,l){
    if(!l.src||evHeadDone.has(plate))return;evHeadDone.add(plate);
    try{await this.call(`${SHEETS}/${this.id}/values/${enc(A1(plate)+"!I2:K2")}?valueInputOption=RAW`,{values:[EV_COLS]},"PUT")}catch(e){}
  },
  async updateVehicleInfo({plate,name,type}){
    await this.ensure();
    await this.call(`${SHEETS}/${this.id}/values/${enc(A1(plate)+"!C1:F1")}?valueInputOption=RAW`,{values:[["Vehicle",name,"Type",vTypeName({type})]]},"PUT");
  },
  async updateVehicle({plate,cap,rate}){
    await this.ensure();
    await this.call(`${SHEETS}/${this.id}/values/${enc(A1(plate)+"!G1:J1")}?valueInputOption=RAW`,{values:[["Battery (kWh)",cap??"","Home rate (Rs/unit)",rate??""]]},"PUT");
  },
  async rowOf(plate,id){
    const c=await this.call(`${SHEETS}/${this.id}/values/${enc(A1(plate)+"!A:A")}`);
    return(c.values||[]).findIndex((r,k)=>k>=2&&String(r[0])===id);
  },
  async updateLog({plate,log:l}){
    await this.ensure();
    const i=await this.rowOf(plate,l.id);
    if(i<0)throw new Error("Entry not found in your sheet. Tap Sync now and try again.");
    await this.call(`${SHEETS}/${this.id}/values/${enc(A1(plate)+"!A"+(i+1)+":L"+(i+1))}?valueInputOption=USER_ENTERED`,
      {values:[logRow(l)]},"PUT");
    await this.evHead(plate,l);await this.rcHead(plate,l,"L2");
  },
  async deleteLog({plate,id}){
    await this.ensure();const sid=await this.sheetId(plate);
    const i=await this.rowOf(plate,id);
    if(i<0)return;
    await this.call(`${SHEETS}/${this.id}:batchUpdate`,{requests:[{deleteDimension:{range:{sheetId:sid,dimension:"ROWS",startIndex:i,endIndex:i+1}}}]});
  }
};
/* Used by the services: talks to Google when signed in, otherwise does nothing (local mode). */
async function remote(action,p={}){
  if(!Auth.synced())return null;
  if(action==="all")return Gs.all();
  Writes.count++;
  const w=Gs[action](p);Writes.now.add(w);
  try{await w}finally{Writes.now.delete(w)}
  return{};
}
/* Changes on their way to the sheet, so a sync can tell when what it read is already out of date */
const Writes={now:new Set(),count:0,async done(){while(this.now.size)await Promise.allSettled([...this.now])}};
