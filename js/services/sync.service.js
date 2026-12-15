/* SyncService: upload anything waiting in the Outbox first, then read the sheet, then put still-waiting changes back on top. */
const SyncService={async pull(){
  if(Auth.mode!=="google")return false;
  await Outbox.flush();
  const j=await remote("all");if(!j)return false;
  DB.v=j.vehicles;DB.l=j.logs;DB.s=j.services||{};Outbox.apply();DB.save();return true}};
