/* What the glass header needs to know: is it over Home's green (then it is dark glass), or has the page moved under it (then the page fades out behind it) */
const glassEdge=document.body.appendChild(Object.assign(document.createElement("div"),{className:"edge"}));
const glassWide=matchMedia("(min-width:900px)");
function tintGlass(){
  const hd=document.querySelector(".hd"),hero=document.querySelector(".app>.eff");
  const dark=!!hd&&!!hero&&!glassWide.matches&&hero.getBoundingClientRect().bottom>hd.getBoundingClientRect().bottom;
  if(hd&&!hd.dataset.seen){hd.dataset.seen="1";hd.classList.add("new");hd.classList.toggle("dark",dark);hd.offsetWidth;hd.classList.remove("new")}   /* a new header starts in the right colour, without a flash */
  if(hd)hd.classList.toggle("dark",dark);
  glassEdge.classList.toggle("on",!!Auth.mode&&!dark&&scrollY>6);
  if(Auth.mode)document.querySelectorAll('meta[name="theme-color"]').forEach(m=>{m.content=dark?getComputedStyle(document.documentElement).getPropertyValue("--hero-b").trim():m.dataset.c||m.content});   /* the phone's status bar follows */
}
{
  let waiting=false;
  const later=()=>{if(waiting)return;waiting=true;requestAnimationFrame(()=>{waiting=false;tintGlass()})};
  addEventListener("scroll",later,{passive:true});addEventListener("resize",later);
}
