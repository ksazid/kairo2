"use client";
import { useState } from "react";
import { STYLE_PRESETS, TEMPLATES, bestTimes, doDont, freePosts, steerVariant, yesRightSteps, type Steering, type StylePresetId } from "../lib/value-first";

export function ValueFirstPanel({brandName,fields,onConfirmAll,cleanCount}:{brandName?:string;fields:Array<{fieldKey:string;value:string;state:string}>;onConfirmAll:()=>void;cleanCount:number}){
 const steps=yesRightSteps(fields); const posts=freePosts(brandName??"Your brand",fields); const dd=doDont(fields);
 const [done,setDone]=useState(0);
 return <section className="value-first" aria-label="Value first onboarding">
  <header><strong>Get 3 free posts</strong><small>No card. No connect yet. Confirm what we found, see posts, then connect.</small></header>
  {steps.map((s,i)=><div key={s.label} className="value-first-step"><span><strong>{s.label}</strong><small>{s.value}</small></span>
   {s.confirmed||done>i?<b>Yes, that’s right ✓</b>:<button type="button" onClick={()=>{setDone(i+1);if(i===steps.length-1&&cleanCount)onConfirmAll();}}>Yes, that’s right</button>}</div>)}
  {posts.length?<div className="value-first-posts">{posts.map(p=><article key={p.template}><small>{p.template}</small><strong>{p.headline}</strong><p>{p.caption}</p></article>)}</div>
   :<p>Confirm a product/offer above and your 3 free post previews appear here — nothing invented.</p>}
  <div className="value-first-dodont"><div><strong>Do</strong>{dd.do.length?dd.do.map(v=><p key={v}>{v}</p>):<p>Add voice tone / signature phrases.</p>}</div>
   <div><strong>Don’t</strong>{dd.dont.length?dd.dont.map(v=><p key={v}>{v}</p>):<p>Add never-say words / excluded topics.</p>}</div>
   <div><strong>Claims to avoid</strong><p>{dd.claims||"Verify superlatives, prices and awards before repeating."}</p></div></div>
 </section>;
}

export function TemplatePicker({brandName}:{brandName?:string}){
 const [style,setStyle]=useState<StylePresetId>("clean");
 const [template,setTemplate]=useState<string>(TEMPLATES[0][0]);
 const [variant,setVariant]=useState(`Hero dish at ${brandName??"your brand"}`);
 const [history,setHistory]=useState<string[]>([]);
 const preset=STYLE_PRESETS.find(s=>s.id===style)!;
 function steer(s:Steering){setHistory(h=>[...h,variant]);setVariant(steerVariant(variant,s,brandName??"your brand"));}
 return <section className="value-first" aria-label="Template picker">
  <header><strong>Create from template</strong><small>Style preset, template, variant steering. Approval stays approve-each by default.</small></header>
  <div className="value-first-chips" role="group" aria-label="Style presets">{STYLE_PRESETS.map(s=><button key={s.id} type="button" aria-pressed={style===s.id} onClick={()=>setStyle(s.id)}>{s.label}</button>)}</div>
  <div className="value-first-chips" role="group" aria-label="Templates">{TEMPLATES.map(([id,label,format])=><button key={id} type="button" aria-pressed={template===id} onClick={()=>{setTemplate(id);setHistory(h=>[...h,variant]);setVariant(`${label} at ${brandName??"your brand"}`);}}>{label} · {format}</button>)}</div>
  <article className="value-first-preview" style={{background:preset.palette.bg,color:preset.palette.fg,borderColor:preset.palette.accent}}><small>{template} · {preset.label}</small><strong>{variant}</strong><p>Add your dish photo</p></article>
  <div className="value-first-chips">
   <button type="button" onClick={()=>steer("more")}>More like this</button>
   <button type="button" onClick={()=>steer("different")}>Something different</button>
   <button type="button" onClick={()=>steer("calmer")}>Calmer</button>
   <button type="button" disabled={!history.length} onClick={()=>{setVariant(history[history.length-1]!);setHistory(h=>h.slice(0,-1));}}>Undo</button>
   <button type="button">Use this version</button>
  </div>
 </section>;
}

export function BestTimeChips({onPick}:{onPick:(time:string)=>void}){
 return <div className="value-first" aria-label="Best times"><header><strong>Best times</strong><small>Approve each post by default — nothing publishes without you.</small></header>
 <div className="value-first-chips">{bestTimes().filter(t=>!t.past).map(t=><button key={t.label} type="button" onClick={()=>onPick(t.time)}>{t.label}</button>)}</div></div>;
}
