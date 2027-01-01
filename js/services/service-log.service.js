/* ServiceLogService: workshop visits per vehicle.
   A visit has a date, an optional odometer, what was done, the workshop's service charge, and the products bought
   outside the workshop for it (name, quantity, unit price). Total = service charge + every product's qty x price,
   worked out when the visit is saved. An optional reminder stores the km of the next service.
   Each product can carry a replacement interval (every N km); parts() tracks at what km each part is next due.
   Dates play no part in reminders: the km come from the fuel logs. Older visits may still hold nextDate / everyMonths; they are ignored. */
const SVC_TAB="Service log";
const r2=n=>Math.round(n*100)/100;
const svcItemsTotal=items=>r2((items||[]).reduce((s,x)=>s+x.qty*x.price,0));
const svcKey=n=>String(n||"").trim().toLowerCase().replace(/\s+/g," ");
const isoDays=(a,b)=>{const u=s=>{const[y,m,d]=s.split("-").map(Number);return Date.UTC(y,m-1,d)};return Math.round((u(b)-u(a))/864e5)}; /* b - a in days */
/* Usual replacement intervals, offered when a product is typed for the first time (the user can change them; they are kept per vehicle from then on) */
const SVC_INTERVALS={"engine oil":3000,"oil filter":3000,"air filter":10000,"fuel filter":20000,"spark plug":20000,"brake pads":20000,
  "coolant":40000,"battery":40000,"tyre":40000,"wiper blades":20000,"gear oil":40000,"brake oil":40000};   /* km */
const ServiceLogService={
  list:vid=>[...(DB.s[vid]||[])].sort((a,b)=>a.date<b.date?1:a.date>b.date?-1:0), /* newest first */
  build(b,id){
    const num=v=>v===""||v==null?null:+v;
    const o=num(b.odometer),ch=num(b.charge),nk=num(b.nextKm),work=String(b.work||"").trim().replace(/\s+/g," ").slice(0,200);
    if(!/^\d{4}-\d{2}-\d{2}$/.test(b.date||""))throw new Error("Choose the service date");
    if(o!==null&&!(o>0))throw new Error("Odometer must be a positive number, or leave it empty");
    if(ch!==null&&!(ch>=0))throw new Error("Service charge must be zero or more, or leave it empty");
    const items=[];
    (b.items||[]).forEach((x,i)=>{
      const name=String(x.name||"").trim().replace(/\s+/g," ").slice(0,80),q=num(x.qty),p=num(x.price);
      if(!name&&q==null&&p==null)return;                                   /* an untouched empty row is ignored */
      if(!name)throw new Error("Product "+(i+1)+": enter its name");
      if(q!==null&&!(q>0))throw new Error(name+": quantity must be more than 0");
      if(p===null||!(p>=0))throw new Error(name+": enter the price");          /* null>=0 is true in JS, so check empty first */
      const ek=num(x.everyKm);
      if(ek!==null&&!(ek>0&&ek<=500000))throw new Error(name+": replace-every km must be a positive number, or leave it empty");
      const it={name,qty:q===null?1:q,price:p};if(ek)it.everyKm=Math.round(ek);
      items.push(it);
    });
    if(!work&&!items.length)throw new Error("Say what was done, or add a product");
    if(b.remind&&nk===null)throw new Error("Enter the km for the next service, or switch the reminder off");
    if(nk!==null&&!(nk>0))throw new Error("Next service km must be a positive number, or leave it empty");
    if(nk!==null&&o!==null&&nk<=o)throw new Error("Next service km must be higher than this odometer reading");
    const charge=ch||0;
    return{id,vehicleId:b.vehicleId,date:b.date,odometer:o,work,charge,items,total:r2(charge+svcItemsTotal(items)),nextDate:"",nextKm:nk,receipt:b.receipt||""};
  },
  /* The km interval last set for a product on this vehicle (newest visit first), else the usual one, else none */
  interval(vid,name){
    const k=svcKey(name);
    for(const v of this.list(vid))for(const it of v.items)if(svcKey(it.name)===k&&it.everyKm)return{everyKm:it.everyKm,from:"history"};
    return SVC_INTERVALS[k]?{everyKm:SVC_INTERVALS[k],from:"usual"}:null;
  },
  /* latest known odometer: the highest reading in the fuel logs and service visits */
  odo:vid=>Math.max(0,...(DB.l[vid]||[]).map(x=>x.odometer||0),...(DB.s[vid]||[]).map(x=>x.odometer||0)),
  /* km at a visit: its own odometer, else the last fuel log up to that day; null = not known */
  odoAt(v){return v.odometer!=null?v.odometer:Math.max(0,...(DB.l[v.vehicleId]||[]).filter(x=>x.date<=v.date).map(x=>x.odometer||0))||null},
  /* Every part with a km interval: when it was last changed and at what km it is next due, against the latest odometer.
     The interval used is the one saved with the most recent change of that part. Sorted most urgent first. */
  parts(vid){
    const last={},odo=this.odo(vid);
    [...this.list(vid)].reverse().forEach(v=>v.items.forEach(it=>{const k=svcKey(it.name);last[k]={v,it}})); /* oldest to newest, so the newest wins */
    return Object.values(last).filter(({it})=>it.everyKm).map(({v,it})=>{
      const at=this.odoAt(v),p={name:it.name,date:v.date,odometer:at,everyKm:it.everyKm,dueKm:null,kmLeft:null,used:0};
      if(at!=null){p.dueKm=at+p.everyKm;p.kmLeft=p.dueKm-odo;p.used=Math.max(0,(odo-at)/p.everyKm)}
      p.status=at==null?"none":p.kmLeft<=0?"overdue":p.used>=.85?"soon":"ok";
      return p;
    }).sort((a,b)=>b.used-a.used);
  },
  /* What this vehicle has reached: the last visit's next-service km, and every part at or past its km. key = one per reminder, so each is emailed once */
  due(vid){
    const odo=this.odo(vid),v=this.list(vid)[0],r=[];
    if(v&&v.nextKm!=null&&odo>=v.nextKm)r.push({key:[vid,"visit",v.id,v.nextKm].join("|"),label:"Next service",dueKm:v.nextKm});
    this.parts(vid).filter(p=>p.status==="overdue").forEach(p=>r.push({key:[vid,"part",svcKey(p.name),p.dueKm].join("|"),label:p.name,dueKm:p.dueKm}));
    return r;
  },
  async add(b){
    const r=this.build(b,uid("s"));
    await FuelLogService.send("addService",b.vehicleId,r.id,r);
    (DB.s[b.vehicleId]=DB.s[b.vehicleId]||[]).push(r);DB.save();return r;
  },
  /* put back a visit that was just deleted (Undo), with the same id */
  async restore(r){
    if((DB.s[r.vehicleId]||[]).some(x=>x.id===r.id))return;
    await FuelLogService.send("addService",r.vehicleId,r.id,r);
    DB.s[r.vehicleId]=[...(DB.s[r.vehicleId]||[]),r];DB.save();
  },
  async update(id,b){
    const r=this.build(b,id);
    await FuelLogService.send("updateService",b.vehicleId,id,r);
    DB.s[b.vehicleId]=DB.s[b.vehicleId].map(x=>x.id===id?r:x);DB.save();return r;
  },
  async remove(id){
    const vid=Object.keys(DB.s).find(k=>DB.s[k].some(x=>x.id===id));if(!vid)return;
    await FuelLogService.send("deleteService",vid,id);DB.s[vid]=DB.s[vid].filter(x=>x.id!==id);DB.save();
  }
};
