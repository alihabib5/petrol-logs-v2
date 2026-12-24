/* Reminder: when a saved fuel log takes a vehicle to (or past) a service km, ask the service-reminder Edge Function to email the signed-in user.
   The function takes the address from the verified sign-in, never from here, and sends each reminder once even from two devices.
   Nothing is sent in offline mode or when the user switched the emails off. No signal or a failed send: the vehicle waits here and is tried again later. */
const Reminder={
  busy:false,next:0,
  key:()=>"petrol-remind:"+Auth.id,
  get(k){const s=kv.get(k)||{};return{wait:s.wait||[],sent:s.sent||[]}},
  on:()=>Account.ok()&&(Auth.mode==="google"||Auth.mode==="account")&&Prefs.d.mail!==false,
  /* a fuel log was added or edited; not awaited, so it never slows or fails the save */
  logged(vid){
    if(!this.on())return;
    const k=this.key(),s=this.get(k);if(!s.wait.includes(vid)){s.wait.push(vid);kv.set(k,s)}
    this.next=0;this.flush();
  },
  async flush(){
    if(this.busy||!this.on()||navigator.onLine===false||Date.now()<this.next)return;
    const k=this.key();if(!this.get(k).wait.length)return;
    this.busy=true;
    try{
      for(const vid of this.get(k).wait){
        for(;;){                                             /* look again after each send: another log may have been saved meanwhile */
          if(this.key()!==k)return;                          /* someone else signed in */
          const sent=this.get(k).sent,v=DB.v.find(x=>x.id===vid),items=v?ServiceLogService.due(vid).filter(x=>!sent.includes(x.key)).slice(0,20):[];
          if(!items.length)break;
          if(!await this.send(v,items))return;
          const s=this.get(k);s.sent=[...s.sent,...items.map(x=>x.key)].slice(-300);kv.set(k,s);
        }
        const s=this.get(k);s.wait=s.wait.filter(x=>x!==vid);kv.set(k,s);
      }
    }finally{this.busy=false}
  },
  async send(v,items){
    const c=PETROL_CONFIG,body={vehicle:{plate:v.plate,name:v.name},odometer:ServiceLogService.odo(v.id),items};
    if(Auth.mode==="google"){if(!Auth.token||Date.now()>=Auth.exp)return false;body.google_token=Auth.token}
    else{if(await Account.renew()!=="ok")return false;body.account_token=kv.get("petrol-acct").access}
    try{
      const r=await fetch(c.SUPABASE_URL.replace(/\/$/,"")+"/functions/v1/service-reminder",{method:"POST",
        headers:{"Content-Type":"application/json",apikey:c.SUPABASE_PUBLISHABLE_KEY},body:JSON.stringify(body)});
      if(r.ok)return true;
    }catch(e){}
    this.next=Date.now()+5*60000;return false;               /* do not hammer a server that is failing */
  }
};
addEventListener("online",()=>{Reminder.next=0;Reminder.flush()});
