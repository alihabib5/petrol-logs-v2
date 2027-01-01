/* Safri accounts: sign in with an email and password (2.20.0).
   An account only says who you are (name, email). The browser talks to Supabase Auth directly with the publishable key. Passwords are handled by Supabase Auth, which stores them hashed;
   this app keeps one only while a new account waits to be verified, encrypted (see seal). The confirm and password reset emails come from our own Gmail: /api/auth-email (api/auth-email.mjs, on Vercel). Vehicle records stay on the device until the user connects a Google Sheet (see js/ui/connect.js). */
const EMAIL_RE=/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const Account={
  ok:()=>!!(PETROL_CONFIG.SUPABASE_URL&&PETROL_CONFIG.SUPABASE_PUBLISHABLE_KEY),
  url:p=>PETROL_CONFIG.SUPABASE_URL.replace(/\/$/,"")+p,
  async req(path,body,opt={}){
    let r;
    try{r=await fetch(this.url(path),{method:opt.method||"POST",headers:{"Content-Type":"application/json",apikey:PETROL_CONFIG.SUPABASE_PUBLISHABLE_KEY,...(opt.token?{Authorization:"Bearer "+opt.token}:{})},body:body?JSON.stringify(body):undefined})}
    catch(e){throw new Error("No internet connection. Connect and try again.")}
    const j=await r.json().catch(()=>({}));
    return{ok:r.ok,status:r.status,j};
  },
  /* ask our server to send an account email; its error text is written for people */
  async mail(body){
    let r;
    try{r=await fetch(Platform.api("/api/auth-email"),{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(body)})}
    catch(e){throw new Error("No internet connection. Connect and try again.")}
    if(!r.ok){const j=await r.json().catch(()=>({}));throw new Error(j.error||"Could not send the email. Try again in a few minutes.")}
  },
  /* what is saved in this browser: the session and the plain facts about the person (never the password) */
  save(s){
    const u={sub:s.user.id,name:s.user.name||"",email:s.user.email||""};
    kv.set("petrol-acct",{access:s.access_token,refresh:s.refresh_token,exp:Date.now()+(s.expires_in||3600)*1000,user:u});
    return u;
  },
  userOf(g){const m=g.user_metadata||{};return{id:g.id,email:g.email,name:m.name||""}},
  pwError(p){
    if(p.length<8)return"Use at least 8 characters for the password";
    if(p.length>72)return"The password can be at most 72 characters";
    if(/^(.)\1+$/.test(p)||["password","12345678","123456789","qwertyuiop","11111111"].includes(p.toLowerCase()))return"That password is too easy to guess. Choose another";
    return"";
  },
  async login(email,password){
    email=email.trim().toLowerCase();
    if(!email||!password)throw new Error("Enter your email and password");
    if(!EMAIL_RE.test(email))throw new Error("Enter a valid email");
    const r=await this.req("/auth/v1/token?grant_type=password",{email,password});
    if(!r.ok){
      const code=r.j.error_code||"";
      if(code==="email_not_confirmed")throw new Error("Please confirm your email first. Open the link we sent you, then sign in.");
      if(r.status===429)throw new Error("Too many tries. Wait a few minutes and try again.");
      if(r.status>=500)throw new Error("Could not sign in. Try again.");
      throw new Error("Wrong email or password. Just signed up? Click Verify Email in the email we sent you first.");
    }
    Auth.startAccount(this.save({...r.j,user:this.userOf(r.j.user)}));
  },
  async signup(f){
    const name=f.name.trim().replace(/\s+/g," "),email=f.email.trim().toLowerCase();
    if(!name)throw new Error("Enter your name");
    if(name.length>60)throw new Error("Your name can be at most 60 characters");
    if(!EMAIL_RE.test(email))throw new Error("Enter a valid email");
    const pe=this.pwError(f.password);if(pe)throw new Error(pe);
    const{key,sealed}=await this.seal(f.password);
    await this.mail({action:"signup",name,email,key});
    kv.set("petrol-signup",sealed);
    return{email};
  },
  /* The password typed at sign-up waits here, encrypted, until the email is verified. Only the link in the email has the key, so neither
     this browser alone nor our server can read it, and a stranger who signs up with your address never gets a password onto the account. */
  hex:b=>[...b].map(x=>x.toString(16).padStart(2,"0")).join(""),
  bytes:h=>new Uint8Array((h.match(/../g)||[]).map(x=>parseInt(x,16))),
  aes:k=>crypto.subtle.importKey("raw",k,"AES-GCM",false,["encrypt","decrypt"]),
  async seal(password){
    const k=crypto.getRandomValues(new Uint8Array(16)),iv=crypto.getRandomValues(new Uint8Array(12));
    const data=await crypto.subtle.encrypt({name:"AES-GCM",iv},await this.aes(k),new TextEncoder().encode(password));
    return{key:this.hex(k),sealed:{at:Date.now(),iv:this.hex(iv),data:this.hex(new Uint8Array(data))}};
  },
  /* the password, or "" when this is not the browser that signed up */
  async unseal(key){
    const s=kv.get("petrol-signup");if(!s||!s.data||!/^[0-9a-f]{32}$/.test(key))return"";
    try{return new TextDecoder().decode(await crypto.subtle.decrypt({name:"AES-GCM",iv:this.bytes(s.iv)},await this.aes(this.bytes(key)),this.bytes(s.data)))}
    catch(e){return""}                                            /* a different sign-up: ask for a password instead */
  },
  dropOldSignup(){const s=kv.get("petrol-signup");if(s&&!(Date.now()-s.at<864e5))kv.del("petrol-signup")},   /* links expire within a day */
  async forgot(email){
    email=email.trim().toLowerCase();
    if(!EMAIL_RE.test(email))throw new Error("Enter the email you signed up with");
    await this.mail({action:"recover",email});
  },
  /* A link from one of our emails (confirm account, reset password) opens the app with a one-time code after "#", where servers never see it */
  readHash(){
    const p=new URLSearchParams(location.hash.replace(/^#/,"")),code=p.get("token_hash"),type=p.get("type");
    if(!code||!["signup","recovery"].includes(type))return null;
    try{history.replaceState(null,"",location.pathname+location.search)}catch(e){}
    return{type,code,key:p.get("k")||""};
  },
  /* swap the one-time code for a session */
  async openLink({type,code}){
    const r=await this.req("/auth/v1/verify",{type,token_hash:code});
    if(!r.ok||!r.j.access_token)throw new Error(r.status>=500||r.status===429?"Could not open the link. Try again in a few minutes.":"This link has expired or was already used. Ask for a new one.");
    return{type,email:r.j.user&&r.j.user.email||"",access:r.j.access_token,refresh:r.j.refresh_token||"",expires:r.j.expires_in||3600};
  },
  /* Open a link from an email. True: signed in. False: S.rec is ready and the person must choose a password (js/ui/views/login.js) */
  async followLink(link){
    S.rec=await this.openLink(link);
    const password=link.type==="signup"?await this.unseal(link.key):"";
    if(!password)return false;
    try{await this.setPassword(password);return true}
    catch(e){S.sync=e.message;return false}
  },
  async setPassword(password){
    const h=S.rec;if(!h)throw new Error("This link has expired. Ask for a new one.");
    const r=await this.req("/auth/v1/user",{password},{method:"PUT",token:h.access});
    if(!r.ok&&r.j.error_code!=="same_password")throw new Error(r.j.msg||r.j.message||"Could not save the password. Try again.");   /* same: an earlier try did save it */
    await this.finishLink(h);S.rec=null;kv.del("petrol-signup");
  },
  /* left the "choose a password" form: end the session its link opened */
  dropLink(){
    const h=S.rec;S.rec=null;
    if(h)this.req("/auth/v1/logout?scope=local",null,{token:h.access}).catch(()=>{});      /* offline: it runs out by itself */
  },
  async finishLink(h){
    const r=await this.req("/auth/v1/user",null,{method:"GET",token:h.access});
    if(!r.ok)throw new Error("This link has expired. Ask for a new one.");
    Auth.startAccount(this.save({access_token:h.access,refresh_token:h.refresh,expires_in:h.expires,user:this.userOf(r.j)}));
  },
  async finishReset(password,confirm){
    const pe=this.pwError(password);if(pe)throw new Error(pe);
    if(password!==confirm)throw new Error("The two passwords do not match");
    await this.setPassword(password);
  },
  /* Delete the signed-in user's sign-in and reminder records on our side, then everything this device keeps for them. Their Google Sheet is theirs and stays. */
  async remove(){
    const body={};
    if(Auth.mode==="google")body.google_token=await Auth.bearer();
    else{
      const st=await this.renew();
      if(st==="offline")throw new Error("No internet connection. Connect and try again.");
      if(st!=="ok")throw new Error("Your session ended. Sign in again, then delete the account.");
      body.account_token=kv.get("petrol-acct").access;
    }
    let r;
    try{r=await fetch(Platform.api("/api/delete-account"),{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(body)})}
    catch(e){throw new Error("No internet connection. Connect and try again.")}
    if(!r.ok){const j=await r.json().catch(()=>({}));throw new Error(j.error||"Could not delete the account. Try again in a few minutes.")}
    const mine=":"+Auth.id;
    DB.clear();Auth.signOut();                                      /* in this order: once signed out, DB means the records kept without an account */
    Object.keys(localStorage).filter(k=>(k+":").includes(mine+":")).forEach(k=>localStorage.removeItem(k));
    if(Platform.native)await Platform.n.forget();
  },
  restore(){
    const s=kv.get("petrol-acct");if(!s||!s.user||!s.user.sub)return false;
    Auth.startAccount(s.user);return true;
  },
  /* Keep the session fresh without ever getting in the way: no connection is not a reason to sign anyone out. */
  renew(){return this._rn=this._rn||this._renew().finally(()=>{this._rn=null})},   /* one at a time: a refresh token works once */
  async _renew(){
    const s=kv.get("petrol-acct");if(!s)return"expired";
    if(s.exp>Date.now()+60000)return"ok";
    let r;try{r=await this.req("/auth/v1/token?grant_type=refresh_token",{refresh_token:s.refresh})}catch(e){return"offline"}
    if(r.ok&&r.j.access_token){this.save({access_token:r.j.access_token,refresh_token:r.j.refresh_token,expires_in:r.j.expires_in,user:this.userOf(r.j.user)});return"ok"}
    return r.status>=500||r.status===429?"offline":"expired";
  }
};
