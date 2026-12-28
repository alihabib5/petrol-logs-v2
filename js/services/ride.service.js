/* RideService: rides taken with inDrive and Yango, fetched with the user's consent.
   Hidden until PETROL_CONFIG.RIDES is true. Opening the app with ?rides=preview switches on a preview for this browser: made-up rides
   (ride-demo.js) kept apart from the real records, never sent to the Google Sheet or put in a backup. ?rides=off ends it.
   A connector per app does the talking: connect() lets the user log in and agree on the ride company's own page, fetch({since}) gives
   their rides, disconnect() withdraws the access. Safri never handles a ride app password, and access keys stay on the server, never here. */
const RIDE_APPS=[["indrive","inDrive"],["yango","Yango"]];
const RIDE_ADD=[["indrive","inDrive"],["yango","Yango"],["other","Other"]];   /* the apps a ride can be added for by hand */
const RIDE_TAB="Rides";
const RIDE_HEAD=["ID","App","Date","Time","Distance (km)","Price (Rs)","From","To"];
const RIDE_PREVIEW="safri-rides-preview",RIDE_OVERLAP_DAYS=3,RIDE_AUTO_MS=10*60000;
const RideConnectors={};                                          /* the real ones, once inDrive and Yango have given Safri access */
const rideApp=k=>(RIDE_ADD.find(a=>a[0]===k)||[])[1]||"";
try{const q=new URLSearchParams(location.search).get("rides");if(q==="preview")localStorage.setItem(RIDE_PREVIEW,"1");if(q==="off")localStorage.removeItem(RIDE_PREVIEW)}catch(e){}
const ridesDemo=()=>{try{return localStorage.getItem(RIDE_PREVIEW)==="1"}catch(e){return false}};
const ridesOn=()=>ridesDemo()||PETROL_CONFIG.RIDES===true;
/* text cells start with ' so nothing from a ride app can run as a formula */
const rideRow=r=>["'"+r.id,rideApp(r.app),"'"+r.date,"'"+r.time,r.km==null?"":r.km,r.price,"'"+r.from,"'"+r.to];

