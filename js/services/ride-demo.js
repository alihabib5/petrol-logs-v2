/* Made-up rides for the preview (?rides=preview). No connection to inDrive or Yango.
   [days before connecting, time, price, km, from, to]. After the first fetch, every second one brings a ride that "just ended". */
const RideDemo=(()=>{
  const PAST={
    indrive:[[1,"18:40",620,11.2,"Liberty Market","Johar Town"],[2,"09:05",380,6.4,"Johar Town","Gulberg III"],[5,"21:15",540,9.8,"Fortress Stadium","Johar Town"],[9,"13:30",290,4.1,"Gulberg III","Mall Road"],
      [16,"08:50",400,6.6,"Johar Town","Gulberg III"],[24,"19:20",710,13.5,"DHA Phase 5","Johar Town"],[33,"10:10",350,5.9,"Model Town","Gulberg III"],[41,"22:05",980,18.7,"Allama Iqbal Airport","Johar Town"],[56,"17:45",430,7.2,"Mall Road","Model Town"]],
    yango:[[1,"08:55",410,6.5,"Johar Town","Gulberg III"],[4,"16:20",330,5.2,"Emporium Mall","Model Town"],[8,"20:40",890,null,"Allama Iqbal Airport","Johar Town"],[19,"12:15",260,3.8,"Gulberg III","Liberty Market"],
      [28,"18:05",570,10.4,"Mall Road","Johar Town"],[37,"09:30",390,6.4,"Johar Town","Gulberg III"],[50,"14:50",480,8.3,"DHA Phase 5","Gulberg III"]]};
  const NEW={indrive:[450,7.9,"Gulberg III","Model Town"],yango:[360,5.6,"Model Town","Liberty Market"]};
  const ride=(id,endedAt,price,km,from,to)=>({id,endedAt,price,km,from,to,status:"completed"});
  const connector=app=>({
    async connect(){},async disconnect(){},
    async fetch({link}){
      const n=link.count||0;
      if(!n)return PAST[app].map(([d,t,...r],i)=>{const e=new Date(link.at),[h,m]=t.split(":");e.setDate(e.getDate()-d);e.setHours(h,m,0,0);return ride(link.at+"-"+i,e.toISOString(),...r)});
      return n%2?[ride(link.at+"-new"+n,new Date().toISOString(),...NEW[app])]:[];
    }
  });
  return{indrive:connector("indrive"),yango:connector("yango")};
})();
