"use client";
import { useEffect, useRef, useState } from "react";
import { bestTimes, doDont, freePosts, manualDraftFormat, stableRequestId, yesRightSteps } from "../lib/value-first";
import { TemplateStudio, type StudioPhoto, type StudioSavePayload } from "./template-studio";
import { WhatsAppIntake } from "./whatsapp-intake";

async function saveManualDraft(input:{brandId:string;title:string;caption:string;format:string;intent?:string;template?:{id:string;brandName:string;headline:string;body?:string;cta?:string;price?:string;imageSource?:string;photoMediaId?:string;palette?:{bg:string;fg:string;accent:string}}}){
 const format=manualDraftFormat(input.format);
 const signature=JSON.stringify([input.brandId,input.title,input.caption,format,input.intent??"",input.template??null]);
 const response=await fetch("/api/content/manual-draft",{method:"POST",headers:{"content-type":"application/json"},
  body:JSON.stringify({brandId:input.brandId,title:input.title.slice(0,240),caption:input.caption,intent:input.intent??"",audience:"",cta:"",format,mediaAssetIds:[],...(input.template?{template:input.template}:{}),requestId:stableRequestId(signature)})});
 const body=await response.json().catch(()=>null) as {destination?:string;error?:string;templateMedia?:{engine?:string;fallbackReason?:string}}|null;
 if(!response.ok||!body?.destination?.startsWith("/content/"))throw new Error(body?.error||"The save could not be confirmed. Retry to check the same draft.");
 return {destination:body.destination,engine:body.templateMedia?.engine,fallbackReason:body.templateMedia?.fallbackReason};
}

export function ValueFirstPanel({brandId,brandName,fields,onConfirmAll,cleanCount}:{brandId?:string;brandName?:string;fields:Array<{fieldKey:string;value:string;state:string}>;onConfirmAll:()=>void;cleanCount:number}){
 const steps=yesRightSteps(fields); const posts=freePosts(brandName??"Your brand",fields); const dd=doDont(fields);
 const [done,setDone]=useState(0);
 const [saving,setSaving]=useState<string|null>(null);
 const [saved,setSaved]=useState<Record<string,string>>({});
 const [error,setError]=useState("");
 const pending=useRef(false);
 async function savePost(p:typeof posts[number]){
  if(!brandId||pending.current||saved[p.template])return;
  pending.current=true;setSaving(p.template);setError("");
  try{const {destination,engine}=await saveManualDraft({brandId,title:p.headline,caption:p.caption,format:p.format,intent:`Free post preview · ${p.template}`,template:{id:p.template,brandName:brandName??"Your brand",headline:p.headline,body:p.caption}});
   setSaved(s=>({...s,[p.template]:engine?`${destination}&engine=${engine}`:destination}));}
  catch(failure){setError(failure instanceof Error?failure.message:"The draft could not be saved.");}
  finally{pending.current=false;setSaving(null);}
 }
 async function saveAll(){for(const p of posts)await savePost(p);}
 return <section className="value-first" aria-label="Value first onboarding">
  <header><strong>Get 3 free posts</strong><small>No card. No connect yet. Confirm what we found, see posts, then connect.</small></header>
  {steps.map((s,i)=><div key={s.label} className="value-first-step"><span><strong>{s.label}</strong><small>{s.value}</small></span>
   {s.confirmed||done>i?<b>Yes, that’s right ✓</b>:<button type="button" onClick={()=>{setDone(i+1);if(i===steps.length-1&&cleanCount)onConfirmAll();}}>Yes, that’s right</button>}</div>)}
  {posts.length?<>
   <div className="value-first-posts">{posts.map(p=><article key={p.template}><small>{p.template}</small><strong>{p.headline}</strong><p>{p.caption}</p>
    {brandId?<a href={`/content?brand=${encodeURIComponent(brandId)}`}>Change design</a>:null}
    {saved[p.template]?<a href={saved[p.template]}>Saved ✓ Open draft</a>
     :<button type="button" disabled={!brandId||saving!==null} aria-busy={saving===p.template} onClick={()=>savePost(p)}>{saving===p.template?"Saving…":"Save as draft"}</button>}
   </article>)}</div>
   <div className="value-first-chips"><button type="button" disabled={!brandId||saving!==null||posts.every(p=>saved[p.template])} aria-busy={saving!==null} onClick={saveAll}>{saving!==null?"Saving…":"Save all 3 as drafts"}</button>
   {!brandId?<small>Choose a Brand first to save drafts.</small>:null}</div>
   {error?<p role="alert">{error}</p>:null}
  </>
   :<p>Confirm a product/offer above and your 3 free post previews appear here — nothing invented.</p>}
  <div className="value-first-dodont"><div><strong>Do</strong>{dd.do.length?dd.do.map(v=><p key={v}>{v}</p>):<p>Add voice tone / signature phrases.</p>}</div>
   <div><strong>Don’t</strong>{dd.dont.length?dd.dont.map(v=><p key={v}>{v}</p>):<p>Add never-say words / excluded topics.</p>}</div>
   <div><strong>Claims to avoid</strong><p>{dd.claims||"Verify superlatives, prices and awards before repeating."}</p></div></div>
 </section>;
}

export function TemplatePicker({brandId,brandName}:{brandId?:string;brandName?:string}){
 const brand=brandName?.trim()||"your brand";
 const [photos,setPhotos]=useState<StudioPhoto[]>([]);
 useEffect(()=>{ if(!brandId)return; let live=true;
  fetch(`/api/content/media?brandId=${encodeURIComponent(brandId)}`).then(r=>r.ok?r.json():null)
   .then(d=>{ if(live&&d?.assets) setPhotos(d.assets.filter((a:any)=>a.privateMedia&&a.kind==="image"&&!String(a.id).startsWith("template-")).slice(0,6)); }).catch(()=>{});
  return ()=>{live=false}; },[brandId]);
 async function saveStudio(payload:StudioSavePayload){
  if(!brandId)throw new Error("Choose a brand first to save drafts.");
  const {destination,engine}=await saveManualDraft({brandId,title:payload.title,caption:payload.caption,format:payload.format,intent:payload.intent,template:payload.template});
  window.location.assign(engine?`${destination}&engine=${engine}`:destination);
 }
 async function saveBrief(input:{title:string;caption:string;intent:string}){
  if(!brandId)throw new Error("Choose a brand first to save drafts.");
  await saveManualDraft({brandId,title:input.title,caption:input.caption,format:"post",intent:input.intent});
 }
 return <>
  <section className="value-first" aria-label="Template studio">
   <header><strong>Template Studio</strong><small>Search templates, edit layers, preview, then save as a draft. Approval stays approve-each by default.</small></header>
   <TemplateStudio brandId={brandId} brand={brand} photos={photos} onSave={saveStudio}/>
  </section>
  <WhatsAppIntake brandId={brandId} brand={brand} onSaveBrief={saveBrief}/>
 </>;
}

export function BestTimeChips({onPick}:{onPick:(time:string)=>void}){
 return <div className="value-first" aria-label="Best times"><header><strong>Best times</strong><small>Approve each post by default — nothing publishes without you.</small></header>
 <div className="value-first-chips">{bestTimes().filter(t=>!t.past).map(t=><button key={t.label} type="button" onClick={()=>onPick(t.time)}>{t.label}</button>)}</div></div>;
}