const RideService={
  running:null,
  key:k=>"safri-ride-"+k+":"+Auth.id+(ridesDemo()?":preview":""),
  read(k,none){try{return JSON.parse(localStorage.getItem(this.key(k)))||none}catch(e){return none}},
  write(k,v){try{localStorage.setItem(this.key(k),JSON.stringify(v))}catch(e){}},
  all(){return ridesDemo()?this.read("list",[]):DB.r},
  keep(rides){if(ridesDemo())return this.write("list",rides);DB.r=rides;DB.save()},
  list(app="all"){return this.all().filter(r=>app==="all"||r.app===app).sort((a,b)=>(b.date+b.time).localeCompare(a.date+a.time))},   /* newest first */
  /* connected apps: {indrive:{at, last, expired}}; at = when the user agreed, last = the last good fetch */
  links(){return this.read("links",{})},
  setLink(app,v){const{[app]:_,...rest}=this.links();this.write("links",v?{...rest,[app]:v}:rest)},
  connector(app){const c=ridesDemo()?RideDemo[app]:RideConnectors[app];if(!c)throw new Error(rideApp(app)+" cannot be connected yet");return c},

  /* a checked record, or null when something needed is missing or wrong. A ride without km is kept. */
  build(b){
    const price=b.price===""||b.price==null?NaN:+b.price,km=b.km===""||b.km==null?NaN:+b.km,txt=s=>String(s||"").trim().replace(/\s+/g," ").slice(0,120),id=String(b.id||"");
    if(!rideApp(b.app)||!id.startsWith(b.app+":")||id.length<b.app.length+2||id.length>100)return null;
    if(!/^\d{4}-\d{2}-\d{2}$/.test(b.date||"")||!(price>=0&&price<1e7))return null;
    return{id,app:b.app,date:b.date,time:/^\d{2}:\d{2}$/.test(b.time||"")?b.time:"",km:km>=0&&km<1e5?r2(km):null,price:r2(price),from:txt(b.from),to:txt(b.to)};
  },
  newId:app=>(app||"")+":m"+Date.now().toString(36)+Math.random().toString(36).slice(2,6),
  get(id){return this.all().find(r=>r.id===id)||null},
  /* Send a change to the sheet. With no signal, or while Google needs a reconnect, it waits in the Outbox instead, so it is never lost.
     Any other error goes to the user, and the ride stays as it was. queue = [[id, ride or null when deleted]] */
  async send(action,p,queue){
    if(ridesDemo()||!Auth.synced())return;
    if(navigator.onLine!==false&&!queue.some(([id])=>Outbox.has(id))){
      try{return await remote(action,p)}catch(e){if(!Outbox.retryable(e))throw e}
    }
    queue.forEach(([id,ride])=>Outbox.pushRide(id,ride));
  },
  /* a ride the user typed in by hand */
  async addManual(b){
    const r=this.build({...b,id:this.newId(b.app)});
    if(!r)throw new Error("Please choose the app and enter a valid price");
    await this.send("addRides",{rides:[r]},[[r.id,r]]);
    this.keep([...this.all(),r]);
    return r;
  },
  /* The ID starts with the app's key, so a ride moved to another app gets a new one. Its time is kept unless given.
     When real connectors arrive: remember deleted ride IDs, or fetchOne() brings back those of the last RIDE_OVERLAP_DAYS. */
  async update(id,b){
    const old=this.get(id);if(!old)throw new Error("This ride is no longer in Safri");
    const r=this.build({time:old.time,...b,id:b.app===old.app?id:this.newId(b.app)});
    if(!r)throw new Error("Please choose the app and enter a valid price");
    await this.send("updateRide",{id,ride:r},r.id===id?[[id,r]]:[[r.id,r],[id,null]]);
    this.keep(this.all().map(x=>x.id===id?r:x));
    return r;
  },
  async remove(id){
    await this.send("deleteRide",{id},[[id,null]]);
    this.keep(this.all().filter(r=>r.id!==id));
  },
  /* Undo: the deleted ride again, with the same ID */
  async restore(r){
    await this.send("addRides",{rides:[r]},[[r.id,r]]);
    if(!this.get(r.id))this.keep([...this.all(),r]);
  },
  /* one ride as a connector gives it: {id, endedAt, price, km, from, to, status}; only completed rides count */
  clean(app,x){
    const t=x&&x.status==="completed"&&x.id?new Date(x.endedAt):null;
    if(!t||isNaN(t))return null;
    const p=n=>String(n).padStart(2,"0");
    return this.build({...x,app,id:app+":"+x.id,date:t.getFullYear()+"-"+p(t.getMonth()+1)+"-"+p(t.getDate()),time:p(t.getHours())+":"+p(t.getMinutes())});
  },

  async connect(app){
    await this.connector(app).connect();
    this.setLink(app,{at:Date.now(),last:0});
    return this.fetch([app]);
  },
  /* New rides from the connected apps (or just these). One run at a time. One app failing does not stop the other. */
  async fetch(apps=Object.keys(this.links())){
    while(this.running)await this.running;
    let done;this.running=new Promise(r=>done=r);
    const out={added:0,errors:[]};
    try{
      for(const app of apps){
        if(!this.links()[app]||this.links()[app].expired)continue;
        try{out.added+=await this.fetchOne(app)}
        catch(e){
          if(e.code==="login"){this.setLink(app,{...this.links()[app],expired:true});out.errors.push(rideApp(app)+": please log in again")}
          else out.errors.push(rideApp(app)+": "+e.message);
        }
      }
    }finally{this.running=null;done()}
    return out;
  },
  async fetchOne(app){
    const who=this.key("list"),link=this.links()[app],now=Date.now();
    const got=await this.connector(app).fetch({since:link.last?link.last-RIDE_OVERLAP_DAYS*864e5:0,link});
    if(this.key("list")!==who||!this.links()[app])return 0;                /* signed out or disconnected meanwhile */
    const have=new Set(this.all().map(r=>r.id)),fresh=[];
    for(const x of got){const r=this.clean(app,x);if(r&&!have.has(r.id)){have.add(r.id);fresh.push(r)}}
    if(fresh.length&&!ridesDemo())await remote("addRides",{rides:fresh});     /* the sheet first: if it fails, the next fetch brings them again */
    if(fresh.length)this.keep([...this.all(),...fresh]);
    this.setLink(app,{...link,last:now,count:(link.count||0)+1});
    return fresh.length;
  },
  async disconnect(app,erase){
    while(this.running)await this.running;
    await this.connector(app).disconnect();
    if(erase){if(!ridesDemo()){await remote("deleteRides",{app});this.list(app).filter(r=>Outbox.has(r.id)).forEach(r=>Outbox.pushRide(r.id,null))}this.keep(this.all().filter(r=>r.app!==app))}
    this.setLink(app,null);
  },
  /* due for a quiet fetch: connected, online and not checked in the last few minutes */
  stale(){return ridesOn()&&!!Auth.mode&&navigator.onLine!==false&&Object.values(this.links()).some(l=>!l.expired&&Date.now()-l.last>RIDE_AUTO_MS)},

  /* one month's totals; cost per km uses only the rides whose km is known */
  stats(ym,app="all"){
    const l=this.list(app).filter(r=>r.date.startsWith(ym)),k=l.filter(r=>r.km>0),sum=(a,f)=>r2(a.reduce((s,r)=>s+r[f],0)),km=sum(k,"km");
    return{n:l.length,spent:sum(l,"price"),km,perKm:km?sum(k,"price")/km:null,noKm:l.length-k.length};
  }
};
