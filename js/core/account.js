/* Safri accounts: sign in with an email and password (2.20.0).
   An account only says who you are (name, email). The browser talks to Supabase Auth directly with the publishable key. Passwords are handled by Supabase Auth, which stores them hashed;
   this app never keeps one. The confirm and password reset emails come from our own Gmail: /api/auth-email (api/auth-email.mjs, on Vercel). Vehicle records stay on the device until the user connects a Google Sheet (see js/ui/connect.js). */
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
    try{r=await fetch("/api/auth-email",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(body)})}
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
      throw new Error("Wrong email or password");
    }
    Auth.startAccount(this.save({...r.j,user:this.userOf(r.j.user)}));
  },
  async signup(f){
    const name=f.name.trim().replace(/\s+/g," "),email=f.email.trim().toLowerCase();
    if(!name)throw new Error("Enter your name");
    if(name.length>60)throw new Error("Your name can be at most 60 characters");
    if(!EMAIL_RE.test(email))throw new Error("Enter a valid email");
    await this.mail({action:"signup",name,email});
    return{email};                                /* they choose a password from the link in the email */
  },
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
    return{type,code};
  },
  /* swap the one-time code for a session */
  async openLink({type,code}){
    const r=await this.req("/auth/v1/verify",{type,token_hash:code});
    if(!r.ok||!r.j.access_token)throw new Error(r.status>=500||r.status===429?"Could not open the link. Try again in a few minutes.":"This link has expired or was already used. Ask for a new one.");
    return{email:r.j.user&&r.j.user.email||"",access:r.j.access_token,refresh:r.j.refresh_token||"",expires:r.j.expires_in||3600};
  },
  async finishLink(h){
    const r=await this.req("/auth/v1/user",null,{method:"GET",token:h.access});
    if(!r.ok)throw new Error("This link has expired. Ask for a new one.");
    Auth.startAccount(this.save({access_token:h.access,refresh_token:h.refresh,expires_in:h.expires,user:this.userOf(r.j)}));
  },
  async finishReset(password,confirm){
    const pe=this.pwError(password);if(pe)throw new Error(pe);
    if(password!==confirm)throw new Error("The two passwords do not match");
    const h=S.rec;if(!h)throw new Error("This link has expired. Ask for a new one.");
    const r=await this.req("/auth/v1/user",{password},{method:"PUT",token:h.access});
    if(!r.ok)throw new Error(r.j.msg||r.j.message||"Could not change the password. Ask for a new link.");
    S.rec=null;await this.finishLink(h);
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
