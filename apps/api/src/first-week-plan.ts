import { createHash } from "node:crypto";
import type { BrandBrainFieldDto, BrandDto, FirstWeekPostDto } from "@kairo/contracts";
import { deglueBrandName, displayBrandName, evaluateDraftAdmission, foreignProperName, identityNameAllowlist, stripTestShaLabel } from "@kairo/domain";
import { canonicalTermOccurrences, offerTokens } from "@kairo/domain/straight-path";
import { cleanServiceValue } from "@kairo/domain/shape-gate";
import { evidenceFirstDraftGateway, planEvidenceFirstDrafts } from "@kairo/domain/evidence-first";
import { semanticSectorFromPack } from "@kairo/domain/semantic-evidence-config";
import { RESTAURANT_TEMPLATES, truthGate } from "@kairo/domain/restaurant-templates";
import { confirmedFactsFromBrandFields, prohibitedPhrases, templateArtworkId } from "./template-media";
import { firstWeekRequestId, parseFirstWeekSelection } from "./first-week-save-contract";

export const firstWeekServerEnabled = () => /^(?:true|1)$/i.test(process.env.KAIRO_FIRST_WEEK_SERVER_ENABLED?.trim() ?? "");
export type AuthoritativeFirstWeekPlan = {mode:"authoritative";brandId:string;revision:string;posts:FirstWeekPostDto[];reason?:string};
const hash=(v:unknown)=>createHash("sha256").update(JSON.stringify(v)).digest("hex");
const normalize=(v:string)=>deglueBrandName(stripTestShaLabel(v.trim()));
const layouts=[
  {template:"first-time",label:"Service introduction",day:"Monday",styleId:"clean" as const,palette:{bg:"#faf7f2",fg:"#1c1a17",accent:"#c2410c"}},
  {template:"question-hook",label:"Service enquiry",day:"Wednesday",styleId:"playful" as const,palette:{bg:"#fef3c7",fg:"#451a03",accent:"#b45309"}},
  {template:"save-this",label:"Booking enquiry",day:"Saturday",styleId:"bold" as const,palette:{bg:"#1c1a17",fg:"#faf7f2",accent:"#ea580c"}},
];
const SERVICE_PACKS=new Set(["clinics","hospitality","hotels-experiences","real-estate","salons-spas","fitness-coaching"]);

/** Shared current-Brand context for both plan admission and manual save. */
export function manualDraftContext(brand: BrandDto, fields: BrandBrainFieldDto[]) {
  const local=fields.filter(f=>f.brandId===brand.id&&f.workspaceId===brand.workspaceId);
  const allowlist=identityNameAllowlist(local,brand.name);
  const contact=local.find(f=>f.fieldKey==="identity.contact"&&f.state==="confirmed")?.value??"";
  const contactUrl=contact.match(/https?:\/\/[^\s·]+/)?.[0];
  const domainToken=(()=>{try{const host=contactUrl?new URL(contactUrl).hostname.toLowerCase().replace(/^www\./,""):"";const token=host.split(".")[0];return token&&token.length>=3?token:undefined;}catch{return undefined;}})();
  const rawGeo=local.find(f=>f.fieldKey==="identity.geography"&&f.state!=="stale")?.value;
  return {__brandName:brand.name,__allowlist:allowlist,__domainToken:domainToken,
    __geography:rawGeo&&!foreignProperName(rawGeo,displayBrandName(brand.name),undefined,{allowlist})?rawGeo:undefined,
    __sectorPack:local.find(f=>f.fieldKey==="identity.sector-pack-id"&&f.state!=="stale")?.value,
    __confirmedText:local.filter(f=>f.state==="confirmed"&&!/^(?:identity\.(?:products-services|offers|geography)|audience\.|boundaries\.claims-to-avoid|content\.)/.test(f.fieldKey)).map(f=>f.value).join("\n")||undefined};
}

/** Uses persisted owner-confirmed exact sector and canonical service term,
 * not inferred sector/semantic classifier. A mixed/unrecognized service list
 * is a real clarification, not a reason to synthesize a replacement.
 * Optional price/location/audience claims are intentionally withheld in v1.
 */
