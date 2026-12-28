/* Efficiency line on Home. Dragging (or the arrow keys) puts one fill-up's figure into the big number and the gauge; letting go returns to the average. */
const CH={w:326,h:132,x:14,top:26,bottom:28,max:12};               /* drawing size and margins; max = fill-ups shown */
const chartRows=()=>S.data?S.data.rows.filter(r=>r.eff!==null).slice(-CH.max):[];

/* the average belongs to all fill-ups, so it can lie outside the ones shown: the scale includes it */
function chartPts(vals,avg){
  const lo=Math.min(avg,...vals),hi=Math.max(avg,...vals),pad=Math.max((hi-lo)*.12,.1);
  const x=i=>vals.length<2?CH.w/2:CH.x+i*(CH.w-2*CH.x)/(vals.length-1);
  const y=n=>CH.top+(hi+pad-n)/(hi-lo+2*pad)*(CH.h-CH.top-CH.bottom);
  return{pts:vals.map((v,i)=>({x:x(i),y:y(v)})),avgY:y(avg)};
}
function chartHTML(avg,L){
  const rows=chartRows(),vals=rows.map(r=>r.eff),n=vals.length;
  if(n<2)return `<p class="ch-few">${n?`One more ${L.fill} and your chart appears here.`:L.needTwo}</p>`;
  const {pts,avgY}=chartPts(vals,avg),hi=vals.indexOf(Math.max(...vals)),lo=vals.indexOf(Math.min(...vals)),day=r=>dayDate(r.date).slice(4);
  const mark=(i,dy)=>`<text class="ch-t num" x="${pts[i].x}" y="${pts[i].y+dy}">${vals[i].toFixed(1)}</text>`;
  return `<div class="ch" id="ch" role="slider" tabindex="0" aria-label="Efficiency by ${L.fill}" aria-valuemin="1" aria-valuemax="${n}" aria-valuenow="${n}" aria-valuetext="Average ${avg.toFixed(1)} ${L.effLong}"><svg viewBox="0 0 ${CH.w} ${CH.h}" aria-hidden="true">
    <line class="ch-avg" x1="0" x2="${CH.w}" y1="${avgY}" y2="${avgY}"/><polyline class="ch-line" points="${pts.map(p=>p.x+","+p.y).join(" ")}"/><line class="ch-cur" x1="0" x2="0" y1="0" y2="${CH.h}"/>
    ${mark(hi,-11)}${hi===lo?"":mark(lo,21)}${pts.map(p=>`<circle class="ch-dot" cx="${p.x}" cy="${p.y}" r="4"/>`).join("")}</svg></div>
  <div class="ch-x num"><span>${day(rows[0])}</span><span>Drag across to see each ${L.fill}</span><span>${day(rows[n-1])}</span></div>`;
}

/* changed digits roll up or down; the ones that stay the same do not move */
function rollDigits(el,text,up){
  const old=el.dataset.v||el.textContent;el.dataset.v=text;
  if(old===text)return;
  if(old.length!==text.length||matchMedia("(prefers-reduced-motion:reduce)").matches){el.textContent=text;return}
  el.innerHTML=[...text].map((c,i)=>c===old[i]?`<span>${c}</span>`:`<span class="rl ${up?"up":"dn"}"><i aria-hidden="true">${old[i]}</i><b>${c}</b></span>`).join("");
}
function bindChart(){
  const ch=$("#ch");if(!ch)return;
  const L=UL(curV()),avg=S.data.avg,rows=chartRows(),{pts}=chartPts(rows.map(r=>r.eff),avg),num=$("#effN"),unit=$("#effU"),arc=document.querySelector(".eff .arc"),cur=ch.querySelector(".ch-cur"),dots=[...ch.querySelectorAll(".ch-dot")];
  const unitText=unit.textContent,max=gaugeMax(S.data,L);
  let at=-1,shown=avg;
  const show=i=>{
    if(i===at)return;at=i;
    const r=rows[i],v=r?r.eff:avg,t=r?rowTotal(r):null;
    rollDigits(num,v.toFixed(1),v>=shown);shown=v;
    unit.textContent=r?`${dayDate(r.date)}${r.odometer!=null?" · "+r.odometer.toLocaleString()+" km":""}${t!=null?" · "+money(t):""}`:unitText;
    arc.style.strokeDashoffset=arcOffset(v,max);
    dots.forEach((d,n)=>d.classList.toggle("on",n===i));ch.classList.toggle("live",!!r);
    if(r){cur.setAttribute("x1",pts[i].x);cur.setAttribute("x2",pts[i].x)}
    ch.setAttribute("aria-valuenow",r?i+1:rows.length);ch.setAttribute("aria-valuetext",r?`${dayDate(r.date)}, ${v.toFixed(1)} ${L.effLong}`:`Average ${avg.toFixed(1)} ${L.effLong}`);
  };
  const near=e=>{const b=ch.getBoundingClientRect(),x=(e.clientX-b.left)/b.width*CH.w;return pts.reduce((m,p,i)=>Math.abs(p.x-x)<Math.abs(pts[m].x-x)?i:m,0)};
  ch.onpointerdown=e=>{ch.setPointerCapture(e.pointerId);show(near(e))};
  ch.onpointermove=e=>{if(e.pointerType==="mouse"||e.buttons)show(near(e))};
  ch.onpointerup=e=>{if(e.pointerType!=="mouse")show(-1)};
  ch.onpointercancel=ch.onpointerleave=ch.onblur=()=>show(-1);
  ch.onkeydown=e=>{
    const step={ArrowLeft:-1,ArrowDown:-1,ArrowRight:1,ArrowUp:1}[e.key];
    if(e.key==="Escape")return show(-1);
    if(!step)return;
    e.preventDefault();show(at<0?pts.length-1:Math.max(0,Math.min(pts.length-1,at+step)));
  };
}
