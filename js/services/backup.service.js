/* BackupService: one JSON file with every vehicle, fill-up, service and ride, and a safe way to bring it back.
   Restoring only ADDS: anything already here (same id, or same date, odometer and amounts) is skipped, so a backup can be loaded twice
   or onto a device that already has some of the data. Receipt photos are not in the file, only their links. */
const BackupService={
  make(){
    return{app:"safri",version:1,exported:new Date().toISOString(),
      vehicles:DB.v.map(v=>({id:v.id,plate:v.plate,name:v.name,type:vType(v),...(v.cap>0?{cap:v.cap}:{}),...(v.rate>0?{rate:v.rate}:{})})),
      logs:DB.l,services:DB.s,rides:DB.r};
  },
  parse(text){
    let d;try{d=JSON.parse(text)}catch(e){throw new Error("This is not a Safri backup file")}
    if(!d||d.app!=="safri"||d.version!==1||!Array.isArray(d.vehicles))throw new Error("This is not a Safri backup file");
    return d;
  },
  /* What restoring would do, worked out without changing anything. Every record goes through the same checks as a new entry. */
  plan(d){
    const p={vehicles:[],logs:0,services:0,rides:[],dupes:0,skipped:[],exported:d.exported||""};
    const reserved=["README",SVC_TAB.toUpperCase(),RIDE_TAB.toUpperCase()],lsig=l=>[l.date,l.odometer??"",l.liters,l.price].join("|"),ssig=s=>[s.date,s.odometer??"",s.work,s.total].join("|");
    for(const bv of d.vehicles){
      const plate=normPlate(bv&&bv.plate);
      if(!plate||reserved.includes(plate)){p.skipped.push("A vehicle with no usable plate number");continue}
      const have=DB.v.find(x=>x.id===plate),type=VTYPES.some(t=>t[0]===bv.type)?bv.type:"petrol";
      if(have&&vType(have)!==type){p.skipped.push(plate+" is "+vTypeName(have).toLowerCase()+" here but "+type+" in the backup, so it was left out");continue}
      const it={plate,name:String(bv.name||"").trim().slice(0,80)||plate,type,cap:bv.cap>0?+bv.cap:null,rate:bv.rate>0?+bv.rate:null,isNew:!have,logs:[],services:[]};
      const seenL=new Set((DB.l[plate]||[]).flatMap(l=>[l.id,lsig(l)])),seenS=new Set((DB.s[plate]||[]).flatMap(s=>[s.id,ssig(s)]));
      for(const r of(d.logs&&d.logs[bv.plate]||d.logs&&d.logs[plate]||[])){
        try{
          const id=String(r.id||uid("l")),rec=FuelLogService.build({...r,vehicleId:plate},id,id);
          if(seenL.has(rec.id)||seenL.has(lsig(rec))){p.dupes++;continue}
          seenL.add(rec.id);seenL.add(lsig(rec));it.logs.push(rec);p.logs++;
        }catch(e){p.skipped.push(plate+" "+(r&&r.date||"")+": "+e.message)}
      }
      for(const r of(d.services&&d.services[bv.plate]||d.services&&d.services[plate]||[])){
        try{
          const id=String(r.id||uid("s")),rec=ServiceLogService.build({...r,vehicleId:plate},id);
          if(seenS.has(rec.id)||seenS.has(ssig(rec))){p.dupes++;continue}
          seenS.add(rec.id);seenS.add(ssig(rec));it.services.push(rec);p.services++;
        }catch(e){p.skipped.push(plate+" service "+(r&&r.date||"")+": "+e.message)}
      }
      p.vehicles.push(it);
    }
    const seenR=new Set(DB.r.map(r=>r.id));
    for(const r of Array.isArray(d.rides)?d.rides:[]){
      const rec=r&&RideService.build(r);
      if(!rec)p.skipped.push("A ride "+(r&&r.date||"")+" that could not be read");
      else if(seenR.has(rec.id))p.dupes++;
      else{seenR.add(rec.id);p.rides.push(rec)}
    }
    return p;
  },
  /* Adds a plan's vehicles and records, a few hundred rows per request to the sheet. Safe to run again if it stops part-way. */
  async apply(p){
    if(Auth.synced()){
      if(navigator.onLine===false)throw new Error("Restoring needs a connection. Try again when you are online");
      await Outbox.flush();
    }
    try{
      for(const it of p.vehicles){
        if(it.isNew){await VehicleService.add({plate:it.plate,name:it.name,type:it.type});if(it.cap||it.rate)await VehicleService.updateCharging(it.plate,{cap:it.cap,rate:it.rate});it.isNew=false}
        if(it.logs.length){await remote("addLogs",{plate:it.plate,logs:it.logs});(DB.l[it.plate]=DB.l[it.plate]||[]).push(...it.logs);it.logs=[]}
        if(it.services.length){await remote("addServices",{logs:it.services});(DB.s[it.plate]=DB.s[it.plate]||[]).push(...it.services);it.services=[]}
        DB.save();
      }
      if(p.rides.length){await remote("addRides",{rides:p.rides});DB.r=[...DB.r,...p.rides];p.rides=[];DB.save()}
    }catch(e){DB.save();throw new Error(e.message+" Part of the backup may already be restored: choose the file again to finish. Entries already here are skipped.")}
  }
};
