/* A form error: shown in the form, read out, and the field it is about is marked and focused.
   The checks live in the services and throw plain messages, so the field is found from the message. First match wins. */
const ERR_FIELDS=[[/^enter the odometer|^odometer/i,"o"],[/unplug must be/i,"be"],[/^battery size/i,"!e_c"],[/battery %/i,"bs"],[/rate per unit/i,"!e_r"],[/subsidy/i,"s"],[/litres|kWh/i,"l"],
  [/valid price/i,"!rd_pr"],[/plate/i,"!c_p"],[/vehicle name/i,"!c_n"]];
const ERR_FIELDS_SVC=[[/^odometer/i,"!s_o"],[/^service charge/i,"!s_c"],[/^say what/i,"!s_w"],[/next service/i,"!s_k"]];
/* the id of the field a message is about, or "" */
function errField(msg,svc=false){
  const hit=(svc?ERR_FIELDS_SVC:ERR_FIELDS).find(([re])=>re.test(msg));
  return !hit?"":hit[1][0]==="!"?hit[1].slice(1):"f_"+hit[1];
}
/* product rows of the service form: "Product 2: enter its name", "Engine oil: enter the price" */
function errProduct(root,msg){
  const rows=[...root.querySelectorAll(".si-r")],n=/^Product (\d+): enter its name/.exec(msg);
  if(n)return rows[n[1]-1]?.querySelector(".si-n");
  const m=/^(.*): (quantity|enter the price|replace-every)/.exec(msg);if(!m)return null;
  const row=rows.find(r=>svcKey(r.querySelector(".si-n").value)===svcKey(m[1]));
  return row?.querySelector({quantity:".si-q","enter the price":".si-p","replace-every":".si-ek"}[m[2]]);
}
function showErr(root,msg,svc=false){
  root.querySelector("#ferr").textContent=msg;
  let id=errField(msg,svc);
  if(id==="f_l"&&+root.querySelector("#f_l").value>0)id="f_p";      /* "litres and price": the one that is wrong */
  const f=svc&&errProduct(root,msg)||(id&&root.querySelector("#"+id));
  if(f){f.setAttribute("aria-invalid","true");f.focus()}
}
document.addEventListener("input",e=>e.target.removeAttribute("aria-invalid"));
