/* Preferences: theme (system / light / dark) and service emails. Saved on this device. */
const Prefs={
  d:{theme:"system",mail:true},
  load(){try{Object.assign(this.d,JSON.parse(localStorage.getItem("petrol-prefs"))||{})}catch(e){}this.applyTheme()},
  set(k,v){this.d[k]=v;try{localStorage.setItem("petrol-prefs",JSON.stringify(this.d))}catch(e){}if(k==="theme")this.applyTheme()},
  applyTheme(){const r=document.documentElement;if(!r)return;if(this.d.theme==="system")r.removeAttribute("data-theme");else r.setAttribute("data-theme",this.d.theme)}
};
Prefs.load();
