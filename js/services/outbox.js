/* Outbox: fill-up and ride changes made with no signal (or while Google needs a reconnect) wait here, per user, in this browser,
   and go to the Google Sheet when the connection is back. The entry is already in the local cache, so it shows in the Log at once.
   Operations: addLog, updateLog, deleteLog for fill-ups; putRide (add or change), dropRide for rides. Order is kept, and edits to a waiting entry are merged into it. */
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
  push(op,plate,id,log){
    const q=this.list(),i=q.findIndex(o=>o.id===id);
    if(op==="addLog"&&i>=0&&q[i].op==="deleteLog"){q.splice(i,1);this.save();return}   /* deleted while offline, then undone: the sheet row was never removed */
    if(op==="deleteLog"){
      const was=i>=0?q[i].op:null;
      if(i>=0)q.splice(i,1);
      if(was!=="addLog")q.push({op,plate,id});            /* never uploaded: nothing to delete in the sheet */
    }else if(i>=0)q[i]={op:q[i].op,plate,id,log};          /* still waiting: keep its first operation, newest data */
    else q.push({op,plate,id,log});
    this.save();
  },
  /* one entry per ride: the newest version, or null when it was deleted. Both are safe to send twice, so a lost reply does no harm */
  pushRide(id,ride){
    const o=ride?{op:"putRide",id,log:ride}:{op:"dropRide",id},q=this.list(),i=q.findIndex(x=>x.id===id);
    if(i>=0)q[i]=o;else q.push(o);
    this.save();
  },
  /* Upload everything waiting. Stops (and throws) when there is still no connection, so the caller never replaces its cache
     with older sheet data. An entry Google rejects for another reason stays, with its message, and the rest go on. */
  async flush(){
    if(this.busy||!Auth.synced()||!this.list().length)return;
    this.busy=true;
    try{
      for(const o of [...this.list()]){
        try{
          if(o.op==="putRide")await Gs.updateRide({id:o.id,ride:o.log});      /* adds the row when it is not in the sheet yet */
          else if(o.op==="dropRide")await Gs.deleteRide({id:o.id});
          else if(o.op==="addLog"){await Gs.ensure();if(await Gs.rowOf(o.plate,o.id)<0)await Gs.addLog({plate:o.plate,log:o.log})}   /* the row check stops a double add when an earlier reply was lost */
          else if(o.op==="updateLog"){try{await Gs.updateLog({plate:o.plate,log:o.log})}catch(e){if(/not found/i.test(e.message))await Gs.addLog({plate:o.plate,log:o.log});else throw e}}
          else await Gs.deleteLog({plate:o.plate,id:o.id});
          this._q=this.list().filter(x=>x!==o);this.save();
        }catch(e){
          if(this.retryable(e))throw e;
          o.err=e.message;this.save();
        }
      }
    }finally{this.busy=false}
  },
  /* put waiting changes back on top of data just read from the sheet */
  apply(){
    for(const o of this.list()){
      if(o.op==="putRide"||o.op==="dropRide"){DB.r=[...DB.r.filter(r=>r.id!==o.id),...(o.log?[o.log]:[])];continue}
      const a=DB.l[o.plate];if(!a)continue;
      const i=a.findIndex(x=>x.id===o.id);
      if(o.op==="deleteLog"){if(i>=0)a.splice(i,1)}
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
