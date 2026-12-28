/* SyncService: upload anything waiting in the Outbox first, then read the sheet, then put still-waiting changes back on top. */
const SyncService={async pull(){
  if(!Auth.synced())return false;
  await Outbox.flush();
  const j=await remote("all");if(!j)return false;
  DB.v=j.vehicles;DB.l=j.logs;DB.s=j.services||{};DB.r=j.rides||[];Outbox.apply();DB.save();return true}};