export function resolveFirstWeekPlan(brand:BrandDto,fields:BrandBrainFieldDto[]):AuthoritativeFirstWeekPlan {
  const local=fields.filter(f=>f.brandId===brand.id&&f.workspaceId===brand.workspaceId);
  // All confirmed facts (including versions), identity context and output
  // are bound. Asynchronous non-confirmed preview-media writes do not
  // invalidate a text-only plan.
  const relevant=local.filter(f=>f.fieldKey!=="content.residual-skipped"&&(f.state==="confirmed"||f.fieldKey==="identity.geography"||f.fieldKey==="identity.name"||f.fieldKey==="identity.sector-pack-id"))
    .map(f=>[f.fieldKey,f.state,f.version,f.value,f.evidenceQuote??""]).sort((a,b)=>String(a[0]).localeCompare(String(b[0])));
  const context=manualDraftContext(brand,local);
  const snapshot=["first-week-v1",brand.workspaceId,brand.id,brand.name,relevant,context];
  const blocked=(reason:string):AuthoritativeFirstWeekPlan=>({mode:"authoritative",brandId:brand.id,revision:hash([...snapshot,reason]),posts:[],reason});
  const sector=local.find(f=>f.fieldKey==="identity.sector-pack-id"&&f.state==="confirmed")?.value.trim();
  if(!sector||!SERVICE_PACKS.has(sector))return blocked("Confirm a supported business sector before preparing these previews.");
  const service=local.find(f=>f.fieldKey==="identity.products-services"&&f.state==="confirmed")?.value.trim();
  const services=service?.split(/[,;\n]/).map(s=>s.trim()).filter(Boolean)??[];
  if(!services.length||services.length>8||services.some(s=>{
    const tokens=offerTokens(s);
    return !cleanServiceValue(s)||!canonicalTermOccurrences(tokens,sector).some(o=>o.start===0&&o.end===tokens.length);
  }))return blocked("Review the main service in Brand facts. Confirm an exact service for this sector; nothing will be guessed.");
  const brandName=normalize(brand.name);
  const plan=planEvidenceFirstDrafts({brandName,sector:semanticSectorFromPack(sector),fields:[{fieldKey:"identity.products-services",state:"confirmed",value:services.join(", ")}]});
  if(!plan.ready||plan.drafts.length!==3)return blocked("Kairo could not prepare three previews from the confirmed service.");
  const colours=(local.find(f=>f.fieldKey==="content.color-direction"&&f.state==="confirmed")?.value??"").match(/#[0-9a-f]{6}/gi)??[];
  const postsWithoutId=plan.drafts.map((d,i)=>{
    const layout=layouts[i]!;
    const palette=colours.length?{bg:colours[0]!,fg:colours[1]??layout.palette.fg,accent:colours[2]??colours[0]!}:layout.palette;
    return {...layout,palette,cardId:d.angle,format:"post" as const,headline:normalize(d.headline),caption:normalize(d.angle==="book-enquire"?`Message us to enquire about ${services[0]}.`:d.caption),why:"Based on your confirmed service.",cta:"Message us to enquire"};
  });
  const facts=confirmedFactsFromBrandFields(brandName,local,brand.id);
  for(const p of postsWithoutId){
    const text=[p.headline,p.caption,p.cta].join(" ");
    const admitted=evaluateDraftAdmission({title:p.headline,caption:p.caption,cta:p.cta},{brandId:brand.id,
      brandName:displayBrandName(brand.name),confirmedText:context.__confirmedText,geography:context.__geography,
      sectorPack:sector,allowlist:context.__allowlist,domainToken:context.__domainToken});
    if(!p.headline||p.headline.length>240||!p.caption||p.caption.length>300||
      !RESTAURANT_TEMPLATES.some(t=>t.id===p.template&&t.format==="post"&&t.slotRules.every(r=>r==="photo-replaceable"||r==="ai-labelled"))||
      normalize(p.headline)!==p.headline||normalize(p.caption)!==p.caption||
      admitted.verdict!=="admit"||!evidenceFirstDraftGateway({title:p.headline,caption:p.caption,cta:p.cta}).ok||
      !truthGate(text,facts).pass||prohibitedPhrases(local).some(phrase=>text.toLowerCase().includes(phrase)))
      return blocked("The confirmed facts need review before these previews can be safely prepared.");
  }
  const revision=hash([...snapshot,postsWithoutId]);
  return {mode:"authoritative",brandId:brand.id,revision,posts:postsWithoutId.map(p=>({...p,requestId:firstWeekRequestId(revision,p.cardId)}))};
}

/** Accept only a selection of the exact server-generated card. */
export function resolveFirstWeekSave(brand:BrandDto,fields:BrandBrainFieldDto[],raw:Record<string,unknown>){
  const selection=parseFirstWeekSelection(brand.id,raw);
  if(!selection)return undefined;
  const plan=resolveFirstWeekPlan(brand,fields);
  const post=plan.posts.find(p=>p.cardId===selection.cardId&&p.requestId===selection.requestId);
  if(!post||plan.revision!==selection.revision)return undefined;
  const template=RESTAURANT_TEMPLATES.find(t=>t.id===post.template)!;
  const artworkId=templateArtworkId(brand.id,post.requestId,post.template,post.headline,post.palette,"",template.layout,true);
  return {revision:plan.revision,artworkId,body:{requestId:post.requestId,title:post.headline,caption:post.caption,
    intent:"Free post preview · "+post.template,format:"image",audience:"",cta:post.cta,mediaAssetIds:[],
    template:{id:post.template,brandName:normalize(brand.name),headline:post.headline,body:post.caption,cta:post.cta,palette:post.palette,imageSource:"placeholder"}}};
}
