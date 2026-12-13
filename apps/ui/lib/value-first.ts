export const STYLE_PRESETS=[
 {id:"clean",label:"Clean & Professional",palette:{bg:"#faf7f2",fg:"#1c1a17",accent:"#c2410c"}},
 {id:"bold",label:"Bold & Colorful",palette:{bg:"#1c1a17",fg:"#faf7f2",accent:"#ea580c"}},
 {id:"elegant",label:"Elegant & Minimal",palette:{bg:"#ffffff",fg:"#202020",accent:"#646464"}},
 {id:"playful",label:"Playful & Fun",palette:{bg:"#fef3c7",fg:"#451a03",accent:"#b45309"}},
 {id:"dark",label:"Dark & Premium",palette:{bg:"#101014",fg:"#f4f3ef",accent:"#c2410c"}},
] as const;
export type StylePresetId=typeof STYLE_PRESETS[number]["id"];
export const TEMPLATES=[
 ["hero-dish","Hero dish","post"],["price-anchor","Price anchor","post"],["weekend-plan","Weekend plan","post"],["first-time","First time here","post"],
 ["menu-tour","Menu tour","carousel"],["three-picks","Three picks","carousel"],["visitor-guide","Visitor guide","carousel"],
 ["first-bite","First bite","reel"],["kitchen-sounds","Kitchen sounds","reel"],["walk-in","Walk in","reel"],
] as const;
export type Steering="more"|"different"|"calmer";
export function steerVariant(base:string,steering:Steering,brand:string){
 if(steering==="more")return `${base} — more like this, same angle for ${brand}.`;
 if(steering==="different")return `A different angle for ${brand}: ${base}`;
 return base.replace(/!+/g,".").replace(/\b(best|amazing|incredible)\b/gi,"good");
}
export function bestTimes(now=new Date()){
 const slots=[["Today","18:00"],["Tomorrow","08:00"],["Tomorrow","18:00"]] as const;
 return slots.map(([day,time])=>({day,time,label:`${day} ${time}`,past:day==="Today"&&now.getHours()>=18}));
}
export const APPROVAL_DEFAULT="approve-each" as const;
export function doDont(fields:Array<{fieldKey:string;value:string;state:string}>){
 const get=(k:string)=>fields.find(f=>f.fieldKey===k&&f.state!=="stale")?.value??"";
 return {do:[get("voice.tone"),get("voice.signature-phrases")].filter(Boolean),
  dont:[get("voice.prohibited-wording"),get("boundaries.excluded-topics")].filter(v=>v&&!/no excluded/i.test(v)),
  claims:get("boundaries.claims-to-avoid")};
}
export type ManualDraftFormat="image"|"carousel"|"reel";
export function manualDraftFormat(templateFormat:string):ManualDraftFormat{
 return templateFormat==="carousel"?"carousel":templateFormat==="reel"?"reel":"image";
}
// Deterministic UUIDv4-shaped id from the draft signature: retrying the same
// save reuses the same requestId, so the manual-draft endpoint stays
// idempotent and cannot create a duplicate draft.
export function stableRequestId(signature:string){
 let h1=0xdeadbeef,h2=0x41c6ce57;
 for(let i=0;i<signature.length;i++){const c=signature.charCodeAt(i);h1=Math.imul(h1^c,2654435761);h2=Math.imul(h2^c,1597334677);}
 const hex=(seed:number)=>{let h=seed;let out="";for(let i=0;i<8;i++){h=Math.imul(h^(h>>>15),2246822507);h^=h>>>13;out+=(h>>>0).toString(16).padStart(8,"0");}return out;};
 const raw=(hex(h1)+hex(h2)).slice(0,32).split("");
 raw[12]="4";raw[16]="89ab"[parseInt(raw[16]!,16)%4]!;
 const s=raw.join("");
 return `${s.slice(0,8)}-${s.slice(8,12)}-${s.slice(12,16)}-${s.slice(16,20)}-${s.slice(20)}`;
}
export function freePosts(brand:string,fields:Array<{fieldKey:string;value:string;state:string}>){
 const confirmed=fields.filter(f=>f.state==="confirmed");
 const products=(confirmed.find(f=>/products|offerings/.test(f.fieldKey))?.value??"").split(/[,;]/).map(v=>v.trim()).filter(Boolean);
 const product=products[0];
 const audience=confirmed.find(f=>/audience/.test(f.fieldKey))?.value;
 if(!product)return[];
 return [
  {template:"hero-dish",format:"post",headline:`${product} at ${brand}`,caption:`${product} at ${brand}.${audience?` For ${audience}.`:""}`},
  {template:"first-time",format:"post",headline:`First time at ${brand}?`,caption:`Start with ${product} at ${brand}.`},
  {template:"menu-tour",format:"carousel",headline:`A tour of ${brand}`,caption:products.length>=3?`Three picks at ${brand}: ${products.slice(0,3).join(", ")}.`:`A first look at ${brand}, starting with ${product}.`},
 ];
}
export function yesRightSteps(fields:Array<{fieldKey:string;value:string;state:string}>){
 const pick=(re:RegExp,label:string)=>{const f=fields.find(x=>re.test(x.fieldKey)&&x.value&&x.state!=="stale");return f?{label,value:f.value,confirmed:f.state==="confirmed"}:null};
 return [pick(/audience/,"Audience"),pick(/products|offerings/,"Offer")].filter(Boolean) as Array<{label:string;value:string;confirmed:boolean}>;
}
