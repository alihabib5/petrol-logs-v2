/* Outbox: fill-up, service and ride changes made with no signal (or while Google needs a reconnect) wait here, per user, in this browser,
   and go to the Google Sheet when the connection is back. The entry is already in the local cache, so it shows in the app at once.
   Operations: addLog, updateLog, deleteLog for fill-ups; addService, updateService, deleteService for service visits; putRide (add or change), dropRide for rides. Order is kept, and a waiting entry has only its newest change. */
const Outbox={
  _k:null,_q:[],busy:false,
  key:()=>"petrol-outbox:"+Auth.id,
  list(){
    const k=this.key();
    if(this._k!==k){this._k=k;try{this._q=JSON.parse(localStorage.getItem(k))||[]}catch(e){this._q=[]}}
    return this._q;
  },
  save(){try{localStorage.setItem(this.key(),JSON.stringify(this._q))}catch(e){}},
  /* the entry is waiting to upload */
  has(id){return Auth.synced()&&this.list().some(o=>o.id===id)},
  /* worth keeping the change and trying again later: no network, or Google needs the user to reconnect */
  retryable(e){return navigator.onLine===false||(e&&e.name==="TypeError"&&/fetch|network|load failed/i.test(e.message))||/could not load|reconnect/i.test((e&&e.message)||"")},
  /* One entry per fill-up, visit or ride: the newest change replaces an older one. Whether the older one already reached the sheet cannot be known
     here (its reply may be lost, or it may be uploading now), so flush looks in the sheet, and every operation is safe to send twice. */
  put(o){
    const q=this.list(),i=q.findIndex(x=>x.id===o.id);
    if(i>=0)q[i]=o;else q.push(o);
    this.save();
  },
  /* A change goes straight to the sheet only when nothing else is on its way: rows are found by their place, so two changes at once could hit the wrong one. An entry Google refused does not hold up the others */
  clear(id){return !this.busy&&!this.list().some(o=>!o.err||o.id===id)},
  /* add... = new and not changed since: a row already in the sheet is left alone, as another device may have edited it. Any later change here is an update..., which wins */
  push(op,plate,id,log){
    if(op.startsWith("delete"))return this.put({op,plate,id});
    this.put({op:this.list().some(x=>x.id===id)?op.replace("add","update"):op,plate,id,log});
  },
  /* a vehicle was removed, and its sheet tab with it: nothing is left to change there */
  dropVehicle(plate){this._q=this.list().filter(o=>o.plate!==plate);this.save()},
  /* ride = the newest version, or null when it was deleted */
  pushRide(id,ride){this.put(ride?{op:"putRide",id,log:ride}:{op:"dropRide",id})},
  /* Upload everything waiting. Stops (and throws) when there is still no connection, so the caller never replaces its cache
     with older sheet data. An entry Google rejects for another reason stays, with its message, and the rest go on. */
  async flush(){
    if(this.busy||!Auth.synced()||!this.list().length)return;
    this.busy=true;
    const user=this.key(),tried=new Set();
    try{
      /* a change made during the upload joins the list and goes out too; each is tried once */
      for(let o;user===this.key()&&(o=this.list().find(x=>!tried.has(x)));){
        tried.add(o);
        try{
          if(o.op==="putRide")await Gs.updateRide({id:o.id,ride:o.log});      /* adds the row when it is not in the sheet yet */
          else if(o.op==="dropRide")await Gs.deleteRide({id:o.id});
          else await this.upload(o);
          this._q=this.list().filter(x=>x!==o);this.save();
        }catch(e){
          if(this.retryable(e))throw e;
          o.err=e.message;this.save();
        }
      }
    }finally{this.busy=false}
  },
  /* a fill-up (on its vehicle's tab) or a service visit (all on one tab) */
  async upload({op,plate,id,log}){
    const svc=op.endsWith("Service"),p={plate,log};
    if(op.startsWith("delete"))return Gs[op]({plate,id});
    if(op.startsWith("add")){                            /* the row check stops a double add when an earlier reply was lost */
      await(svc?Gs.svcTab():Gs.ensure());
      if(await Gs.rowOf(svc?SVC_TAB:plate,id)<0)await Gs[op](p);
      return;
    }
    try{await Gs[op](p)}catch(e){if(!/not found/i.test(e.message))throw e;await Gs[op.replace("update","add")](p)}
  },
  /* put waiting changes back on top of data just read from the sheet */
  apply(){
    for(const o of this.list()){
      if(o.op==="putRide"||o.op==="dropRide"){DB.r=[...DB.r.filter(r=>r.id!==o.id),...(o.log?[o.log]:[])];continue}
      if(!DB.l[o.plate])continue;                         /* the vehicle is not in the sheet any more */
      const a=o.op.endsWith("Service")?DB.s[o.plate]||(DB.s[o.plate]=[]):DB.l[o.plate];
      const i=a.findIndex(x=>x.id===o.id);
      if(o.op.startsWith("delete")){if(i>=0)a.splice(i,1)}
      else if(i>=0)a[i]=o.log;else a.push(o.log);
    }
  },
  failed(){return this.list().filter(o=>o.err)},
  /* back online: upload, refresh from the sheet, redraw */
  async auto(){
    if(!Auth.synced()||Auth.needsReconnect||!this.list().length||this.busy||S.syncing)return;
    try{await SyncService.pull();S.sync="Synced with Google Drive ✓"}catch(e){}
    refresh();
  }
};
