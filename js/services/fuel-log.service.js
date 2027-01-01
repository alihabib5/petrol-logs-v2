/* FuelLogService */
const FuelLogService={
  /* oldest first: by odometer as before; if some entries have no odometer (it is optional), by date */
  list:vid=>{const l=[...(DB.l[vid]||[])];return l.every(x=>x.odometer!=null)?l.sort((a,b)=>a.odometer-b.odometer):l.sort((a,b)=>a.date<b.date?-1:a.date>b.date?1:(a.odometer!=null&&b.odometer!=null?a.odometer-b.odometer:0))},
  /* validate and build a log record; selfId = the entry being edited (ignored in the odometer check) */
  build(b,id,selfId){
    const o=b.odometer===""||b.odometer==null?null:+b.odometer; /* odometer is optional: empty = not recorded */
    let l=+b.liters,p=+b.price,sb=+b.subsidy||0;
    const src=b.src==="home"||b.src==="public"?b.src:"",pc=x=>x===""||x==null?null:+x,bs=pc(b.bs),be=pc(b.be); /* EV charges only */
    if(o!==null&&!(o>0))throw new Error("Odometer must be a positive number, or leave it empty");
    for(const [x,n] of [[bs,"plug-in"],[be,"unplug"]])if(x!==null&&!(x>=0&&x<=100))throw new Error("Battery % at "+n+" must be from 0 to 100");
    if(bs!==null&&be!==null&&!(be>bs))throw new Error("Battery % at unplug must be higher than at plug-in");
    if(src==="home"){
      if(o===null)throw new Error("Enter the odometer: home charging works out efficiency from km and battery %");
      if(bs===null||be===null)throw new Error("Enter the battery % at plug-in and at unplug");
      l=0;p=0;sb=0;                                              /* no receipt: energy and cost are worked out from %, battery size and rate */
    }else{
      if(!(l>0)||!(p>=0))throw new Error(src?"Enter valid kWh and price":"Enter valid litres and price");
      if(sb<0||sb>l*p)throw new Error("Subsidy cannot be negative or exceed the total");
    }
    if(o!==null&&this.list(b.vehicleId).some(x=>x.id!==selfId&&x.odometer!=null&&x.odometer>=o&&x.date<=b.date))throw new Error("Odometer must be higher than earlier entries");
    return{id,vehicleId:b.vehicleId,date:b.date,odometer:o,liters:l,price:p,subsidy:sb,full:src==="home"?(be>=100?1:0):(b.full?1:0),src,bs:src?bs:null,be:src?be:null,receipt:b.receipt||""};
  },
  /* Send a change to the sheet (fill-ups, and service visits too). With no signal (or earlier changes still waiting) it goes to the Outbox instead, so it is never lost
     and order is kept; any other error (for example Google refusing it) is shown to the user as before. */
  async send(op,plate,id,log){
    if(!Auth.synced())return;
    if(navigator.onLine!==false&&Outbox.clear(id)){
      try{return await remote(op,op.startsWith("delete")?{plate,id}:{plate,log})}
      catch(e){if(!Outbox.retryable(e))throw e}
    }
    Outbox.push(op,plate,id,log);
  },
  async add(b){
    const r=this.build(b,uid("l"));
    await this.send("addLog",b.vehicleId,r.id,r);
    (DB.l[b.vehicleId]=DB.l[b.vehicleId]||[]).push(r);DB.save();Reminder.logged(b.vehicleId);return r;
  },
  /* put back an entry that was just deleted (Undo), with the same id */
  async restore(r){
    await this.send("addLog",r.vehicleId,r.id,r);
    const a=(DB.l[r.vehicleId]=DB.l[r.vehicleId]||[]);if(!a.some(x=>x.id===r.id))a.push(r);DB.save();
  },
  async update(id,b){
    const r=this.build(b,id,id);
    await this.send("updateLog",b.vehicleId,id,r);
    DB.l[b.vehicleId]=DB.l[b.vehicleId].map(x=>x.id===id?r:x);DB.save();Reminder.logged(b.vehicleId);return r;
  },
  async remove(id){
    const vid=Object.keys(DB.l).find(k=>DB.l[k].some(x=>x.id===id));
    await this.send("deleteLog",vid,id);DB.l[vid]=DB.l[vid].filter(x=>x.id!==id);DB.save();
  }
};
