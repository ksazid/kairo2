"use client";
import { useEffect, useRef, useState } from "react";
import {
  bestTimes, changeDesignHref, doDont, freePosts, manualDraftFormat,
  askLaterQuestions, audienceQuestionOptions, branchPickOptions, contactReceiptFromFields, decodePreviewMedia, displayBrandName, offerQuestionOptions, packFromFields, placesAttemptStatus, pricedOfferCompanion, rankMediaUrls, residualQuestions, RESIDUAL_SKIPPED_FIELD, residualSkippedValue, skippedResidualSlots, stampOwnerProvenance, suggestedSectorPack, saveAllSequential, stableRequestId, withConfirmedStepValues, withConfirmedSteps, yesRightSteps,
  type BrainFieldLike, type FreePost, type PlacesBranchFallback, type YesRightStep,
} from "../lib/value-first";
import { cardDisplayText, truncateDisplayText } from "../lib/ai-presentation";
import { saveDraftWithRetry, type DraftSaveRetryInfo } from "../lib/draft-save";
import { monogram } from "../lib/template-studio";
import { TemplateStudio, type StudioInitial, type StudioPhoto, type StudioSavePayload } from "./template-studio";
import { WhatsAppIntake } from "./whatsapp-intake";
import { useStockPhotos, type StockPhoto } from "../lib/stock-photos";

async function saveManualDraft(input:{brandId:string;title:string;caption:string;format:string;intent?:string;template?:{id:string;brandName:string;headline:string;body?:string;cta?:string;price?:string;imageSource?:string;brandPhotoUrl?:string;stockPhotoUrl?:string;stockAttribution?:string;photoMediaId?:string;palette?:{bg:string;fg:string;accent:string}}},onRetry?:(info:DraftSaveRetryInfo)=>void){
 const format=manualDraftFormat(input.format);
 const signature=JSON.stringify([input.brandId,input.title,input.caption,format,input.intent??"",input.template??null]);
 const payload=JSON.stringify({brandId:input.brandId,title:truncateDisplayText(input.title,240),caption:input.caption,intent:input.intent??"",audience:"",cta:"",format,mediaAssetIds:[],...(input.template?{template:input.template}:{}),requestId:stableRequestId(signature)});
 /* Bounded auto-retry with backoff on workspace-unavailable /
    500 / 502 / 503 / 504 / timeout, byte-identical payload so
    the stable requestId keeps the endpoint idempotent (same
    draft, never a duplicate), inside one overall save deadline
    (fresh 9133129 first-save 0/3 on a workspace transient,
    manual retry saved). See lib/draft-save.
    OLD PATH DISABLED 2026-12-20: one immediate retry on
    502/503 only, no backoff, upstream 500 never retried. */
 return saveDraftWithRetry(payload,{onRetry});
}

/** Designed artwork preview for a first-week card: the brand's own name,
 *  monogram, headline and CTA in the post's palette, with an honestly
 *  labelled photo placeholder (never a stock/fake photo). */
function PostArtwork({brandName,post,stock,onImageError}:{brandName:string;post:FreePost;stock?:StockPhoto;onImageError?:(url:string)=>void}){
 return <div className="value-first-artwork" role="img"
   aria-label={`Artwork preview: ${post.headline}${stock?stock.attribution==="Your photo"?" — your photo":` — sample imagery, ${stock.attribution}`:" — photo placeholder, add your photo"}`}
   style={{background:post.palette.bg,color:post.palette.fg,borderColor:post.palette.accent}}>
  <span className="value-first-artwork-brand">
   <i style={{background:post.palette.accent,color:post.palette.bg}}>{monogram(brandName)}</i><span title={brandName}>{cardDisplayText(brandName,60)}</span>
  </span>
  {stock?<span className="value-first-artwork-photo"><img src={stock.url} alt="" onError={()=>onImageError?.(stock.url)} style={{width:"100%",height:"100%",objectFit:"cover",display:"block"}}/><small>{stock.attribution==="Your photo"?"Your photo":`Sample imagery · ${stock.attribution}`}</small></span>:<span className="value-first-artwork-photo">Add your photo</span>}
  <strong title={post.headline}>{cardDisplayText(post.headline,96)}</strong>
  <span className="value-first-artwork-cta" title={post.cta} style={{background:post.palette.fg,color:post.palette.bg}}>{cardDisplayText(post.cta,48)}</span>
 </div>;
}

