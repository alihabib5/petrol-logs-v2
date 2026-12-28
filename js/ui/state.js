/* UI state, helpers, icons, tab list */
const S={tab:"home",svcForm:null,flash:"",side:(()=>{try{return localStorage.getItem("petrol-side")==="1"}catch(e){return false}})(),vid:null,vehicles:[],data:null,month:(d=>d.getFullYear()+"-"+String(d.getMonth()+1).padStart(2,"0"))(new Date()),rv:"*",report:null,sync:"",busy:false,syncing:false,entering:true,view:null,gaugeOff:null,lf:{q:"",tmin:"",tmax:"",type:"all",kmin:"",kmax:""},lfOpen:false,picking:false,trail:[],sel:new Set(),deleting:false,reconnecting:false};
const $=s=>document.querySelector(s);
const esc=s=>String(s).replace(/[&<>"]/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[c]));
const f1=(n,approx)=>n===null||n===undefined?"–":(approx?"~":"")+n.toFixed(1);
const money=n=>"Rs "+Math.round(n).toLocaleString();
const IC={rides:'<path d="M6 21a2.5 2.5 0 100-5 2.5 2.5 0 000 5zM18 9.5c2-2.300 3-3.700 3-5a3 3 0 00-6 0c0 1.300 1 2.700 3 5zM8.500 18.500H16a3 3 0 000-6H9a3 3 0 010-6h2.500" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>',
 home:'<path d="M3 11l9-8 9 8M5 10v10h5v-6h4v6h5V10" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/>',
 log:'<path d="M5 4h14v16H5zM9 9h6M9 13h6M9 17h3" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>',
 car:'<path d="M4 15l2-6h12l2 6v4h-3v-2H7v2H4zM7 14h.01M17 14h.01" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>',
 rep:'<path d="M5 20V10M12 20V4M19 20v-7" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>',
 svc:'<path d="M14.7 6.3a4 4 0 005 5L21 13l-8 8-3-3 6.3-6.3a4 4 0 01-5-5L9 4.4 7.6 3 3 7.6 4.4 9l2.3-2.3a4 4 0 005 5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>',
 srv:'<path d="M12 12a4 4 0 100-8 4 4 0 000 8zM4 21c0-4 4-6 8-6s8 2 8 6" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>'};
/* [key, phone label, sidebar label (optional)]. The sidebar shows them all; the phone's bottom bar shows BAR, Vehicles and Account open from the page header there, and Rides from Home */
const TABS=[["home","Home"],["log","Log"],["svc","Service"],["rep","Reports"],...(ridesOn()?[["rides","Rides"]]:[]),["cars","Vehicles"],["srv","Account","Users"]];
const BAR=["home","log","svc","rep"];
/* Pages outside the bar remember where they were opened from, for their Back button. Returns the new list of pages to go back through. */
const nextTrail=(trail,from,to)=>BAR.includes(to)?[]:trail.includes(to)?trail.slice(0,trail.indexOf(to)):from===to?trail:[...trail,from];
