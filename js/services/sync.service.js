/* SyncService: upload anything waiting in the Outbox first, then read the sheet, then put still-waiting changes back on top. */
const SyncService={_run:null,
/* one sync at a time per user: a second request gets the result of the one already running */
pull(){
  const id=Auth.id;
  if(this._run?.id===id)return this._run.done;
  const run={id};run.done=this.sync(id).finally(()=>{if(this._run===run)this._run=null});
  this._run=run;return run.done;
},
/* the whole sheet, read again when something was saved meanwhile: the older answer would undo that change on this device */
async read(){
  for(;;){
    await Writes.done();
    const before=Writes.count,j=await remote("all");
    if(before===Writes.count)return j;
  }
},
async sync(id){
  if(!Auth.synced())return false;
  await Outbox.flush();
  const j=await this.read();if(!j||Auth.id!==id)return false;      /* someone else signed in meanwhile: these are not their records */
  DB.v=j.vehicles;DB.l=j.logs;DB.s=j.services||{};DB.r=j.rides||[];Outbox.apply();DB.save();return true}};
