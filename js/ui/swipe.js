/* Fuel Log on phones: swipe a fill-up left to uncover Delete. The same action is in the fill-up's details, for keyboard and screen reader.
   Rows are redrawn while filtering, so the listeners sit on the document. */
{
  const OPEN=-88,EXTRA=-24,START=8;                                 /* px: resting open, how much further it follows the finger, movement that counts as a swipe */
  let row=null,face=null,x0=0,base=0,x=0,moved=false,skipClick=false;
  const place=(li,n)=>{li.querySelector(".lr-f").style.transform=n?`translateX(${n}px)`:"";li.classList.toggle("open",n!==0)};
  const closeOthers=keep=>document.querySelectorAll(".lr.open").forEach(li=>{if(li!==keep)place(li,0)});
  const usable=li=>{const b=li.querySelector(".lr-a");return !!b&&getComputedStyle(b).display==="none"};   /* not while selecting, nor where the row shows its buttons */

  document.addEventListener("pointerdown",e=>{
    skipClick=false;const f=e.target.closest(".lr-f"),li=f&&f.parentElement;
    if(!e.target.closest(".lr-del"))closeOthers(li);
    if(!f||!usable(li))return;
    row=li;face=f;x0=e.clientX;base=x=li.classList.contains("open")?OPEN:0;moved=false;
  });
  document.addEventListener("pointermove",e=>{
    if(!row)return;
    const d=e.clientX-x0;if(!moved&&Math.abs(d)<START)return;
    if(!moved){moved=true;face.setPointerCapture(e.pointerId);face.style.transition="none"}
    x=Math.max(OPEN+EXTRA,Math.min(0,base+d));place(row,x);
  });
  const end=()=>{
    if(!row)return;
    face.style.transition="";
    if(moved)place(row,x<OPEN/2?OPEN:0);else if(base)place(row,0);
    skipClick=moved||base!==0;row=null;
  };
  document.addEventListener("pointerup",end);document.addEventListener("pointercancel",end);
  /* the tap that ends a swipe, or closes an open row, must not also open the details */
  document.addEventListener("click",e=>{if(skipClick&&e.target.closest(".lr-f")){e.stopPropagation();e.preventDefault()}skipClick=false},true);
}
