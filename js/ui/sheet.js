/* Sheets: forms and details that float over the page. The page behind is out of reach while one is open, and typed work is never lost to a stray tap. */
let sheetOpener=null,sheetDirty=false;                              /* what had the focus before the sheet opened (it gets it back); whether something was typed */
const sheetOpen=()=>$("#sheet").classList.contains("on");
const SHEET_DROP=110,SHEET_TAP=4;                                   /* px: dragged further than this closes it; less than this was a tap */
const sheetBehind=on=>["#app","#side",".tabs"].forEach(s=>{$(s).inert=on});
function sheet(html){
  settleAsk(false);
  const bg=$("#sheet"),body=$("#sheetBody");
  if(!bg.classList.contains("on"))sheetOpener=document.activeElement;
  body.innerHTML=`<div class="grab" aria-hidden="true"></div>`+html;body.style.transform="";sheetDirty=false;
  bg.setAttribute("aria-label",body.querySelector("h1")?.textContent||"Safri");bg.classList.add("on");sheetBehind(true);body.scrollTop=0;
  setTimeout(()=>(body.querySelector("input:not([type=hidden])")||body.querySelector("button"))?.focus(),50);
}
function closeSheet(){
  const bg=$("#sheet");if(!bg.classList.contains("on"))return;
  settleAsk(false);
  bg.classList.remove("on");sheetBehind(false);sheetDirty=false;$("#sheetBody").style.transform="";
  if(sheetOpener&&sheetOpener.isConnected)sheetOpener.focus({preventScroll:true});sheetOpener=null;
}
/* A question before something that matters. Resolves to true for the yes button; false for every other way out, also when another sheet takes its place */
let answer=null;
function settleAsk(yes){const done=answer;answer=null;if(done)done(yes)}
function ask({title,text,yes,no="Cancel",danger}){
  return new Promise(done=>{
    sheet(`<h1>${esc(title)}</h1>${text?`<p class="hint">${esc(text)}</p>`:""}<div class="two sh-b"><button class="ghost" data-act="close">${esc(no)}</button><button class="${danger?"ghost danger":"pri"}" data-act="answer">${esc(yes)}</button></div>`);
    answer=done});
}
function answerSheet(){const done=answer;answer=null;closeSheet();if(done)done(true)}
/* Every way out of a sheet that is not Save comes through here: with typed work in it, ask first */
function leaveSheet(){
  const body=$("#sheetBody");
  if(!sheetDirty)return closeSheet();
  if(!body.querySelector(".keep"))body.insertAdjacentHTML("beforeend",`<div class="keep" role="alertdialog" aria-label="Discard what you typed?"><span>Discard?</span><button type="button" data-act="keepon">Keep editing</button><button type="button" data-act="discard">Discard</button></div>`);
  body.scrollTop=body.scrollHeight;body.querySelector(".keep button").focus();
}
/* The service form sits in the page, not in a sheet: leaving it with typed work asks the same question. next = what to do when it is fine to go */
let pageNext=null;
function leavePage(next){
  if(!(S.tab==="svc"&&S.svcForm&&S.svcDirty))return next();
  pageNext=next;
  sheet(`<h1>Discard this service?</h1><p class="hint">What you typed has not been saved.</p><div class="two sh-b"><button class="ghost" data-act="close">Keep editing</button><button class="ghost danger" data-act="discardpage">Discard</button></div>`);
}
function discardPage(){const next=pageNext;pageNext=null;S.svcDirty=false;closeSheet();if(next)next()}
{
  const typed=e=>{if(e.target.id==="rd_e")return;                  /* a choice about disconnecting, not typed work */
    if(e.target.closest("#sheetBody"))sheetDirty=true;else if(e.target.closest(".pt-form"))S.svcDirty=true};
  document.addEventListener("input",typed);document.addEventListener("change",typed);
  /* drag the grabber or the title down to close */
  const body=$("#sheetBody");let y0=null,dy=0,grab=false;
  body.addEventListener("pointerdown",e=>{
    const on=e.target.closest(".grab,.sheet>h1,.sh-h h1");if(!on)return;
    y0=e.clientY;dy=0;grab=on.classList.contains("grab");body.classList.remove("back");body.setPointerCapture(e.pointerId);
  });
  body.addEventListener("pointermove",e=>{if(y0===null)return;dy=Math.max(0,e.clientY-y0);body.style.transform=`translateY(${dy}px)`});
  const back=()=>{y0=null;body.classList.add("back");body.style.transform=""};
  body.addEventListener("pointerup",()=>{if(y0===null)return;const out=dy>SHEET_DROP||grab&&dy<SHEET_TAP;back();if(out)leaveSheet()});
  body.addEventListener("pointercancel",()=>{if(y0!==null)back()});
}