/** Brand-keyed wrapper (fresh7457r2): confirmedKeys/Values, skips,
 * saved drafts and errors are per-brand state. Remount on brandId
 * change so brand A's confirmed offer can never feed brand B's
 * freePosts via withConfirmedStepValues. Call sites also pass
 * key={brandId}. OLD PATH DISABLED: unkeyed panel reused state. */
export function ValueFirstPanel(props:Parameters<typeof ValueFirstPanelInner>[0]){
 return <ValueFirstPanelInner key={props.brandId??"no-brand"} {...props}/>;
}
function ValueFirstPanelInner({brandId,brandName,websiteUrl,fields,placesFallback,onConfirmAll,onConfirmStep,onResidualSkip,cleanCount}:{
 brandId?:string;brandName?:string;websiteUrl?:string;fields:Array<BrainFieldLike>;
 /** Places mock/live branch options (Suggested, owner pick only). */
 placesFallback?:PlacesBranchFallback;
 onConfirmAll:()=>void;
 /** Confirm exactly the field the owner just said Yes to. Resolves true
  *  only when the save landed, so the tick/gate never go stale. */
 onConfirmStep?:(step:YesRightStep)=>Promise<boolean>;
 onResidualSkip?:(slot:string)=>void;
 cleanCount:number;
}){
 const brand=displayBrandName(brandName??"Your brand");
 const [confirmedKeys,setConfirmedKeys]=useState<ReadonlySet<string>>(new Set());
 // Refetch stock after each confirm tap: sector is usually confirmed
 // after mount, and the first fetch (sector unconfirmed) returns [].
 const stock=useStockPhotos(brandId,confirmedKeys.size);
 const [confirmedValues,setConfirmedValues]=useState<ReadonlyMap<string,string>>(new Map());
 const [audienceSkipped,setAudienceSkipped]=useState(false);
 // Residual/ask skips persist server-side (content.residual-skipped)
 // so reload never re-asks (fresh f069237). OLD PATH DISABLED
 // 2026-12-22: component-local Set only, lost on remount.
 const persistedSkips=skippedResidualSlots(fields);
 const [localSkippedAsk,setSkippedAsk]=useState<ReadonlySet<string>>(new Set());
 const [confirming,setConfirming]=useState<string|null>(null);
 const [confirmError,setConfirmError]=useState("");const [manualOffer,setManualOffer]=useState("");
 const [residualDrafts,setResidualDrafts]=useState<Record<string,string>>({});
 const [localSkippedResidual,setSkippedResidual]=useState<ReadonlySet<string>>(new Set());
 const skipQueue=useRef<Promise<void>>(Promise.resolve());
 const [brokenMedia,setBrokenMedia]=useState<ReadonlySet<string>>(new Set());
 // Derived union, not mount-time initializer: fields can arrive
 // after first render, and a useState snapshot of persisted skips
 // then never sees them — skipped residuals returned after
 // reload. OLD PATH DISABLED: initializer-only persisted skips.
 const skippedAsk=new Set([...[...persistedSkips].filter(x=>x.startsWith("ask:")).map(x=>x.slice(4)),...localSkippedAsk]);
 const skippedResidual=new Set([...[...persistedSkips].filter(x=>!x.startsWith("ask:")),...localSkippedResidual]);
 async function persistSkip(slot:string){
  if(!brandId)return;
  // Merge every skip known this session: fields prop does not
  // refresh after a skip write, so snapshot+slot overwrote the
  // previous skip. Response is checked; failure is surfaced,
  // never silently local-only. OLD PATH DISABLED: unchecked
  // fetch, snapshot value, swallowed catch.
  const extra=[...skippedResidual,...[...skippedAsk].map(x=>`ask:${x}`)];
  // Serialized: rapid skip taps must not race stale snapshots
  // (server also union-merges). OLD PATH DISABLED: parallel fetches.
  const run=async()=>{
   try{
    const wanted=residualSkippedValue(effectiveFields,slot,extra);
    // keepalive: reload/navigation must not abort the skip write
    // (fresh 5d3e78 contact skip reappeared after reload).
    const res=await fetch("/api/brain",{method:"POST",keepalive:true,headers:{"content-type":"application/json"},
     body:JSON.stringify({action:"edit-field",brandId,fieldKey:RESIDUAL_SKIPPED_FIELD,section:"content-strategy",value:wanted})});
    if(!res.ok)throw new Error("skip not saved");
    const ack=await res.json().catch(()=>null) as {value?:string}|null;
    if(ack?.value!==undefined&&!ack.value.split(/[\s,]+/).includes(slot))throw new Error("skip not stored");
   }catch{setConfirmError("Skip could not be saved — it may reappear after reload. Try again.");}
  };
  skipQueue.current=skipQueue.current.then(run,run);
  await skipQueue.current;
 }
 // Apply locally-confirmed Yes steps on top of the parent snapshot so the
 // cards and gate reflect the Yes immediately, not after a refetch.
 const effectiveFields=withConfirmedStepValues(withConfirmedSteps(fields,confirmedKeys),confirmedValues);
 const steps=yesRightSteps(effectiveFields,{brandName:brand,websiteUrl});
 const posts=freePosts(brand,effectiveFields,brandId);
 // Real brand images extracted from the brand site beat labelled
 // sample stock; stock remains fallback only.
 const brandPhotoUrls=(effectiveFields.find(f=>f.fieldKey==="content.brand-photos"&&f.state!=="stale")?.value??"")
  .split(/\s+/).filter(u=>/^https?:\/\//.test(u)&&!/logo|icon|sprite|pixel|favicon/i.test(u));
 // Media binds to sector+post item: irrelevant brand photos (clinic
 // pool/person) are excluded per post, labelled sample fills instead.
 // OLD PATH DISABLED: index cycling through every brand photo.
 // decode salvages legacy slice-truncated rows (fresh 35013b5).
 // OLD PATH DISABLED 2026-12-22: raw JSON.parse in try/catch,
 // truncated selection silently became placeholder initials.
 const persistedPreview=decodePreviewMedia(effectiveFields.find(f=>f.fieldKey==="content.preview-media"&&f.state!=="stale")?.value);
 const previewPhoto=(index:number):StockPhoto|undefined=>{
  const post=posts[index];
  // Server-validated selection first (live placeholder/broken
  // after reload): persisted preview-media and the stock route
  // both reachability-check brand photos; raw content.brand-photos
  // URLs are unchecked and a dead one rendered broken as "Your
  // photo" on every reload (broken set resets). Raw brand photos
  // are interim only, before any validated selection exists, and
  // onError still excludes them. OLD PATH DISABLED: raw brand
  // photo first, persisted/stock only when none relevant.
  const savedPool=persistedPreview.filter(asset=>!brokenMedia.has(asset.url));
  const saved=savedPool.length?savedPool[index%savedPool.length]:undefined;
  if(saved)return{id:String(saved.id??`preview-${index}`),url:saved.url,attribution:String(saved.attribution??"Licensed stock")};
  const stockPool=stock.assets.filter(asset=>!brokenMedia.has(asset.url));
  if(stockPool.length)return stockPool[index%stockPool.length];
  const relevant=rankMediaUrls(brandPhotoUrls,{pack:packFromFields(effectiveFields,brand),headline:post?.headline,item:post?.headline})
   .filter(url=>!brokenMedia.has(url));
  if(relevant.length)return{id:`brand-photo-${index}`,url:relevant[index%relevant.length]!,attribution:"Your photo"};
  // Blank media falls back to a labelled sector sample, never an
  // empty "Add your photo" box (fresh 1df7f11): stock search may
  // still be loading/empty, but the card always shows labelled
  // sample imagery and the save re-searches sector stock server-side.
  // OLD PATH DISABLED: undefined -> blank placeholder box.
  return{id:"sector-sample-placeholder",url:"/kairo-media-placeholder.svg",
   attribution:"Sector sample — add your photo"};
 };
 const dd=doDont(effectiveFields,brand);
 const [saving,setSaving]=useState<ReadonlySet<string>>(new Set());
 const [saved,setSaved]=useState<Record<string,string>>({});
 const [errors,setErrors]=useState<Record<string,string>>({});
 // Honest save status while auto-retry rides out a transient:
 // never a silent spinner, never a false "saved".
 const [retryStatus,setRetryStatus]=useState<Record<string,string>>({});
 const [saveAllState,setSaveAllState]=useState<"idle"|"saving"|"done">("idle");
 const [saveAllMs,setSaveAllMs]=useState<number|null>(null);
 const inFlight=useRef<Set<string>>(new Set());

 async function confirmStep(rawStep:YesRightStep,opts?:{skipPricedCompanion?:boolean}){
  // Owner answer = price provenance (channel+date) for draft writer.
  const stamped=rawStep.fieldKey==="identity.offers"
   ?{...rawStep,value:stampOwnerProvenance(rawStep.value,new Date().toISOString().slice(0,10))}:rawStep;
  const prior=effectiveFields.find(f=>f.fieldKey===stamped.fieldKey&&f.state==="confirmed"&&f.value.trim());
  const step=prior&&stamped.fieldKey!=="identity.geography"&&!prior.value.toLowerCase().includes(stamped.value.toLowerCase())
   ?{...stamped,value:`${prior.value.trim()}, ${stamped.value}`}:stamped;
  // OLD PATH DISABLED 2026-12-21: residual answer replaced Offer header.
  // Typed residual answers also carry the field version (gaps2):
  // OLD PATH DISABLED 2026-12-21: typed Confirm omitted q.version.
  if(step.confirmed||confirming)return;
  setConfirming(step.fieldKey);setConfirmError("");
  try{
   const ok=onConfirmStep?await onConfirmStep(step):true;
   if(!ok)throw new Error("Could not confirm. Try again.");
   const next=new Set(confirmedKeys);next.add(step.fieldKey);
   const values=new Map(confirmedValues).set(step.fieldKey,step.value);
   /* Offer tap also confirms the priced Suggested offer (same tap,
      no extra question) so price reaches the drafts in 3 taps.
      OLD PATH DISABLED: products-services only. */
   const companion=!opts?.skipPricedCompanion
    &&["identity.products-services","offerings.products","identity.offerings"].includes(step.fieldKey)
    ?pricedOfferCompanion(effectiveFields,{brandName:brand,websiteUrl}):undefined;
   if(companion){
    const companionOk=onConfirmStep?await onConfirmStep(companion):true;
    if(companionOk){next.add(companion.fieldKey);values.set(companion.fieldKey,companion.value);}
   }
   setConfirmedKeys(next);setConfirmedValues(values);
   // Legacy bulk path only when no per-step handler is wired.
   if(!onConfirmStep&&cleanCount)onConfirmAll();
  }catch(failure){
   setConfirmError(failure instanceof Error?failure.message:"Could not confirm. Try again.");
  }finally{setConfirming(null);}
 }

 async function savePost(p:FreePost):Promise<void>{
  if(!brandId||inFlight.current.has(p.template)||saved[p.template])return;
  inFlight.current.add(p.template);
  setSaving(s=>new Set(s).add(p.template));
  setErrors(e=>{const next={...e};delete next[p.template];return next;});
  try{
   const previewStock=previewPhoto(posts.indexOf(p));
   /* Saved draft = preview (permanent regression): brand photo URL
      and confirmed price ride the save payload; stock only when the
      preview itself is sample stock. OLD PATH DISABLED: hardcoded
      imageSource:"stock", no price — preview brand photo/price lost. */
   const brandPhotoUrl=previewStock?.attribution==="Your photo"?previewStock.url:undefined;
   const priceMatch=p.caption.match(/(?:EUR|€|GBP|£|USD|\$)\s?[\d,]+(?:\.\d{2})?/)?.[0];
   const {destination,engine}=await saveManualDraft({brandId,title:p.headline,
    caption:previewStock&&previewStock.attribution!=="Your photo"&&!p.caption.includes(previewStock.attribution)?`${p.caption}\n\nSample imagery · ${previewStock.attribution}`:p.caption,
    format:p.format,
    intent:`Free post preview · ${p.template} · Why: ${p.why}`,
    template:{id:p.template,brandName:brand,headline:p.headline,body:p.caption,cta:p.cta,palette:p.palette,
     ...(priceMatch?{price:priceMatch}:{}),
     ...(brandPhotoUrl?{imageSource:"owner",brandPhotoUrl}
       :previewStock&&previewStock.id!=="sector-sample-placeholder"
         ?{imageSource:"stock",stockPhotoUrl:previewStock.url,stockAttribution:previewStock.attribution}
       // Labelled sample placeholder: server searches sector stock
       // at save; never claim stock with no photo (fresh 1df7f11).
       // OLD PATH DISABLED: imageSource:"stock" with no URL.
       :{imageSource:"placeholder"})}},
    info=>setRetryStatus(s=>({...s,[p.template]:`${info.reason} — retrying the same draft (attempt ${info.attempt+1} of ${info.maxAttempts})…`})));
   setSaved(s=>({...s,[p.template]:engine?`${destination}&engine=${engine}`:destination}));
  }catch(failure){
   setErrors(e=>({...e,[p.template]:failure instanceof Error?failure.message:"The draft could not be saved."}));
   throw failure;
  }finally{
   inFlight.current.delete(p.template);
   setRetryStatus(s=>{const next={...s};delete next[p.template];return next;});
   setSaving(s=>{const next=new Set(s);next.delete(p.template);return next;});
  }
 }

 async function saveAll(){
  const todo=posts.filter(p=>!saved[p.template]);
  if(!brandId||!todo.length||saveAllState==="saving")return;
  setSaveAllState("saving");setSaveAllMs(null);
  const started=performance.now();
  // Sequential (fresh 632279a): parallel renders contended on the
  // free API instance and all timed out unconfirmed 0/3.
  await saveAllSequential(todo,savePost);
  setSaveAllMs(Math.round(performance.now()-started));
  setSaveAllState("done");
 }

 const allSaved=posts.length>0&&posts.every(p=>saved[p.template]);
 return <section className="value-first" aria-label="Value first onboarding">
  <header><strong>Get 3 free posts</strong><small>No card. No connect yet. Confirm what we found, see posts, then connect.</small></header>
  {(()=>{const places=placesAttemptStatus(effectiveFields,placesFallback);return places?<div className="value-first-audience-question">
   <strong>Places checked</strong>
   <small>{places.label} {brandId?<a href={`/brand?brand=${encodeURIComponent(brandId)}&section=sources&setup=created-needs-enrichment`}>Retry reading</a>:null}</small>
  </div>:null;})()}
  {(()=>{const branch=branchPickOptions(effectiveFields,placesFallback);return branch.options.length?<div className="value-first-audience-question">
   <strong>Which branch should posts promote?</strong>
   <small>Suggested branches{branch.attribution?` — ${branch.attribution}`:" — owner must confirm before use."} Tap your branch only if it is right; nothing counts as fact until you tap.</small>
   <div className="value-first-chips">
    {branch.options.map(option=><button key={option} type="button" disabled={confirming!==null} title={option}
      onClick={()=>void confirmStep({label:"Location",value:option,confirmed:false,fieldKey:"identity.geography",section:"identity"})}>{cardDisplayText(option,240)}</button>)}
   </div>
  </div>:null;})()}
  {askLaterQuestions(effectiveFields,{brandName:brand,websiteUrl}).filter(q=>["identity.sector-pack-id","audience.primary","identity.products-services"].includes(q.fieldKey)&&!(q.fieldKey==="audience.primary"&&steps.some(s=>s.fieldKey==="audience.primary"&&s.value.startsWith("Not known yet")))&&!(q.fieldKey==="identity.products-services"&&!steps.some(s=>s.label==="Offer")&&suggestedSectorPack(effectiveFields,{brandName:brand,websiteUrl})==="generic")&&!skippedAsk.has(q.fieldKey)).map(q=><div key={q.fieldKey} className="value-first-audience-question">
   <strong>{q.question}</strong>
   <small>Kairo’s suggestion is first — tap only if it is right, or pick another. Nothing counts as fact until you tap.</small>
   <div className="value-first-chips">
    {q.options.map(option=><button key={option} type="button" disabled={confirming!==null} title={option}
      onClick={()=>void confirmStep({label:q.label,value:option,confirmed:false,fieldKey:q.fieldKey,section:q.section,...(q.version?{version:q.version}:{})})}>{cardDisplayText(q.optionLabels?.[q.options.indexOf(option)]??option,240)}</button>)}
    {q.fieldKey==="audience.primary"?<button type="button" disabled={confirming!==null} onClick={()=>void confirmStep({label:q.label,value:"Everyone in our community",confirmed:false,fieldKey:q.fieldKey,section:q.section})}>Everyone — general audience</button>:q.fieldKey==="identity.sector-pack-id"?null:<button type="button" disabled={confirming!==null} onClick={()=>{setSkippedAsk(prev=>new Set(prev).add(q.fieldKey));void persistSkip(`ask:${q.fieldKey}`);}}>Skip for now</button>}
   </div>
  </div>)}
  {steps.map(s=><div key={s.fieldKey} className="value-first-step"><span><strong>{s.label}</strong><small title={s.value}>{cardDisplayText(s.value,240)}</small></span>
   {s.value.startsWith("Not known yet")?<b>Missing</b>:s.confirmed?<b>Yes, that’s right ✓</b>
    :<button type="button" disabled={confirming!==null} aria-busy={confirming===s.fieldKey}
      onClick={()=>void confirmStep(s)}>{confirming===s.fieldKey?"Confirming…":"Yes, that’s right"}</button>}</div>)}
  {!steps.some(s=>s.label==="Offer")&&suggestedSectorPack(effectiveFields,{brandName:brand,websiteUrl})==="generic"?<div className="value-first-audience-question">
   <strong>Offer — Unknown</strong>
   <small>No evidenced offer found on your site, so Kairo will not invent one. Type your main offer — confirming it is your owner tap.</small>
   <div className="value-first-chips">
    <input aria-label="Type your main offer" placeholder="Type your main offer" value={manualOffer} onChange={e=>setManualOffer(e.target.value)} style={{minHeight:44,flex:"1 1 220px"}} />
    <button type="button" disabled={confirming!==null||!manualOffer.trim()}
     onClick={()=>void confirmStep({label:"Offer",value:manualOffer.trim(),confirmed:false,fieldKey:"identity.products-services",section:"identity"},{skipPricedCompanion:true})}>Confirm offer</button>
   </div>
  </div>:null}
  {steps.some(s=>s.fieldKey==="audience.primary"&&s.value.startsWith("Not known yet"))&&!audienceSkipped?<div className="value-first-audience-question">
   <strong>Who is this mainly for?</strong>
   <small>Kairo could not find this on your site, so it will not guess. Tap one only if it is right — that confirms it.</small>
   <div className="value-first-chips">
    {audienceQuestionOptions(effectiveFields,{brandName:brand,websiteUrl}).map(option=><button key={option} type="button" disabled={confirming!==null}
      aria-busy={confirming==="audience.primary"}
      title={option}
      onClick={()=>void confirmStep({label:"Audience",value:option,confirmed:false,fieldKey:"audience.primary",section:"audience"})}>{cardDisplayText(option,240)}</button>)}
    <button type="button" disabled={confirming!==null} onClick={()=>void confirmStep({label:"Audience",value:"Everyone in our community",confirmed:false,fieldKey:"audience.primary",section:"audience"})}>Everyone — general audience</button>
   </div>
  </div>:null}
  {/* Specificity wiring: named residual questions (max 3) from sector
      Brand Brain slots. Answering confirms geography/offers/services
      and the drafts below regenerate immediately with the specifics.
      OLD PATH DISABLED 2026-12-21: unnamed residual count only. */}
  {(()=>{const contact=contactReceiptFromFields(effectiveFields);
   /* Contact receipt ALWAYS rendered from persisted fields, every
      brand, every state (confirmed/suggested/skipped/unknown):
      fresh 9133129 proof showed it 0/5 because the old condition
      suppressed it exactly when the contact question was asked
      (the common post-tap state) or contact was confirmed, and
      the question's own small print carried no contact receipt.
      OLD PATH DISABLED: !asked && status!=="confirmed" gate. */
   return <div className="value-first-audience-question"><strong>Contact</strong><small>{skippedResidual.has("ctaContact")&&contact.status!=="confirmed"?"Contact skipped — no contact shown in posts until you add one":contact.receipt}</small></div>;})()}
  {residualQuestions(effectiveFields,{brandName:brand,websiteUrl}).filter(q=>!skippedResidual.has(q.slot)).map(q=><div key={q.slot} className="value-first-audience-question">
   <strong>{q.question}</strong>
   <small title={q.receipt}>{q.slot==="ctaContact"?(q.options.length?"Tap only if it is right — that confirms it and updates your posts.":"Type it, or skip for now — your answer confirms it and updates your posts."):q.receipt?`Found: ${cardDisplayText(q.receipt,180)}. Tap only if it is right — that confirms it and updates your posts.`:"Kairo could not find this on your site, so it will not guess. Your answer confirms it and updates your posts."}</small>
   <div className="value-first-chips">
    {q.options.map(option=><button key={option} type="button" disabled={confirming!==null} title={option}
      onClick={()=>void confirmStep({label:q.label,value:option,confirmed:false,fieldKey:q.fieldKey,section:q.section,...(q.version?{version:q.version}:{})})}>{cardDisplayText(option,240)}</button>)}
    {<>
     <input aria-label={q.question} placeholder={q.fieldKey==="identity.offers"?"e.g. Set menu — EUR 32.00 (owner · 2026-12-21)":q.fieldKey==="identity.geography"?"e.g. Marsaskala, Malta":"Type your answer"}
      value={residualDrafts[q.slot]??""} onChange={e=>setResidualDrafts(d=>({...d,[q.slot]:e.target.value}))} style={{minHeight:44,flex:"1 1 220px"}} />
     <button type="button" disabled={confirming!==null||!(residualDrafts[q.slot]??"").trim()}
      onClick={()=>void confirmStep({label:q.label,value:(residualDrafts[q.slot]??"").trim(),confirmed:false,fieldKey:q.fieldKey,section:q.section,...(q.version?{version:q.version}:{})})}>Confirm</button>
    </>}
    <button type="button" disabled={confirming!==null} onClick={()=>{setSkippedResidual(prev=>new Set(prev).add(q.slot));onResidualSkip?.(q.slot);void persistSkip(q.slot);}}>Skip for now</button>
   </div>
  </div>)}
  {confirmError?<p role="alert">{confirmError}</p>:null}
  {posts.length?<>
   <div className="value-first-posts">{posts.map(p=><article key={p.template} className="value-first-post">
    <PostArtwork brandName={brand} post={p} stock={previewPhoto(posts.indexOf(p))} onImageError={(url)=>setBrokenMedia(prev=>new Set(prev).add(url))} />
    <small>{p.day} · {p.label}</small>
    <strong title={p.headline}>{cardDisplayText(p.headline,96)}</strong>
    <p title={p.caption}>{cardDisplayText(p.caption,240)}</p>
    <p className="value-first-why" title={p.why}><b>Why this post:</b> {cardDisplayText(p.why,240)}</p>
    <p className="value-first-cta-line" title={p.cta}><b>Call to action:</b> {cardDisplayText(p.cta,80)}</p>
    <div className="value-first-post-actions">
     {brandId?<a href={changeDesignHref(brandId,p)}>Change design</a>:null}
     {brandId?<a href={changeDesignHref(brandId,p,{replaceImage:true})}>Replace image</a>:null}
     {saved[p.template]?<a href={saved[p.template]}>Saved ✓ Open draft</a>
      :<button type="button" disabled={!brandId||saving.has(p.template)} aria-busy={saving.has(p.template)}
        onClick={()=>void savePost(p).catch(()=>{})}>{saving.has(p.template)?retryStatus[p.template]?"Retrying…":"Saving…":"Save as draft"}</button>}
    </div>
    {retryStatus[p.template]?<p role="status">{retryStatus[p.template]}</p>:null}
    {errors[p.template]?<p role="alert">{errors[p.template]}</p>:null}
   </article>)}</div>
   <div className="value-first-chips">
    <button type="button" disabled={!brandId||saveAllState==="saving"||allSaved} aria-busy={saveAllState==="saving"}
     onClick={()=>void saveAll()}>
     {saveAllState==="saving"?`Saving ${posts.filter(p=>saved[p.template]).length} of ${posts.length}…`
      :allSaved?"All 3 saved ✓":"Save all 3 as drafts"}</button>
    {saveAllState==="done"&&saveAllMs!==null?<small role="status">
      {allSaved?`Saved all 3 in ${(saveAllMs/1000).toFixed(1)}s.`:`Finished in ${(saveAllMs/1000).toFixed(1)}s — retry any card that failed.`}
    </small>:null}
    {!brandId?<small>Choose a Brand first to save drafts.</small>:null}
   </div>
  </>
   :<p>Confirm a product/offer above and your 3 free post previews appear here — nothing invented.</p>}
  <div className="value-first-dodont"><div><strong>Do</strong>{dd.do.length?dd.do.map(v=><p key={v} title={v}>{cardDisplayText(v,180)}</p>):<p>Add voice tone / signature phrases.</p>}</div>
   <div><strong>Don’t</strong>{dd.dont.length?dd.dont.map(v=><p key={v} title={v}>{cardDisplayText(v,180)}</p>):<p>Add never-say words / excluded topics.</p>}</div>
   <div><strong>Claims to avoid</strong><p title={dd.claims||undefined}>{dd.claims?cardDisplayText(dd.claims,180):"Verify superlatives, prices and awards before repeating."}</p></div></div>
 </section>;
}

export function TemplatePicker({brandId,brandName,initial,dnaFields}:{brandId?:string;brandName?:string;initial?:StudioInitial;dnaFields?:Array<{fieldKey:string;value:string;state:string}>}){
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
  <section className="value-first" aria-label="Template studio" id="template-studio">
   <header><strong>Template Studio</strong><small>Search templates, edit layers, preview, then save as a draft. Approval stays approve-each by default.</small></header>
   <TemplateStudio brandId={brandId} brand={brand} photos={photos} onSave={saveStudio} initial={initial} dnaFields={dnaFields}/>
  </section>
  <WhatsAppIntake brandId={brandId} brand={brand} onSaveBrief={saveBrief}/>
 </>;
}

export function BestTimeChips({onPick}:{onPick:(time:string)=>void}){
 return <div className="value-first" aria-label="Best times"><header><strong>Best times</strong><small>Approve each post by default — nothing publishes without you.</small></header>
 <div className="value-first-chips">{bestTimes().filter(t=>!t.past).map(t=><button key={t.label} type="button" onClick={()=>onPick(t.time)}>{t.label}</button>)}</div></div>;
}

/** One optional ask-later question for Today/Ask: improves Hunter later,
 *  never blocks. Tap owner-confirms via existing edit-field API. */
export function AskLaterCard({brandId,brandName,websiteUrl,fields}:{brandId?:string;brandName?:string;websiteUrl?:string;fields:Array<BrainFieldLike>}){
 const [done,setDone]=useState(false);const [skipped,setSkipped]=useState(false);const [busy,setBusy]=useState(false);
 // Persisted skip honoured after reload (was component-local
 // only, re-asked every visit). OLD PATH DISABLED: useState only.
 const persistedAskSkips=skippedResidualSlots(fields);
 const q=askLaterQuestions(fields,{brandName,websiteUrl})
  .find(question=>!persistedAskSkips.has(`ask:${question.fieldKey}`));
 if(!brandId||!q||done||skipped)return null;
 async function skip(){
  setSkipped(true);
  try{
   const res=await fetch("/api/brain",{method:"POST",headers:{"content-type":"application/json"},
    body:JSON.stringify({action:"edit-field",brandId,fieldKey:RESIDUAL_SKIPPED_FIELD,section:"content-strategy",value:residualSkippedValue(fields,`ask:${q!.fieldKey}`)})});
   if(!res.ok)setSkipped(false);
  }catch{setSkipped(false);}
 }
 async function tap(option:string){
  setBusy(true);
  try{
   const res=await fetch("/api/brain",{method:"POST",headers:{"content-type":"application/json"},
    body:JSON.stringify({action:"edit-field",brandId,fieldKey:q!.fieldKey,section:q!.section,value:option,...(q!.version?{expectedVersion:q!.version}:{})})});
   if(res.ok)setDone(true);
  }finally{setBusy(false);}
 }
 return <section className="value-first-audience-question" aria-label="Optional question to improve suggestions">
  <strong>{q.question}</strong>
  <small>Optional — one tap improves Hunter suggestions later.</small>
  <div className="value-first-chips">
   {q.options.map(option=><button key={option} type="button" disabled={busy} title={q.optionLabels?.[q.options.indexOf(option)]??option} onClick={()=>void tap(option)}>{cardDisplayText(q.optionLabels?.[q.options.indexOf(option)]??option,240)}</button>)}
   <button type="button" disabled={busy} onClick={()=>void skip()}>Skip for now</button>
  </div>
 </section>;
}
