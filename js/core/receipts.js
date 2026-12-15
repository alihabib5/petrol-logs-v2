/* Receipt photos: shrunk on the phone, then saved in a "Safri receipts" folder in the customer's own Drive (next to the Safri sheet).
   The sheet row keeps only a link (column L on a vehicle tab, column M on the Service log tab). Needs Google sign-in and a connection. */
const RC_FOLDER="Safri receipts",RC_KEY=()=>"petrol-rfolder:"+Auth.id;
const CLIP='<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M20 12l-7.5 7.5a5 5 0 01-7-7L13 5a3.3 3.3 0 014.7 4.7L10 17.4a1.7 1.7 0 01-2.4-2.4L14.5 8" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>';
const Receipt={
  ok:()=>Auth.mode==="google",
  link:rcUrl,
  name:(plate,date,kind)=>(plate+" "+date+" "+(kind||"fuel")+" receipt").replace(/[\\\/:*?"<>|]/g,"-")+".jpg",
  /* longest side 1600 px, JPEG: a phone photo of a few MB becomes about 200 KB */
  async shrink(file,max=1600,q=.8){
    if(!/^image\//.test(file.type))throw new Error("Choose a photo (an image file)");
    let bmp;try{bmp=await createImageBitmap(file)}catch(e){throw new Error("This photo could not be read. Try another one")}
    const k=Math.min(1,max/Math.max(bmp.width,bmp.height)),c=document.createElement("canvas");
    c.width=Math.max(1,Math.round(bmp.width*k));c.height=Math.max(1,Math.round(bmp.height*k));
    c.getContext("2d").drawImage(bmp,0,0,c.width,c.height);
    return new Promise((res,rej)=>c.toBlob(b=>b?res(b):rej(new Error("This photo could not be read. Try another one")),"image/jpeg",q));
  },
  async folder(){
    let id=localStorage.getItem(RC_KEY());if(id)return id;
    const q="name='"+RC_FOLDER+"' and mimeType='application/vnd.google-apps.folder' and trashed=false";
    const f=await Gs.call(`${DRIVE}?q=${enc(q)}&fields=files(id)&pageSize=1`);
    id=f.files&&f.files[0]?f.files[0].id:(await Gs.call(DRIVE,{name:RC_FOLDER,mimeType:"application/vnd.google-apps.folder"})).id;
    localStorage.setItem(RC_KEY(),id);return id;
  },
  /* Returns the Drive file id. If the folder was deleted from Drive, the cached id is dropped and the folder made again once. */
  async upload(file,name){
    const blob=await this.shrink(file);
    for(let i=0;i<2;i++){
      const parent=await this.folder(),b="safri"+Math.random().toString(36).slice(2);
      const body=new Blob([`--${b}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n`,JSON.stringify({name,parents:[parent]}),`\r\n--${b}\r\nContent-Type: image/jpeg\r\n\r\n`,blob,`\r\n--${b}--`]);
      const t=await Auth.bearer();
      const r=await fetch("https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id",{method:"POST",headers:{Authorization:"Bearer "+t,"Content-Type":"multipart/related; boundary="+b},body});
      if(r.status===401){Auth.expire();throw new Error("Google needs you to reconnect. Tap Reconnect and try again.")}
      const j=await r.json().catch(()=>({}));
      if(r.ok&&j.id)return j.id;
      if(r.status===404&&i===0){localStorage.removeItem(RC_KEY());continue}
      throw new Error((j.error&&j.error.message)||"Google error "+r.status);
    }
  }
};
/* The file picker shown in the fill-up form (id f_rc) and the service form (id s_rc); e = the entry being edited, if any */
function receiptField(e,id){
  if(!Receipt.ok())return"";
  const off=navigator.onLine===false;
  return `<label for="${id}">Receipt photo <span style="font-weight:500">(optional)</span></label>
  ${e&&e.receipt?`<div class="hint"><a href="${Receipt.link(e.receipt)}" target="_blank" rel="noopener">View saved receipt</a>. Choose a new photo to replace it.</div>`:""}
  <input id="${id}" type="file" accept="image/*" ${off?"disabled":""}>
  <div class="hint">${off?"Photos need a connection. Add one later by editing this entry.":"Kept in the “"+RC_FOLDER+"” folder in your own Google Drive."}</div>`;
}
const receiptLink=id=>id?`<a class="ghost rc-link" href="${Receipt.link(id)}" target="_blank" rel="noopener" aria-label="View receipt" title="View receipt">${CLIP}</a>`:"";
