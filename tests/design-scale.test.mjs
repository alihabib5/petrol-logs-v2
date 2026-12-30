/* Guards the design scale: 4 text sizes, 8px spacing (4px as the half step), and readable text on glass over the ambient light. */
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync,readdirSync} from "node:fs";

const read=f=>readFileSync(new URL("../"+f,import.meta.url),"utf8").replace(/\/\*[\s\S]*?\*\//g,"");
const list=(d,x)=>readdirSync(new URL("../"+d,import.meta.url)).filter(f=>f.endsWith(x)).map(f=>d+"/"+f);
const css=list("css",".css"),pages=["index.html","app.html","privacy.html","terms.html","changelog.html"],js=[...list("js/ui",".js"),...list("js/ui/views",".js")];
const scale=read("css/scale.css");
/* every "prop:value" in the stylesheets, the pages' <style> blocks and style="" attributes */
const styles=[...css.map(f=>[f,read(f)]),...pages.map(f=>[f,[...read(f).matchAll(/<style>([\s\S]*?)<\/style>/g)].map(m=>m[1]).join("\n")]),
  ...[...pages,...js].map(f=>[f,[...read(f).matchAll(/style="([^"]*)"/g)].map(m=>"x{"+m[1]+"}").join("\n")])];
const decls=styles.flatMap(([file,text])=>[...text.matchAll(/([^{}]*)\{([^{}]*)\}/g)].flatMap(m=>m[2].split(/;(?![^(]*\))/).filter(d=>d.includes(":")).map(d=>({file,sel:m[1].trim(),prop:d.slice(0,d.indexOf(":")).trim(),val:d.slice(d.indexOf(":")+1).trim()}))));

test("there are exactly four text sizes",()=>{
  assert.deepEqual([...scale.matchAll(/--text-[a-z]+/g)].map(m=>m[0]),["--text-display","--text-title","--text-body","--text-caption"]);
});
test("no text size is written outside the four tokens",()=>{
  const svg=/\.ch-t|\.g-t/;                                         /* text drawn inside the chart and gauge is in the drawing's own units */
  const bad=decls.filter(d=>d.prop==="font-size"||d.prop==="font").filter(d=>d.val!=="inherit")
    .filter(d=>svg.test(d.sel)?!/var\(--text-caption\)/.test(d.val):!(d.prop==="font"?/ ?var\(--text-[a-z]+\)\/|^var\(--text-/.test(d.val):/^var\(--text-(display|title|body|caption)\)$/.test(d.val)));
  assert.deepEqual(bad.map(d=>`${d.file} ${d.sel} ${d.prop}:${d.val}`),[]);
});
test("spacing and sizes sit on the 8px grid, with 4px as the half step",()=>{
  const props=/^(margin|padding|gap|row-gap|column-gap|top|right|bottom|left|inset|width|height|min-width|min-height|max-width|max-height|flex-basis|grid-template-columns)(-|$)/;
  const ok=n=>[0,1,4].includes(Math.abs(n))||n%8===0;               /* 1px: hairlines and borders that overlap */
  const bad=decls.filter(d=>props.test(d.prop)).filter(d=>[...d.val.matchAll(/-?[\d.]+(?=px)/g)].some(m=>!ok(+m[0])));
  assert.deepEqual(bad.map(d=>`${d.file} ${d.sel} ${d.prop}:${d.val}`),[]);
});

/* Contrast on the real mix: page colour, then the ambient lights that can meet, at full strength (1 and 3 sit in opposite corners), then the glass (or the darkest and lightest things that can scroll under it) */
const tokens=read("css/tokens.css"),blocks={light:/:root\{([\s\S]*?)\}/.exec(tokens)[1],dark:/:root\[data-theme="dark"\]\{([\s\S]*?)\}/.exec(tokens)[1]};
const val=(mode,name)=>{const m=new RegExp("--"+name+":([^;]+)").exec(blocks[mode])||new RegExp("--"+name+":([^;]+)").exec(blocks.light);return m[1].trim()};
const rgba=s=>{if(s[0]==="#"){const h=s.length===4?[...s.slice(1)].map(c=>c+c).join(""):s.slice(1);return[0,2,4].map(i=>parseInt(h.slice(i,i+2),16)).concat(1)}return s.match(/[\d.]+/g).map(Number)};
const over=(top,under)=>[0,1,2].map(i=>top[i]*top[3]+under[i]*(1-top[3])).concat(1);
const lum=c=>c.slice(0,3).map(v=>v/255).map(v=>v<=.03928?v/12.92:((v+.055)/1.055)**2.4).reduce((a,v,i)=>a+v*[.2126,.7152,.0722][i],0);
const ratio=(a,b)=>{const[x,y]=[lum(a),lum(b)].sort((p,q)=>q-p);return(x+.05)/(y+.05)};
for(const mode of ["light","dark"])test(`text on glass is readable in ${mode} mode`,()=>{
  const c=n=>rgba(val(mode,n)),pair=a=>["amb-2",a].reduce((u,n)=>over(c(n),u),c("bg")),lits=[pair("amb-1"),pair("amb-3")];
  const grounds={page:[c("bg"),...lits],card:[c("bg"),...lits].map(u=>over(c("g2-bg"),u)),
    header:[[12,42,31,1],[255,255,255,1],...lits].map(u=>over(c("g1-bg"),u)),overlay:[[12,42,31,1],[255,255,255,1],...lits].map(u=>over(c("g3-bg"),u))};
  const need={page:["ink","mute","acc-fg","err"],card:["ink","mute","acc-fg","err","ok","warn"],header:["ink","acc-fg"],overlay:["ink","mute-3","acc-fg","err"]},low=[];
  for(const[g,list]of Object.entries(grounds))for(const u of list)for(const t of need[g]){const r=ratio(c(t),u);if(r<4.5)low.push(`${t} on ${g}: ${r.toFixed(2)}`)}
  assert.deepEqual(low,[]);
});
