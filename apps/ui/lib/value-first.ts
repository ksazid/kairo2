import { dangerousText } from "@kairo/domain/danger-classifier";
import { cleanServiceValue, piiShapePresent, qualifierShape } from "@kairo/domain/shape-gate";
import { canonicalTermOccurrences, hasBracketResidue, hasCanonicalSplitJunk, hasConjunctionFragmentEdge, hasCanonicalServiceTerm, categoryExpertiseLabel, identityFirstOfferOptions, isFragmentServicePhrase, isGenericServicePhrase, isTemplateServicePhrase, offerTokens, primaryOfferCluster, straightLocationSuggestion, straightOfferSuggestion, straightSectorPack, structuredAddressLocalities } from "@kairo/domain/straight-path";
export { categoryExpertiseLabel, identityFirstOfferOptions, primaryOfferCluster };
import { blockedFallbackSuggestion, pickSectorMedia, straightCategorySuggestion } from "@kairo/domain/shadow-layers";
import { chainLockedLocation, classifySuggestion, isScrapedAudienceJunk, offerPricesStatus, sectorMediaQueries, straightAudienceSuggestion, withWorkspaceRetry } from "@kairo/domain/final-fix";
export { blockedFallbackSuggestion, pickSectorMedia, straightCategorySuggestion, chainLockedLocation, classifySuggestion, isScrapedAudienceJunk, offerPricesStatus, sectorMediaQueries, straightAudienceSuggestion, withWorkspaceRetry };
import { askCitedFacts, claimReceipt, factsFromBrandFields, queryCitedFacts } from "@kairo/domain/cited-facts";
export { askCitedFacts, claimReceipt, factsFromBrandFields, queryCitedFacts };
/** Hunter/writer/Ask retrieval: confirmed cited facts only. */
export function citedFactsForBrand(brand:string,fields:Array<BrainFieldLike>,brandId?:string){return queryCitedFacts(factsFromBrandFields(brand,fields,brandId),"",brandId);}
import { decodePreviewMedia, packFromFields, parseTypedFactReceipt, rankMediaUrls, sanitizeAudienceValue } from "@kairo/domain/typed-fact";
export { decodePreviewMedia, packFromFields, rankMediaUrls, sanitizeAudienceValue };
import { unsafeOfferText, confirmedOfferCopy, contactReceiptFromFields, displayBrandName, publicContactCta, evidenceExcludingOfferSuggestion, expandResidualSkipSlot, expandResidualSkipSlots, hasGarbleClause, hasGarbleToken, hasProvenancedPrice, identityNameAllowlist, repairGarbleText, isBlockedClaimCopy, isJunkSuggestion, isNotStatedPhrase, isPriceGarble, isTaglineOrNavJunk, isUnanchoredPropertyTown, normalizePriceProvenance, normalizeTownName, placesTownOptions, parseBranchTownOptions, parsePlacesFallbackField, canonicalPlacesTown, priceContext, pricedOfferCompatible, residualQuestionsFromFields, residualQueueFromFields, residualTapsLabel, RESIDUAL_PRICE_SLOTS, RESIDUAL_SERVICE_SLOTS, RESIDUAL_SKIPPED_FIELD, residualSkippedValue, skippedResidualSlots, specificServiceNames, stampOwnerProvenance, stripTestShaLabel, suppressGarbleClauses, townOptionProvenance, BRAND_WEBSITE_FIELD_KEY, confirmedWebsiteDomain, identityWebsiteField, withIdentityWebsiteField, type ResidualQuestion, type WebsiteWriterContext } from "@kairo/domain/brand-brain-wiring";
export { confirmedOfferCopy, contactReceiptFromFields, publicContactCta, residualTapsLabel, displayBrandName, evidenceExcludingOfferSuggestion, expandResidualSkipSlot, expandResidualSkipSlots, hasGarbleClause, hasGarbleToken, hasProvenancedPrice, identityNameAllowlist, repairGarbleText, isBlockedClaimCopy, isJunkSuggestion, isNotStatedPhrase, isPriceGarble, isTaglineOrNavJunk, isUnanchoredPropertyTown, normalizeTownName, priceContext, pricedOfferCompatible, RESIDUAL_PRICE_SLOTS, RESIDUAL_SERVICE_SLOTS, RESIDUAL_SKIPPED_FIELD, residualSkippedValue, skippedResidualSlots, specificServiceNames, stampOwnerProvenance, stripTestShaLabel, suppressGarbleClauses, townOptionProvenance, BRAND_WEBSITE_FIELD_KEY, confirmedWebsiteDomain, identityWebsiteField, withIdentityWebsiteField, type ResidualQuestion, type WebsiteWriterContext };
import { expectedCurrencyForGeography, isCommonVocabularyWord, isConcatenatedJunk, sentenceCasePhrase, suppressPriceFragments } from "@kairo/domain/extraction-quality-gate";
import { foreignProperName as domainForeignProperName, isTruncatedClaim, repairForeignNameCopy, stripSampleCredits } from "@kairo/domain/brand-field-cleanup";
export { repairForeignNameCopy, stripSampleCredits };
export { expectedCurrencyForGeography, suppressPriceFragments };
/** Residual queue (Slice 3 redesign): EVERY unanswered slot named
 *  — town, price/offer, feature-first, audience, objective, tone,
 *  contact, enrichment — no silent Missing, no silent cap at 3.
 *  askLaterQuestions audience/objective/tone options merge into
 *  their residual questions (richer sector options win); skipping
 *  either surface persists via the ask: alias group. Answering
 *  confirms the field, so freePosts regenerates with specifics.
 *  OLD PATH DISABLED 2026-12-23: max-3 slice, audience/objective/
 *  tone in ask-later never reached within taps. */
export function residualQueue(fields:Array<BrainFieldLike>,context?:SectorSuggestionContext){
 const queue=residualQueueFromFields(fields,suggestedSectorPack(fields,context),
  new Date().toISOString().slice(0,10),context);
 /* Dedupe by field across queues (QA A.5): ask-later offer/sector
    options merge into the residual question for the same field;
    the panel renders ONE question per field. Evidenced offer
    options only — zero-evidence templates never merge in (A.3).
    OLD PATH DISABLED: audience/objective/tone merged, offer and
    sector double-asked beside the residual queue. */
 const askByField=new Map(askLaterQuestions(fields,context)
  .filter(q=>["audience.primary","goals.objectives","voice.tone","identity.products-services","identity.sector-pack-id"].includes(q.fieldKey))
  .map(q=>[q.fieldKey,q]));
 const merge=(q:ResidualQuestion):ResidualQuestion=>{
  const ask=askByField.get(q.fieldKey);
  if(!ask)return q;
  const options=q.fieldKey==="identity.products-services"
   ?[...new Set([...ask.options,...q.options])].slice(0,4):ask.options;
  return {...q,options,...(ask.optionLabels?{optionLabels:ask.optionLabels}:{}),...(ask.version?{version:ask.version}:{})};
 };
 const open=queue.open.map(merge);
 return {...queue,open,all:queue.all.map(merge)};
}
export function residualQuestions(fields:Array<BrainFieldLike>,context?:SectorSuggestionContext):ResidualQuestion[]{
 return residualQueue(fields,context).open;
}
/* Offer service evidence (fix-loop2 QA A.3): identity name/
   category/subsector/description + owner-confirmed offer fields
   only. Sector label, audience, tone and objective values are
   routing/inference, never service evidence for a template tap.
   OLD PATH DISABLED: every field evidenced offer templates. */
function offerEvidenceFields(fields:Array<BrainFieldLike>,pack?:string,brandName=""):Array<BrainFieldLike>{
 return fields.filter(f=>/^identity\.(name|category|subsector|description)$/.test(f.fieldKey)
  ||(f.state==="confirmed"&&f.fieldKey==="identity.website")
  ||(f.state==="confirmed"&&f.fieldKey==="audience.primary")
  ||(f.state==="confirmed"&&/identity\.(products-services|offers)/.test(f.fieldKey)
   &&specificServiceNames(f.value,pack,brandName).length>0));
}
export const STYLE_PRESETS=[
 {id:"clean",label:"Morning paper",palette:{bg:"#faf7f2",fg:"#1c1a17",accent:"#c2410c"}},
 {id:"bold",label:"Night market",palette:{bg:"#1c1a17",fg:"#faf7f2",accent:"#ea580c"}},
 {id:"elegant",label:"Gallery white",palette:{bg:"#ffffff",fg:"#202020",accent:"#646464"}},
 {id:"playful",label:"Citrus stall",palette:{bg:"#fef3c7",fg:"#451a03",accent:"#b45309"}},
 {id:"dark",label:"After hours",palette:{bg:"#101014",fg:"#f4f3ef",accent:"#c2410c"}},
] as const;
export type StylePresetId=typeof STYLE_PRESETS[number]["id"];
export const TEMPLATES=[
 ["hero-dish","Hero product","post"],["price-anchor","Price anchor","post"],["weekend-plan","Weekend plan","post"],["first-time","First time here","post"],
 ["menu-tour","Tour","carousel"],["three-picks","Three picks","carousel"],["visitor-guide","Visitor guide","carousel"],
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
/** Foreign proper name in confirmed copy (fresh7457r2: Kempinski
 * drafts carried "Ta' Cenc"). Single source: the domain gate
 * (crossBrandName/foreignProperName) — capitalised multiword /
 * apostrophe / possessive names that are not the brand's own,
 * with locality ("St Julian's", "Malta", "San Lawrenz") and
 * title-case common-vocabulary guards. No geography/confirmedText
 * is passed here: the confirmed fields are the suspect inputs
 * themselves and must never self-allowlist contamination.
 * OLD PATH DISABLED 2026-12-23: local possessive/article/
 * venue-phrase check that missed a lone foreign multiword name
 * ("Hotel Juliani") the domain gate catches. */
export function foreignProperName(value:string,brand:string,allowlist?:readonly string[]):string|undefined{
 // Own/Places identity allowlist (proof 8311d8a): display-name
 // variants derived from identity fields/receipts only
 // (identityNameAllowlist guard) — copy-source fields still never
 // self-allowlist. OLD PATH DISABLED 2026-12-23: brand name only,
 // Places-matched own variants dropped/blocked (9/15 saved).
 return domainForeignProperName(stripTestShaLabel(value),displayBrandName(brand),undefined,
  allowlist?.length?{allowlist}:undefined);
}
export function doDont(fields:Array<{fieldKey:string;value:string;state:string;evidenceQuote?:string}>,brand=""){
 // TEST/proof labels stripped on every surface (fresh7457r2 leak).
 // OLD PATH DISABLED: raw field values rendered as stored.
 const get=(k:string)=>stripTestShaLabel(fields.find(f=>f.fieldKey===k&&f.state!=="stale")?.value??"");
 // Contaminated tone (another sector's voice) never shows as Do.
 const tone=get("voice.tone");
 const cleanTone=tone&&!isContaminatedToneSuggestion(tone,suggestedSectorPack(fields))?tone:"";
 const claimsRaw=get("boundaries.claims-to-avoid");
 // Claims garble aligned with domain helpers (fresh7457r2:
 // "BlackNovember" glued spans, truncated tails; proof 8311d8a:
 // descriptor-glued "HealthClub" garble, own "LivingWell" name
 // exempt via identity allowlist). Panel falls back to generic
 // verify wording. OLD PATH DISABLED 2026-12-23: local glued-camel
 // regex that flagged every concatenated brand name as garble.
 const claimsGarble=!claimsRaw||isConcatenatedJunk(claimsRaw)||isPriceGarble(claimsRaw)
  ||hasGarbleClause(claimsRaw)||isTruncatedClaim(claimsRaw)
  ||hasGarbleToken(claimsRaw,identityNameAllowlist(fields,brand));
 return {do:[cleanTone,get("voice.signature-phrases")].filter(Boolean),
  dont:[get("voice.prohibited-wording"),get("boundaries.excluded-topics")].filter(v=>v&&!/no excluded/i.test(v)),
  claims:claimsGarble?"":claimsRaw};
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
export interface BrainFieldLike{fieldKey:string;value:string;state:string;section?:string;version?:number;evidenceQuote?:string;confidence?:"high"|"medium"|"low";brandId?:string;townProvenance?:"structured-address"|"places"}
export interface FreePost{
 template:string;label:string;format:string;day:string;headline:string;caption:string;
 /** Why this post, grounded only in confirmed fields — never invented proof. */
 why:string;cta:string;styleId:StylePresetId;
 palette:{bg:string;fg:string;accent:string};
}
/**
 * First-week framing follows the confirmed sector/category/products.
 * Professional services, education and appointment/service brands get
 * insight / start-here / guide cards — never "Hero product", "Plan
 * your visit" or a retail "Tour" (Grant Thornton Malta audit/tax/
 * advisory was framed as a shop visit). Restaurant, retail and hotel
 * brands keep the visit framing. Template ids are existing pool/Studio
 * ids (tip / question / checklist goals), so saving and Change-design
 * keep working without new renderer support.
 */
type ServiceFraming={kind:"professional"|"education"|"services";noun:string;labels:[string,string,string]};
function serviceFraming(confirmed:Array<BrainFieldLike>,products:string[]):ServiceFraming|undefined{
 const pack=confirmed.find(f=>f.fieldKey==="identity.sector-pack-id")?.value.trim();
 if(pack==="hotels-experiences"||pack==="hospitality"||pack==="real-estate"||pack==="fashion-retail")return undefined;
 if(pack==="clinics")return {kind:"services",noun:"patients",labels:["Expert insight","Start here","Guide"]};
 if(pack==="salons-spas"||pack==="fitness-coaching")return {kind:"services",noun:"clients",labels:["Expert insight","Start here","Guide"]};
 const core=confirmed.filter(f=>/identity\.(sector|category|subsector|sector-pack-id)/.test(f.fieldKey)).map(f=>f.value).join(" ");
 const offer=products.join(", ");
 const professionalTerms=[/\baudit/i,/\btax/i,/\badvisory/i,/\baccount(?:ing|ancy)/i,/\blegal\b/i,/\bbookkeeping/i,/\bpayroll/i]
  .filter(p=>p.test(offer)).length;
 const professionalHard=/\b(?:audit|tax|accounting|accountancy|legal|bookkeeping|payroll)\b/i.test(offer);
 if(/professional-services|professional services|\b(?:audit|tax|advisory|accounting|legal)[^.;]{0,40}\bfirm\b|\blaw firm\b/i.test(core)
  || (professionalTerms>=2&&professionalHard))
  return {kind:"professional",noun:"businesses",labels:["Expert insight","Start here","Guide"]};
 // A confirmed restaurant/retail/hotel core keeps visit framing even
 // when a service word appears in the offer list.
 if(/\b(?:hospitality|restaurants?|caf[eé]s?|bakery|bakeries|bistros?|fashion|retail|boutique|hotels?|guest ?houses?)\b/i.test(core)
  || core==="hospitality"||core==="fashion-retail"||core==="hotels-experiences")return undefined;
 if(/\beducation\b|\b(?:language school|english school|schools?|colleges?|universit(?:y|ies)|tutoring)\b/i.test(core)
  || /\b(?:general english|intensive english|english courses?|language courses?|private (?:english )?lessons?|exam preparation|courses?|lessons?|tuition)\b/i.test(offer))
  return {kind:"education",noun:"learners",labels:["Learning guide","Start here","Course guide"]};
 const salonTerms=[/facials?/i,/manicures?/i,/pedicures?/i,/waxing/i,/hair styling/i,/blow[-\s]?dry/i,/aesthetic treatments?/i]
  .filter(p=>p.test(offer)).length;
 if(/\b(?:salons?|spas?|barbershops?|fitness|gyms?|personal training|cleaning|home services|clinics?|healthcare|dental|dermatolog\w*|aesthetic medicine|medical|physiotherapy|real estate|estate agency|salons-spas|home-services)\b/i.test(core)
  || salonTerms>=2
  || /\b(?:personal training|pilates|boxing|nutrition coaching|residential cleaning|commercial cleaning|deep cleaning|residential sales|lettings|dental care|physiotherapy|health screening|dermatolog\w*|skin treatments?|laser treatments?|medical consultations?|health checks?)\b/i.test(offer))
  return {kind:"services",noun:/\b(?:clinics?|healthcare|dental|dermatolog|medical|patients?)\b/i.test(`${core} ${confirmed.find(f=>f.fieldKey==="audience.primary")?.value??""}`)?"patients":"clients",labels:["Expert insight","Start here","Guide"]};
 return undefined;
}
const SECTOR_HEADLINES:Record<string,string>={hospitality:"Good food, made to be shared",clinics:"Your clinic appointment, explained simply","hotels-experiences":"A stay worth slowing down for","real-estate":"Find a home that fits your life","salons-spas":"Fresh hair, styled your way","fitness-coaching":"Start strong, stay consistent"};
/** Headline clamp: a long offer list/phrase never becomes the artwork
 *  headline — sector phrase instead, max 60 chars. */
export function clampHeadline(headline:string,fields:Array<BrainFieldLike>,brand:string):string{
 const pack=suggestedSectorPack(fields);
 const phrase=SECTOR_HEADLINES[pack];
 if(phrase&&headline.startsWith(phrase))return phrase;
 if(headline.length<=60)return headline;
 return phrase??`Start with ${brand}`.slice(0,60);
}
export function freePosts(rawBrand:string,fields:Array<BrainFieldLike>,brandId?:string):FreePost[]{
 // TEST/workspace label guard: proof prefix never reaches copy.
 const brand=suppressPriceFragments(displayBrandName(rawBrand),null)||displayBrandName(rawBrand);
 // Cross-brand gate (fresh f069237): fields bound to another
 // brandId never enter this brand's drafts. OLD PATH DISABLED
 // 2026-12-22: every confirmed field pooled by display name.
 const confirmed=fields.filter(f=>f.state==="confirmed"&&(!brandId||!f.brandId||f.brandId===brandId));
 // Generation-time price suppression (fresh 1df7f11): expected
 // currency from geography (any state — suppression only, never a
 // copy claim), applied to every input fragment AND uniformly to
 // every composed draft below, so no draft-index-dependent path
 // can admit garble in draft 1 and block drafts 2-3.
 // OLD PATH DISABLED: offer-phrase-only preflight with a narrow
 // Malta/UK check; product/specific/audience fragments and the
 // composed headline/why were never suppressed.
 const expectedCurrency=expectedCurrencyForGeography(
  fields.find(f=>f.fieldKey==="identity.geography"&&f.state!=="stale")?.value);
 const cleanCopy=(text:string)=>suppressPriceFragments(text,expectedCurrency);
 // Own/Places identity allowlist (proof 8311d8a): same helper the
 // server draft gate uses, from identity fields/receipts in the
 // full field set (Places Suggested receipt included; copy-source
 // fields never contribute). Every foreign check below uses it,
 // so UI generation and server admission agree on own variants.
 // OLD PATH DISABLED 2026-12-23: brand name only in UI, own
 // Places variant product dropped -> 0 drafts for the brand.
 const identityAllowlist=identityNameAllowlist(
  fields.filter(f=>!brandId||!f.brandId||f.brandId===brandId),rawBrand);
 const foreignName=(value:string)=>foreignProperName(value,brand,identityAllowlist);
 // Price/offer garble never reaches captions even if previously
 // confirmed (fresh 35013b5). OLD PATH DISABLED 2026-12-22: junk/
 // not-stated filter only, garble product became headline/caption.
 const productsRaw=confirmed.find(f=>/products|offerings/.test(f.fieldKey))?.value??"";
 // Blocked-claim product phrases ("best in Malta…") never enter
 // headline/caption: admission blocks the save (restaurant 0/3).
 // Suppress foreign fragments first, keeping the item name and any
 // bound expected-currency price; garble check runs on the result.
 // Product names carry no price (extra batch): a priced product
 // part ("Implants EUR 800") repeated its price in headline,
 // specific-list and offer phrase — price-list garble in captions.
 // Price rides the offer phrase once, with provenance. OLD PATH
 // DISABLED: foreign-fragment suppression only on product parts.
 // Garble check BEFORE price-stripping the part (recurrence
 // 2026-12-23): "Whitening — EUR 997 whiteni" / "Website price —
 // EUR 998" price-stripped into clean-looking fragments
 // ("Whitening whiteni", "Website price") that entered copy.
 // A garble part drops whole; a clean priced part keeps its name.
 // OLD PATH DISABLED: strip price first, garble-check remainder.
 // Foreign proper-name parts drop whole (fresh7457r2: a confirmed
 // "Ta' Cenc …" part reached Kempinski drafts). OLD PATH
 // DISABLED: every confirmed part pooled by display name only.
 // Token garble gate (proof 8311d8a LivingWell): descriptor-glued
 // parts repair ("HealthClub" -> "Health Club", own name exempt);
 // truncated/unrepairable garble parts drop whole, never caption.
 // OLD PATH DISABLED 2026-12-23: price/foreign checks only, so
 // truncated/repeated offer garble reached LivingWell drafts.
 const garbleFree=(v:string)=>!hasGarbleToken(v,identityAllowlist)&&!isTruncatedClaim(v);
 const demoPack=suggestedSectorPack(fields);
 const isDemoPack=["clinics","hotels-experiences","hospitality","real-estate","salons-spas","fitness-coaching"].includes(demoPack);
 /* Generic-absence draft gate (fix-loop5 A.1): a confirmed
    demo-sector product part with no exact canonical term for
    the pack ("oodles of choice") never becomes draft copy;
    owner-tapped template label stays sector-level copy. */
 const identityOnlyProduct=(v:string)=>{
  const allowed=new Set([...offerTokens(brand),offerTokens(brand).join(""),
   ...identityAllowlist.flatMap(v=>[...offerTokens(v),offerTokens(v).join("")]),
   "dental","clinic","hotel","restaurant","cafe","real","estate","agency",
   "health","fitness","club","spa","salon","gym","the","and","malta"]);
  const tokens=offerTokens(v);
  return tokens.length>0&&tokens.every(t=>allowed.has(t));
 };
 const genericProduct=(v:string)=>isDemoPack
  &&isGenericServicePhrase(v,demoPack,brand)
  // Sibling-cluster specific service (dermatology at a salon-
  // inferred clinic, spa treatments at a hotel) is concrete
  // copy; generic idiom contains no canonical term anywhere.
  &&!hasCanonicalServiceTerm(v,undefined,brand)
  &&!identityOnlyProduct(v)
  &&!isTemplateServicePhrase(v,brand);
 const products=productsRaw.split(/[,;]/).map(v=>repairGarbleText(cleanCopy(stripTestShaLabel(v.trim())),identityAllowlist)).filter(v=>v&&!isPriceGarble(v)&&!foreignName(v)&&garbleFree(v)).map(v=>suppressPriceFragments(v,null).replace(/\s*[—–/-]\s*$/,"").trim()).filter(v=>v&&!isPriceGarble(v)&&!foreignName(v)&&garbleFree(v)&&!isBlockedClaimCopy(v)&&!isJunkOfferSuggestion(v)&&!isNotStatedPhrase(v)&&!genericProduct(v)&&!/^(?:restaurant menu|menu|menus)$/i.test(v));
 const specific=specificServiceNames(products.join(", "),suggestedSectorPack(fields),brand);
 // Whole-category expertise (gaps3): confirmed "Nails, barbering
 // and grooming" for a barber brand leads with barbering, never
 // the first word. OLD PATH DISABLED: specific[0] ?? products[0].
 const expertiseRaw=categoryExpertiseLabel(products.join(", "),`${brand} ${confirmed.filter(f=>/identity\.(category|subsector)/.test(f.fieldKey)).map(f=>f.value).join(" ")}`,brand);
 // Expertise label leads only for a whole-category phrase;
 // a specific service list leads with its first specific term.
 const expertise=!specific.length||products.some(v=>isTemplateServicePhrase(v,brand)
  ||offerTokens(v).length===1)
  ?expertiseRaw:undefined;
 /* Confirmed priced offer alone still yields drafts (permanent
    regression): product falls back to the offer phrase, price rides
    in offerPhrase below. OLD PATH DISABLED: [] without products. */
 const confirmedOfferForProduct=confirmedOfferCopy(confirmed.find(f=>f.fieldKey==="identity.offers")?.value??"",{expectedCurrency,pack:demoPack,brandName:brand});
 const productFallbackRaw=confirmedOfferForProduct.phrase
  .replace(/(?:EUR|€|GBP|£|USD|\$)\s?[\d,]+(?:\.\d{2})?/,"").replace(/\s*[—,-]\s*$/,"").trim();
 const productFallbackRepaired=repairGarbleText(productFallbackRaw,identityAllowlist);
 const productFallback=foreignName(productFallbackRepaired)||!garbleFree(productFallbackRepaired)?"":productFallbackRepaired;
 const rawProduct=/property sales/i.test(products.join(" "))&&/rentals?/i.test(products.join(" "))
  ?"Property sales and rentals":expertise??specific[0]??products[0];
 // Long offer phrase/list: headline uses sector phrase, caption keeps fact.
 const product=(rawProduct&&(rawProduct.length>42||rawProduct.split(/\s+/).length>6)
  ?(SECTOR_HEADLINES[suggestedSectorPack(fields)]??rawProduct.split(/\s+/).slice(0,5).join(" ")):rawProduct)
  ??(productFallback||undefined);
 /* Long single offer phrase (fix-loop17 C, UI 757/758):
    specific-service extraction shortened the phrase to a
    clean specific ("Seasonal tasting menus") and the hero
    headline used it, bypassing the long-offer clamp above
    which only judged the extracted product. A single
    confirmed offer item that is itself a long phrase
    (>42 chars / >6 words) headlines with the sector
    phrase; the specific product still carries the caption
    fact. A short specific item in a list is untouched. */
 const sectorPhrase=SECTOR_HEADLINES[suggestedSectorPack(fields)];
 const longOfferPhrase=products.length===1
  &&(products[0]!.length>42||products[0]!.split(/\s+/).length>6);
 const heroHeadline=longOfferPhrase&&sectorPhrase
  ?sectorPhrase:undefined;
 const audienceRaw=confirmed.find(f=>f.fieldKey==="audience.primary")?.value;
 // Website quote never enters copy, even if previously confirmed.
 const audienceClean=audienceRaw?sanitizeAudienceValue(suppressPriceFragments(stripTestShaLabel(audienceRaw),null)):undefined;
 const audience=audienceClean?(repairForeignNameCopy(audienceClean,brand,undefined,{allowlist:identityAllowlist}).value):undefined;
 if(!product)return[];
 /* Specificity (2026-12-21 shadow): confirmed location + evidenced
    price (channel+date in identity.offers) enter drafts; Suggested/
    unconfirmed never does. OLD PATH DISABLED: generic copy with no
    location/price/service specifics. */
 const geographyRaw=confirmed.find(f=>f.fieldKey==="identity.geography")?.value;
 const geographyClean=geographyRaw?normalizeTownName(suppressPriceFragments(stripTestShaLabel(geographyRaw),null)).replace(/, Malta$/,""):undefined;
 const geography=geographyClean&&!foreignName(geographyClean)?geographyClean:undefined; // geography never repairs into a different town
 // Multi-location typed geography ("Across Malta") reads as-is.
 const where=geography?(/^(?:across|throughout)\s/i.test(geography)?` ${geography.charAt(0).toLowerCase()+geography.slice(1)}`:` in ${geography}`):"";
 // Draft-writer fix (shadow 9/9): confirmed offer PHRASE enters copy,
 // price only channel+date provenance, listing isolated. OLD PATH
 // DISABLED 2026-12-21: price-token-only regex dropped typed residual
 // offers ("initial consultation €50") with no parenthetical.
 const offerCopy=confirmedOfferCopy(confirmed.find(f=>f.fieldKey==="identity.offers")?.value??"",{allowListing:suggestedSectorPack(fields)==="real-estate",expectedCurrency,pack:demoPack,brandName:brand});
 const offerCtx=priceContext(offerCopy.phrase);
 // Whole-caption price preflight (fresh 5d3e78, widened 1df7f11):
 // suppress foreign/garble price fragments in the offer phrase,
 // keeping the phrase and any bound expected-currency price. The
 // uniform finish() pass below re-checks the composed draft.
 // OLD PATH DISABLED: composedGarble gate + cleanPriceClause
 // stripped EVERY price (incl. legit EUR) whenever any fragment
 // was foreign, and only on this one phrase.
 const offerPhraseRaw=offerCopy.phrase;
 // Offer garble/repetition gate (proof 8311d8a LivingWell):
 // descriptor-glued offer repairs, truncated offer drops whole,
 // and an offer that merely repeats the product already leading
 // the caption is deduped (price remainder kept, repetition cut).
 // OLD PATH DISABLED 2026-12-23: exact-equality dedupe only, so
 // "Gym memberships … Also: Gym memberships and trainin" saved.
 const offerRepaired=repairGarbleText(cleanCopy(stripTestShaLabel(offerPhraseRaw)),identityAllowlist);
 /* Subset dedupe (fixloop3, proof8311 regression): the expertise
    product "Gym memberships and classes" made the offer "Gym
    memberships" a SUBSET of the caption lead, and an offer equal
    to a later specific item repeated in the carousel list. Any
    offer segment already carried by product/products/specific
    drops; a priced subset keeps only its price ("Offer: EUR 30"),
    never the repeated name. OLD PATH DISABLED: dedupe only when
    the offer equalled or started with the raw product. */
 const offerDeduped=(()=>{if(!offerRepaired)return offerRepaired;
  const norm=(v:string)=>` ${v.toLowerCase().replace(/[^a-z0-9]+/g," ").trim()} `;
  const carried=[rawProduct,product,...products,...specific]
   .filter((v):v is string=>Boolean(v)).map(norm);
  if(!carried.length)return offerRepaired;
  const priceRe=/(?:from\s+)?(?:EUR|€|GBP|£|USD|\$)\s?[\d,]+(?:\.\d{2})?/gi;
  const prices=offerRepaired.match(priceRe)??[];
  if(prices.length>1)return offerRepaired; // price list: keep order
  const price=prices[0]?.trim()??"";
  const namePart=offerRepaired.replace(priceRe,"")
   .replace(/[\s—–:,-]+$/,"").trim();
  const segments=namePart.split(/,\s+|\s+and\s+/i)
   .map(s=>s.replace(/^[\s—–:,-]+|[\s—–:,-]+$/g,"").trim()).filter(Boolean);
  if(!segments.length)return offerRepaired;
  const kept=segments.filter(s=>!carried.some(c=>c.includes(norm(s))));
  if(kept.length===segments.length)return offerRepaired;
  // Price-only remainder rides a generic lead: a bare "EUR 30"
  // clause is suppressed downstream as price garble.
  if(!kept.length)return price?`Prices from ${price.replace(/^from\s+/i,"")}`:"";
  return `${kept.join(", ")}${price?` — ${price}`:""}`;})();
 const offerRepairedForeign=repairForeignNameCopy(offerDeduped,brand,undefined,{allowlist:identityAllowlist}).value??"";
 const offerPhraseClean=!garbleFree(offerRepairedForeign)?"":offerRepairedForeign;
 const offerPhrase=offerPhraseClean&&offerPhraseClean.toLowerCase()!==String(rawProduct).toLowerCase()
  ?(pricedOfferCompatible(offerCopy.phrase,String(rawProduct??""),suggestedSectorPack(fields))
    ?` ${offerPhraseClean.charAt(0).toUpperCase()+offerPhraseClean.slice(1)}.`
    :` ${offerCtx==="dining"?"Dining":offerCtx==="stay"?"Stay":"Also"}: ${offerPhraseClean}.`):"";
 const price="";
 const offerReceipt=offerCopy.receipt?` Receipt: confirmed offer (${offerCopy.receipt}).`:"";
 /* Sector CTA (proof a879 wrong CTA): suggested pack counts —
    confirmed-only pack missing sent hotels/real-estate/fitness to
    "Book a table". OLD PATH DISABLED: confirmed pack only. */
 const ctaPack=suggestedSectorPack(fields);
 const CTA_BY_PACK:Record<string,[string,string,string]>={clinics:["Book an appointment","Ask a question","Save this guide"],"salons-spas":["Book an appointment","Ask a question","Save this guide"],"hotels-experiences":["Check availability","Plan your stay","Save this guide"],hospitality:["Book a table","See the menu","Save this guide"],"real-estate":["Book a viewing","Ask about homes","Save this guide"],"fitness-coaching":["Start training","Ask about classes","Save this guide"]};
 const ctas=CTA_BY_PACK[ctaPack]??["Talk to our team","Start here","Save this guide"];
 const specificCta=ctas[0];
 const preset=(id:StylePresetId)=>STYLE_PRESETS.find(s=>s.id===id)!;
 const service=serviceFraming(confirmed,products);
 // Uniform generation gate (fresh 1df7f11): every draft, every
 // copy surface, same suppression — admission can no longer see
 // garble in drafts 2-3 that draft 1 escaped (or vice versa).
 // Clause-level garble suppression (extra batch): foreign-price
 // suppression alone let same-currency price-list / caps / ellipsis
 // clauses ride into captions diluted by clean words. Every draft,
 // every surface, same clause gate; an emptied headline falls back
 // to a clean sector/brand line, never garble. OLD PATH DISABLED:
 // cleanCopy (foreign fragments) only.
 // TEST label stripped on every composed surface too, not only
 // inputs (fresh7457r2 strip leak). OLD PATH DISABLED: cleanCopy
 // (price fragments) only on composed drafts.
 const cleanDraft=(text:string)=>{const base=suppressGarbleClauses(cleanCopy(stripSampleCredits(stripTestShaLabel(text))),expectedCurrency);
  const fix=repairForeignNameCopy(base,brand,undefined,{allowlist:identityAllowlist});
  return fix.value??"";};
 /* Public contact reuse (loop24 Slice E): a confirmed
    public contact (website/Places/owner-confirmed public)
    rides draft 1's CTA + caption under the sector verb,
    source labelled in why (never in publishable copy).
    Suggested/private/IBAN/placeholder/malformed contact
    yields null here and the generic sector CTA stays.
    OLD PATH DISABLED: generic CTA only, confirmed contact
    never reached any draft. */
 const contactCta=publicContactCta(
  fields.filter(f=>!brandId||!f.brandId||f.brandId===brandId),
  ctas[0],brandId);
 const finish=(posts:FreePost[]):FreePost[]=>posts.map((p,index)=>{
  const headline=cleanDraft(p.headline),why=cleanDraft(p.why),cta=cleanDraft(p.cta);
  // Exact repeated caption sentence drops (fixloop3 safety net
  // behind the offer-segment dedupe above).
  const seenSentences=new Set<string>();
  const caption=cleanDraft(p.caption).split(/(?<=[.!?])\s+/)
   .filter(s=>{const k=s.toLowerCase().replace(/[^a-z0-9]+/g," ").trim();
    if(!k||seenSentences.has(k))return false;seenSentences.add(k);return true;})
   .join(" ");
  // Last gate: a foreign proper name on any surface falls back to
  // a clean brand line, never ships (fresh7457r2).
  const baseCaption=caption&&!foreignName(caption)?caption:`${product} at ${brand}${where}.`;
  const baseWhy=why&&!foreignName(why)?why:`Built only on what you confirmed for ${brand}.`;
  const withContact=index===0&&contactCta;
  return {...p,
   headline:headline&&!foreignName(headline)?headline:clampHeadline(`Start with ${brand}`,fields,brand),
   caption:withContact&&!baseCaption.includes(contactCta.value)
    ?`${baseCaption.replace(/\s+$/,"")} ${contactCta.captionLine}`:baseCaption,
   why:withContact?`${baseWhy} Contact source: ${contactCta.receipt}.`:baseWhy,
   cta:withContact?contactCta.cta:cta&&!foreignName(cta)?cta:"Talk to our team"};});
 if(service){
  // Sentence-case whole phrase: first-char-only shipped
  // "personal Training" (fresh 9ce0d50). Acronyms/towns kept.
  const lower=sentenceCasePhrase(product,[brand,where]);
  return finish([
   {template:"tip-of-day",label:service.labels[0],format:"post",day:"Day 1 · Post",
    headline:clampHeadline(`${product}${where}: what ${service.noun} need to know`,fields,brand),
    caption:`${product} at ${brand}${where}.${offerPhrase} Practical guidance for ${service.noun}.`,
    why:`Leads with your confirmed expertise in ${lower}${audience?` for ${sentenceCasePhrase(audience,[brand,where])}`:""} — useful insight first, no invented claims.${offerReceipt}`,
    cta:ctas[0],styleId:"clean",palette:preset("clean").palette},
   {template:"question-hook",label:service.labels[1],format:"post",day:"Day 3 · Post",
    headline:clampHeadline(`New to ${brand}? Start here`,fields,brand),
    caption:`Start with ${product} at ${brand}${where} — what it covers and who it helps.${offerPhrase}`,
    why:`Welcomes newcomers${audience?` (${sentenceCasePhrase(audience,[brand,where])})`:""} with the clearest first step: ${product}.`,
    cta:ctas[1],styleId:"playful",palette:preset("playful").palette},
   {template:"checklist-carousel",label:service.labels[2],format:"carousel",day:"Day 5 · Carousel",
    headline:clampHeadline(`Your guide to ${lower}${where}`,fields,brand),
    caption:(specific.length>=2?`A swipeable guide from ${brand}: ${specific.slice(0,3).join(", ")}.`:`A swipeable guide to ${lower} from ${brand}.`)+offerPhrase,
    why:`A save-worthy guide built only on what you confirmed (${products.slice(0,3).join(", ")}) — easy to share with ${service.noun}.`,
    cta:ctas[2],styleId:"bold",palette:preset("bold").palette},
  ]);
 }
 return finish([
  {template:"hero-dish",label:"Hero product",format:"post",day:"Day 1 · Post",
   headline:heroHeadline??clampHeadline(`${product}${where} at ${brand}`,fields,brand),
   caption:`${product} at ${brand}${where}.${offerPhrase}${audience?` For ${audience}.`:""}`,
   why:`Leads with your confirmed offer${audience?` for ${sentenceCasePhrase(audience,[brand,where])}`:""} — one clear reason to visit, no invented claims.${offerReceipt}`,
   cta:ctas[0],styleId:"clean",palette:preset("clean").palette},
  {template:"first-time",label:"First time here",format:"post",day:"Day 3 · Post",
   headline:clampHeadline(`First time at ${brand}?`,fields,brand),
   caption:`Start with ${product} at ${brand}${where}.${offerPhrase}`,
   why:`Welcomes first-timers${audience?` (${sentenceCasePhrase(audience,[brand,where])})`:""} with the easiest first choice: ${product}.`,
   cta:ctas[1],styleId:"playful",palette:preset("playful").palette},
  {template:"menu-tour",label:"Tour",format:"carousel",day:"Day 5 · Carousel",
   headline:clampHeadline(`A tour of ${brand}`,fields,brand),
   caption:(specific.length>=2?`Three picks at ${brand}: ${specific.slice(0,3).join(", ")}.`:`A first look at ${brand}, starting with ${product}.`)+offerPhrase,
   why:products.length>=3
     ?`A swipeable tour of your confirmed range (${products.slice(0,3).join(", ")}) — save-worthy and easy to share.`
     :`A swipeable first look built only on what you confirmed, starting with ${product}.`,
   cta:ctas[2],styleId:"bold",palette:preset("bold").palette},
 ]);
}
/** Post-specific Change-design / Replace-image deep link into Template
 *  Studio. Every card carries its own template, headline, caption and CTA,
 *  so Studio never opens on the same generic design for all three posts. */
export function changeDesignHref(brandId:string,post:FreePost,options?:{replaceImage?:boolean}):string{
 const params=new URLSearchParams({
  brand:brandId,
  create:manualDraftFormat(post.format),
  template:post.template,
  headline:post.headline,
  caption:post.caption,
  cta:post.cta,
  style:post.styleId,
 });
 if(options?.replaceImage)params.set("replace","1");
 return `/content?${params.toString()}#template-studio`;
}
/** Junk suggestion values (filter answers, nav/CTA labels) must never
 *  become a tappable offer/audience option: "Yes" is not an offer. */
export function cleanSuggestionValue(value:string|undefined):string|undefined{
 if(!value)return undefined;
 // Bracket/parenthetical residue (fix-loop9 A.1): bracketed
 // nonsense is residual on the UI surface too — tag stripping
 // below must never launder "<Wibble>"/"[Wibble]" into a clean
 // tappable suggestion.
 if(hasBracketResidue("",value))return undefined;
 // Conjunction fragment edge (fix-loop11 A): "and dental
 // implants" / "dental implants and" / doubled conjunctions
 // are truncated list fragments — never clean/tappable on
 // the UI surface, parity with domain fragment/junk/split.
 // OLD PATH DISABLED: edge conjunctions cleaned into a
 // tappable suggestion.
 if(hasConjunctionFragmentEdge(value))return undefined;
 // Split-junk parity (fix-loop13 A): a pack service beside a
 // lone nonsense token ("hot yoga and junkword", "pilates &
 // junkword") is never clean/tappable on the UI surface,
 // parity with domain clean/junk/fragment surfaces. Canonical
 // &-phrases ("fish & chips", "bed & breakfast") stay whole.
 if(hasCanonicalSplitJunk(value,isCommonVocabularyWord))return undefined;
 const junk=/^(?:related (?:products?|services?|items?)|you may also like|customers also (?:bought|viewed)|recently viewed|best sellers?|featured products?|shop by category|product categories|category|categories|in malta|malta|in gozo|gozo|home page|landing page|web page|website|web site|page|pages|heading|headings|title|subtitle|description|details|overview|summary|introduction|welcome|yes|no|true|false|home|contact(?: us)?|about(?: us)?|menu|search|log ?in|sign ?in|book now|learn more|read more|faq|privacy(?: policy)?|terms(?: and conditions)?|cookies?|cart|checkout|wishlist|account|services people book|products people buy|experiences people (?:join|book)|not known yet|to be confirmed|unknown|n\/a|not applicable|logo|site logo|brand logo|header|footer|navigation|nav|main menu|skip to content|back to top|follow us|subscribe|newsletter|share|print|download|brochure|view all|see all|show all|load more|our (?:story|team|services|products)|who we are|what we do|get in touch|find us|opening hours|identity\.[a-z-]+|audience\.[a-z-]+|voice\.[a-z-]+|[a-z]+(?:-[a-z]+)+)$/i;
 value=value.replace(/\b(?:WebSite|WebPage|Organization|LocalBusiness|schema\.org)\b/gi," ").replace(/<[^>]+>/g," ").replace(/&(?:amp|#0?38);/gi,"&").replace(/&(?:quot|#0?34);/gi,'"').replace(/&(?:apos|#0?39);/gi,"'").replace(/&nbsp;/gi," ")
  .replace(/\*+/g," ").replace(/[\u0000-\u001f\u007f\ufffd\u200b-\u200f\ufeff]/g," ")
  .replace(/\b(?:identity|audience|voice|boundaries|positioning|content|goals?)\.[a-z][a-z-]*\b/gi," ").replace(/\s+/g," ");
 // Garbled scraped values never become tappable options: nav pipe
 // dumps, mojibake, entity remnants, long concatenated tokens.
 if((value.match(/\|/g)??[]).length>=2||/[Ãâ][\u0080-\u00bf€]/.test(value)||/&[a-z]+;|&#\d+;/.test(value))return undefined;
 if(value.split(/\s+/).some(w=>w.length>28))return undefined;
 // Sentence-like / spliced / caps-dump suggestions are not tappable options:
 // owner taps a clean pack option instead (run-21 garbled first offers).
 const words=value.split(/\s+/).filter(Boolean);
 if(/\bwhat\s+(?:Our|We|In order)\b|\bfull equipped\b|\bin order to obtain\b/i.test(value))return undefined;
 if(words.length>=4&&words.filter(w=>/^[A-Z]{3,}$/.test(w)).length/words.length>0.6)return undefined;
 if(/(?:^|\s)[-*\u2022]\s/.test(value))return undefined;

 // Shadow-core: address/phone/hours/nav concatenation is never a
 // tappable offer (David Muscat/Adelphi/Tartarun fresh-proof junk).
 const concatSignals=[/\b\d{1,4}\s+[A-Z][a-z]+(?:\s+[A-Z][a-z]+)?\s+(?:Street|Road|Avenue|Triq)\b/,/(?:\+\d{3}[\s-]?\d{4}[\s-]?\d{4}|\b\d{4}\s?\d{4}\b)/,/\b(?:closed on|opening hours|lunch only|monday|tuesday|wednesday|thursday|friday|saturday|sunday)\b/i,/\bheadings?:/i,/\b(?:services offered|where to find us|contact info|choose a room|stay at|dine here|get directions)\b/i]
  .filter(re=>re.test(value)).length;
 if(concatSignals>=2)return undefined;
 // Hyphenated canonical service term ("buy-to-let",
 // "off-plan", "take-away", "micro-needling") is a service
 // name, never slug junk (fix-loop11 A).
 const junkPart=(part:string)=>junk.test(part)&&!hasCanonicalServiceTerm(part);
 const kept=value.split(/[,;]/).map(part=>part.trim()).filter(part=>part&&!junkPart(part));
 const cleaned=kept.join(", ").trim();
 return cleaned&&!junkPart(cleaned)?cleaned:undefined;
}
/** Tappable ask-later options only: long sentence/list values stay
 * displayable in cards but never become a one-tap confirmation. */
export function isTappableSuggestion(value:string|undefined):boolean{
 const cleaned=cleanSuggestionValue(value); if(!cleaned)return false;
 if(cleaned.split(/\s+/).filter(Boolean).length>14)return false;
 const parts=cleaned.split(/[,;]/).map(x=>x.trim()).filter(Boolean);
 if(parts.length>5)return false;
 if(parts.length>=4&&parts.every(x=>x.split(/\s+/).length<=2)&&/\b(?:home|about|services|gallery|contact|blog|faq|reviews|menu|book|pricing)\b/i.test(cleaned))return false;
 return true;
}
export interface YesRightStep{label:string;value:string;confirmed:boolean;fieldKey:string;section:string;version?:number;
 /** Wired through /api/brain to the server confirmation gateway.
     Candidate ID/revision are server-derived from the stored
     Suggested value + version (never client-minted); the channel
     tells the gateway this was a generic Yes tap vs a residual
     answer vs owner-typed manual text. */
 confirmationChannel?:"generic"|"bulk"|"residual"|"manual"|"ask"|"legacy"|"explicit-approval";
 explicitApproval?:boolean}
/** Server may store a transformed value (price provenance stamp,
    split service component, labelled owner-approved claim, union
    merge): exact-equality ack falsely reported "still needs
    review". Match exact, or containment either way after
    normalisation, never a merely similar value. */
export function confirmedStepMatches(storedValue:string,stepValue:string):boolean{
 const norm=(v:string)=>v.toLowerCase().replace(/[^a-z0-9]+/g," ").trim();
 const stored=norm(storedValue),step=norm(stepValue);
 if(!stored||!step)return false;
 return stored===step||stored.includes(step)||step.includes(stored);
}
/** Ask-only / low-confidence ask-owner receipt: the field is a
    named residual question, never a Yes-confirmable Suggested
    value (QA blocker 1, UI half). Future/mention/discontinued
    wording in an unconfirmed offer value likewise gets no Yes. */
export function askOnlyOfferField(f:BrainFieldLike):boolean{
 if(f.state==="confirmed")return false;
 const quote=f.evidenceQuote??"";
 if(/ask-owner/i.test(quote)&&!/\bE[34] Suggested\b/.test(quote))return true;
 if(f.confidence==="low"&&/evidence-first: ask/i.test(quote))return true;
 // Shape gate: qualifier/PII/sentence-like offer values get no
 // Yes tap; they are Ask residual material for the owner to pick
 // a clean noun phrase from.
 return dangerousText(f.value)||qualifierShape(f.value)
  ||piiShapePresent(f.value)||!cleanServiceValue(f.value);
}
export function yesRightSteps(fields:Array<BrainFieldLike>,context?:SectorSuggestionContext):YesRightStep[]{
 // Exact fields only: audience.motivations (why-choose copy) must never
 // be relabelled Audience when audience.primary is missing (Vallettina).
 const placeholder=/\b(?:to be confirmed|not yet confirmed|not known yet|primary audience to be confirmed)\b/i;
 const pick=(keys:string[],label:string,section:string)=>{
  const pack=suggestedSectorPack(fields,context);
  // Evidence excludes the offer suggestion itself everywhere.
  const evidence=evidenceExcludingOfferSuggestion((label==="Offer"?offerEvidenceFields(fields,pack,context?.brandName??""):fields).filter(x=>!keys.includes(x.fieldKey)),`${context?.brandName??""} ${context?.websiteUrl??""}`,pack,context?.brandName??"");
  const f=keys.map(k=>fields.find(x=>x.fieldKey===k&&cleanSuggestionValue(x.value)&&x.state!=="stale"&&!placeholder.test(x.value)
   &&!(label==="Offer"&&askOnlyOfferField(x))
   &&!(label==="Offer"&&x.state!=="confirmed"&&isContaminatedOfferSuggestion(x.value,pack))
   // Generic range/offerings/label never closes Offer, even
   // if previously confirmed (fix-loop3 QA A.4).
   &&!(label==="Offer"&&!specificServiceNames(x.value,pack,context?.brandName??"").length)
   // Quality gate: junk (generic nav, unevidenced café/brunch/bakery,
   // scraped audience verb-phrase, not-stated) is never Yes-confirmable.
   &&!(label==="Audience"&&!sanitizeAudienceValue(x.value))
   &&!(x.state!=="confirmed"&&isJunkSuggestion(x.value,{pack,evidence,brandName:context?.brandName,service:label==="Offer"})))).find(Boolean);
  return f?{label,value:cleanSuggestionValue(f.value)!,confirmed:f.state==="confirmed",fieldKey:f.fieldKey,section:f.section??section,confirmationChannel:"generic" as const,...(f.version?{version:f.version}:{})}:null;
 };
 const audience=pick(["audience.primary"],"Audience","audience")
  ?? {label:"Audience",value:"Not known yet — add who you serve before confirming.",confirmed:false,fieldKey:"audience.primary",section:"audience"};
 const offer=pick(["identity.products-services","offerings.products","identity.offerings"],"Offer","identity")
  // Generic/template/fragment service value present: residual
  // asks the specific question; identity cluster must not
  // YesRight-close it (fix-loop5 A.1).
  // Bracket/junk service value is not cleanSuggestionValue,
  // but it is still a present residual service value: the
  // identity cluster must not YesRight-close it (fix-loop9 A.1).
  ?? (fields.some(x=>/^(?:identity\.products-services|offerings\.products|identity\.offerings)$/.test(x.fieldKey)&&x.value.trim()&&x.state!=="stale"&&!specificServiceNames(x.value,suggestedSectorPack(fields,context),context?.brandName??"").length)?null:(()=>{const pack=suggestedSectorPack(fields,context);
    const evidence=evidenceExcludingOfferSuggestion(offerEvidenceFields(fields,pack,context?.brandName??""),`${context?.brandName??""} ${context?.websiteUrl??""}`,pack,context?.brandName??"");
    const cluster=primaryOfferCluster(pack,evidence,context?.brandName??"");
    return cluster?{label:"Offer",value:cluster.label,confirmed:false,fieldKey:"identity.products-services",section:"identity"}:null;})());
 // cleanSuggestionValue already rejects concat junk; a long evidenced
 // service list is a valid offer step even if not a short tappable chip.
 return [audience,offer].filter(Boolean) as YesRightStep[];
}
/** Offer tap companion (permanent regression): the 3-tap Offer Yes
 *  also confirms a priced Suggested identity.offers (channel+date
 *  provenance, either format) so price reaches freePosts in 3 taps —
 *  no extra residual tap. OLD PATH DISABLED: Offer tap confirmed
 *  products-services only, priced offer stayed Suggested forever.
 *  Listing prices and junk/not-stated never ride along. */
export function pricedOfferCompanion(fields:Array<BrainFieldLike>,context?:SectorSuggestionContext):YesRightStep|undefined{
 const f=fields.find(x=>x.fieldKey==="identity.offers"&&x.state!=="stale"&&x.state!=="confirmed"&&x.value.trim());
 if(!f||dangerousText(f.value)||qualifierShape(f.value)||piiShapePresent(f.value)||!hasProvenancedPrice(f.value)||isJunkSuggestion(f.value,{pack:suggestedSectorPack(fields,context),brandName:context?.brandName,service:true,evidence:evidenceExcludingOfferSuggestion(offerEvidenceFields(fields,suggestedSectorPack(fields,context),context?.brandName??""),`${context?.brandName??""} ${context?.websiteUrl??""}`,suggestedSectorPack(fields,context),context?.brandName??"")})||isNotStatedPhrase(f.value))return undefined;
 // Price-subject pairing (Grand Hotel Gozo): a set-menu price never
 // companion-confirms on a rooms tap; it stays Suggested residual.
 const product=fields.find(x=>/identity\.(products-services|offerings)/.test(x.fieldKey)&&x.state!=="stale")?.value??"";
 if(!pricedOfferCompatible(f.value,product,suggestedSectorPack(fields,context)))return undefined;
 if(/\b(?:penthouse|apartment|villa|maisonette|listing|for sale|bedroom)\b/i.test(f.value))return undefined;
 return {label:"Offer",value:normalizePriceProvenance(f.value.trim()),confirmed:false,fieldKey:"identity.offers",section:f.section??"identity",confirmationChannel:"residual",explicitApproval:true,...(f.version?{version:f.version}:{})};
}
/** Fields with locally-confirmed Yes steps applied, so the first-week
 *  cards and the confirm gate update immediately after a successful Yes
 *  even while the parent's field list is still the pre-confirm snapshot. */
export function withConfirmedSteps<T extends BrainFieldLike>(fields:Array<T>,confirmedKeys:ReadonlySet<string>):Array<T>{
 if(!confirmedKeys.size)return fields;
 return fields.map(f=>confirmedKeys.has(f.fieldKey)?{...f,state:"confirmed"}:f);
}
/** Save every post concurrently (one render each) instead of serially:
 *  save-all latency is the slowest single save, not the sum of three. */
export async function saveAllInParallel<T,R>(items:readonly T[],save:(item:T)=>Promise<R>):Promise<Array<PromiseSettledResult<R>>>{
 return Promise.allSettled(items.map(item=>save(item)));
}
/** Sequential save-all (fresh 632279a save unconfirmed 0/3):
    3 parallel renders on the free API instance contended for CPU,
    every attempt timed out unconfirmed and retries re-rendered.
    One at a time: each save confirms inside its budget; total is
    bounded by the render deadline per draft.
    OLD PATH DISABLED: saveAllInParallel in setup save-all. */
export async function saveAllSequential<T,R>(items:readonly T[],save:(item:T)=>Promise<R>):Promise<Array<PromiseSettledResult<R>>>{
 const results:Array<PromiseSettledResult<R>>=[];
 for(const item of items){
  try{results.push({status:"fulfilled",value:await save(item)});}
  catch(reason){results.push({status:"rejected",reason});}
 }
 return results;
}

/** One targeted residual question when audience evidence is missing or
 *  borderline-rejected (Phoenicia "discerning travellers"): tap options
 *  are suggestions only — nothing is audience until the owner taps one,
 *  which owner-confirms that exact wording. Sector-aware, max 3. */
/** Audience options per sector pack: every tappable sector has its own
 *  pack, so a confirmed/suggested sector never inherits another
 *  sector's audience (MAPFRE insurer got media readers). */
export const AUDIENCE_PACKS:Record<string,string[]> = {
 "generic":["People nearby","Visitors to the area","Families","Everyone in our community"],
 "ai-technology":["Businesses and teams","Founders and operators","Developers and technical leaders"],
 "umrah-religious-travel":["Families planning Umrah","First-time pilgrims","Groups and community travellers"],
 "motorcycles":["Riders","New riders choosing a first bike","Owners planning servicing"],
 "ias-upsc-education":["UPSC aspirants","Students and repeaters","Parents supporting aspirants"],
 "hospitality":["Local diners","Families and groups","Food lovers celebrating"],
 "fashion-retail":["Local shoppers","Gift buyers","Visitors shopping locally"],
 "clinics":["Local patients","Families","Professionals nearby"],
 "real-estate":["Buyers and sellers","Landlords and tenants","Families moving home"],
 "salons-spas":["Local clients","Regulars booking ahead","New clients trying us first"],
 "hotels-experiences":["Couples and leisure travellers","Business travellers","Families visiting the area"],
 "fitness-coaching":["Local clients","Beginners getting started","Regular members"],
 "home-services":["Homeowners","Landlords and property managers","Local businesses"],
 "education":["Adult learners","Students","Parents choosing for their children"],
 "professional-services":["Businesses and finance leaders","Founders and directors","Local companies"],
 "banking-finance":["Personal banking customers","Families","Local businesses"],
 "construction-property":["Homebuyers","Property investors","Local businesses"],
 "logistics-freight":["Businesses that ship goods","Importers and exporters","Local companies"],
 "energy-utilities":["Households","Local businesses","Homeowners saving energy"],
 "media-publishing":["Local readers","Business readers","Sports and community readers"],
 "sports":["Fans and supporters","Players and clubs","Families and young players"],
 "telecom":["Households","Local businesses","Mobile and broadband customers"],
 "ngo-charity":["Supporters and donors","Volunteers","People we support"],
 "arts-culture":["Culture lovers","Families and school groups","Visitors to the area"],
 "capital-markets":["Investors and listed companies","Businesses raising capital","Finance professionals"],
 "development-bank":["SMEs and startups","Businesses investing to grow","Local companies"],
 "public-transport":["Daily commuters","Residents and visitors","Drivers and road users"],
 "public-safety":["Residents and families","Local community members","Businesses and visitors"],
 "financial-regulation":["Consumers using financial services","Licensed firms and professionals","Local businesses"],
 "planning-authority":["Residents and applicants","Architects and developers","Local community members"],
 "taxi-cab":["Airport travellers","Residents and visitors","Families and groups"],
 "science-research":["Researchers and innovators","Students and educators","Businesses and community"],
 "hospice-care":["Patients and families","Carers","Supporters and volunteers"],
 "central-bank":["Households and businesses","Finance professionals","Local community members"],
 "government-public-service":["Residents and families","Local businesses","Community members"],
};
export const OFFER_PACKS:Record<string,string[]> = {
 // Identity cluster options standalone (gaps3): physio and barber
 // are their own first taps, never dental/nails by pack order.
 // OLD PATH DISABLED: clinics had no physio option; salons combined
 // "Nails, barbering and grooming" (first word won for barbers).
 "clinics":["Clinic appointments and health checks","Physiotherapy and rehabilitation","Dental treatments","Aesthetic treatments"],
 "hotels-experiences":["Hotel stays and rooms","Tours and visitor experiences","Spa and leisure breaks"],
 "hospitality":["Restaurant dining and menus","Café, brunch and bakery","Private events and group bookings","Set menus and specials"],
 "real-estate":["Property sales","Rentals and lettings","Valuations and property management"],
 "salons-spas":["Hair and beauty treatments","Barbering and grooming","Spa and massage treatments","Nails and manicures"],
 "fitness-coaching":["Gym memberships and classes","Personal training","Pilates and yoga classes"],
};

/** Hair/beauty offer leakage: extracted offer from a salon template
 *  must never be first tap for hotel/restaurant/real-estate/clinic
 *  (PR354 proof 4/5). Salon/spa and aesthetic clinic may keep it. */
/** Scraped nav/shop/address junk is never an offer (restaurant fresh
 *  proof: collections/gifting/hours/address fragments as Offer). */
export function isJunkOfferSuggestion(value:string):boolean{
 if(isTaglineOrNavJunk(value))return true;
 return /\b(?:collections?|gifting|gift cards?|vouchers?|our collection|shop now|(?<!late )(?<!late-)(?<!early )(?<!early-)checkout|cart|wishlist|opening hours|closed on|get directions|online booking|book a table online|reserve online|what they say|testimonials?|reviews?|follow us|newsletter|subscribe|privacy|terms|cookies?|login|sign in|register|address:|find us|where to find|contact info|headings?:|festive menus?|christmas|new year|valentine)\b/i.test(value)
  || /(?:\+\d{3}[\s-]?\d{4}[\s-]?\d{4}|\b\d{1,4}\s+[A-Z][a-z]+(?:\s+[A-Z][a-z]+)?\s+(?:Street|Road|Avenue|Triq)\b)/.test(value)
  ;
}
export function isContaminatedOfferSuggestion(value:string,pack:string):boolean{
 if(isJunkOfferSuggestion(value)||unsafeOfferText(value,pack))return true;
 if(/\b(?:website|webpage|schema|home page|read more|learn more|click here|book now|contact us|opening hours|related products?|related services?|you may also like|recently viewed|featured products?)\b/i.test(value))return true;
 const cross:Array<[RegExp,string[]]>=[
  [/\b(?:hair (?:removal|treatments?|styling|colour|color)|manicures?|pedicures?|nail (?:treatments?|salon|bar)|blow[- ]?dry|waxing|beauty treatments?)\b/i,["salons-spas"]],
  [/\b(?:dental|dentist|implants?|teeth whitening|orthodont)\b/i,["clinics"]],
  [/\b(?:hotel stays?|rooms? and suites?|accommodation)\b/i,["hotels-experiences"]],
  [/\b(?:restaurant dining|menus?|chef|brunch)\b/i,["hospitality","hotels-experiences"]],
  [/\b(?:property sales|lettings?|valuations?)\b/i,["real-estate"]],
  [/\b(?:gym membership|personal training|pilates|yoga classes)\b/i,["fitness-coaching","salons-spas"]],
  [/\b(?:car (?:sales|hire|rental|servicing|repairs?)|vehicle (?:sales|hire)|test drives?|motorcycles?)\b/i,[]],
  [/\b(?:hotel stays?|check-in|late check-out|concierge)\b/i,["hotels-experiences"]],
  [/\b(?:property (?:sales|management)|estate agency|home valuations?)\b/i,["real-estate"]],
  // Fresh concepts (fix-loop11 A) are sector-locked like
  // every canonical service: another sector's term never
  // becomes this pack's tappable offer.
  [/\b(?:root canal|dental hygiene|skin boosters?|microneedling)\b/i,["clinics"]],
  [/\b(?:airport (?:transfers?|shuttle)|late check[- ]?out|room service|concierge)\b/i,["hotels-experiences"]],
  [/\b(?:wood[- ]fired pizza|vegan|take[- ]?away|wine list)\b/i,["hospitality","hotels-experiences"]],
  [/\b(?:buy[- ]to[- ]let|off[- ]plan|penthouses?|commercial leasing)\b/i,["real-estate"]],
  [/\b(?:spray tan(?:ning)?|hot stone|hair extensions?)\b/i,["salons-spas"]],
  [/\b(?:reformer pilates|boxing|hiit|personal trainers?)\b/i,["fitness-coaching","salons-spas"]],
  // Novel/morphology terms (fix-loop12 A) sector-locked:
  // baggage storage never real-estate, sourdough pizza /
  // tape-in extensions never clinics, penthouse apartments
  // never hotels.
  [/\b(?:hygiene appointment|teeth[- ]cleaning|wisdom tooth removal|endodontic treatment|dental crowns?|skin[- ]boosters?|root[- ]canal therapy)\b/i,["clinics"]],
  [/\b(?:baggage[- ]storage|luggage storage|24[- ]hour reception|airport[- ]transfers?|late[- ]checkout)\b/i,["hotels-experiences"]],
  [/\b(?:wine (?:menu|lists?)|sourdough pizza|wood ?fired pizza|plant[- ]based options|takeaway meals)\b/i,["hospitality","hotels-experiences"]],
  [/\b(?:penthouse apartments?|penthouses?)\b/i,["real-estate"]],
  [/\b(?:tape[- ]in extensions|spray[- ]tans?)\b/i,["salons-spas"]],
  [/\b(?:yoga classes|spin classes|group classes|hiit workouts)\b/i,["fitness-coaching","salons-spas"]],
 ];
 if(cross.some(([re,ok])=>re.test(value)&&!ok.includes(pack)&&!(pack==="clinics"&&/aesthetic|laser|skin/i.test(value))))return true;
 /* Sector pack isolation, structural (fix-loop12 A): a
    value whose exact canonical service term belongs to
    another demo pack and to no term of this pack is
    contaminated, whatever the term — pack vocabulary is
    the isolation boundary, not a hand list that ages.
    Shared terms (massage, spa) pass via the own-pack
    check first. OLD PATH DISABLED: cross list only, so
    novel pack terms leaked into other packs' options. */
 const demoPacks=["clinics","hotels-experiences","hospitality","real-estate","salons-spas","fitness-coaching"];
 if(demoPacks.includes(pack)&&!hasCanonicalServiceTerm(value,pack)
  &&demoPacks.some(other=>other!==pack&&hasCanonicalServiceTerm(value,other)))return true;
 return false;
}
/** Sector-locked audience: hair/salon audience never first tap for a
 *  clinic/hotel/restaurant/real-estate brand (fresh-proof leak). */
export function isContaminatedAudienceSuggestion(value:string,pack:string):boolean{
 const salon=/\b(?:hair|salon|beauty|nails?|manicure|pedicure|barber|blow[- ]?dry|waxing)\b/i;
 if(salon.test(value)&&pack!=="salons-spas"&&!(pack==="clinics"&&/aesthetic|laser|skin/i.test(value)))return true;
 if(/\b(?:diners|foodies|restaurant guests?)\b/i.test(value)&&pack!=="hospitality")return true;
 if(/\b(?:hotel guests?|travellers|tourists|visitors and tourists|guests staying|staying with us)\b/i.test(value)&&pack!=="hotels-experiences")return true;
 if(/\b(?:home ?buyers|tenants|landlords)\b/i.test(value)&&pack!=="real-estate")return true;
 if(/\b(?:patients)\b/i.test(value)&&pack!=="clinics")return true;
 if(/\b(?:car (?:buyers?|owners?|drivers?)|motorists?|vehicle owners?)\b/i.test(value))return true;
 if(/\b(?:property (?:buyers?|sellers?|investors?)|home ?owners? selling)\b/i.test(value)&&pack!=="real-estate")return true;
 if(/\b(?:holidaymakers?|hotel guests?|guests staying|staying with us)\b/i.test(value)&&pack!=="hotels-experiences")return true;
 if(/\b(?:gym members?|fitness members?)\b/i.test(value)&&pack!=="fitness-coaching"&&pack!=="salons-spas")return true;
 return false;
}
/** Tone suggestion contamination: sector-flavoured tone copy from
 *  another demo sector (luxury-hotel tone on a salon, clinical tone
 *  on a restaurant) never becomes first tap. Generic tones pass. */
export function isContaminatedToneSuggestion(value:string,pack:string):boolean{
 const clusters:Array<[RegExp,string[]]>=[[/\b(?:luxury hotel|hotel|resort|concierge|five-star|stay with us)\b/i,["hotels-experiences"]],[/\b(?:clinical|medical|dental|patient)\b/i,["clinics"]],[/\b(?:property|estate agency|home-buying|lettings?)\b/i,["real-estate"]],[/\b(?:salon|hair|beauty|barber|nails?)\b/i,["salons-spas"]],[/\b(?:chef|culinary|dining|appetising|foodie)\b/i,["hospitality","hotels-experiences"]],[/\b(?:car|automotive|motorcycle|test drive|vehicle (?:sales|servicing|repairs?)|specification-led|models, ownership|ownership and servicing|servicing)\b/i,[]],[/\b(?:gym|fitness|workout|athletic)\b/i,["fitness-coaching","salons-spas"]]];
 return clusters.some(([re,ok])=>re.test(value)&&!ok.includes(pack));
}
export function audienceQuestionOptions(fields:Array<BrainFieldLike>,context?:SectorSuggestionContext):string[]{
 const pack=suggestedSectorPack(fields,context);
 // OLD PATH DISABLED 2026-12-21 (gaps3): demoCore included every
 // field, so an unconfirmed "Dental treatments"/café suggestion
 // evidenced a dental/café audience for physio/restaurant brands.
 const demoCore=evidenceExcludingOfferSuggestion(fields,`${context?.brandName??""} ${context?.websiteUrl??""}`,pack,context?.brandName??"");
 const cluster=primaryOfferCluster(pack,demoCore,context?.brandName??"")?.key;
 if(pack==="clinics"&&cluster==="physio")return ["Local physiotherapy patients","People recovering from injury","Active people and athletes"];
 if(pack==="clinics"&&cluster==="dental")return ["Local dental patients","Families","Patients considering implants or whitening"];
 if(pack==="clinics"&&cluster==="aesthetic")return ["Local aesthetics clients","Professionals nearby","Clients booking a first consultation"];
 if(pack==="hospitality"&&cluster==="cafe")return ["Local café regulars","Remote workers and students","Families and groups"];
 if(pack==="salons-spas"&&cluster==="barber")return ["Local barber clients","Regulars booking ahead","New clients trying us first"];
 if(pack==="real-estate"&&cluster==="lettings")return ["Landlords and tenants","Families moving home","Professionals relocating"];
 if(pack==="real-estate"&&cluster==="sales")return ["Buyers and sellers","Families moving home","Property investors"];
 if(pack==="fitness-coaching"&&/pilates|yoga/i.test(demoCore))return ["Beginners getting started","Regular class members","Local clients improving mobility"];
 if(pack==="hotels-experiences"&&/\b(resort|all[- ]inclusive|family|kids|children|spa resort)\b/i.test(demoCore))return ["Families visiting Malta","Couples and leisure travellers","Business travellers"];
 if(pack!=="generic"&&AUDIENCE_PACKS[pack])return AUDIENCE_PACKS[pack]!;
 const core=evidenceExcludingOfferSuggestion(fields.filter(f=>!/^audience\./.test(f.fieldKey)));
 const identity=fields.filter(f=>/identity\.(sector|category|subsector)/.test(f.fieldKey)).map(f=>f.value).join(" ");
 if(/\b(?:restaurants?|caf[eé]s?|bakery|bakeries|bistros?|dining|menus?)\b/i.test(core))
  return ["Local diners","Families and groups","Food lovers celebrating"];
 if(/\b(?:museum|heritage|attraction|exhibits?|historic sites?)\b/i.test(core))
  return ["Local visitors","Tourists and day visitors","Families and school groups"];
 if(/\b(?:ferries|ferry|boat tours?|cruises?)\b/i.test(core))
  return ["Day travellers","Families and groups","Visitors touring Malta"];
 if(/\b(?:telecom|mobile network|broadband|fibre)\b/i.test(core))
  return ["Households","Local businesses","Mobile and broadband customers"];
 if(/\b(?:hotels?|guest ?houses?|resorts?)\b/i.test(identity))
  return ["Couples and leisure travellers","Business travellers","Families visiting the area"];
 if(/\b(?:clinics?|dental|healthcare|medical|physiotherapy|patients?)\b/i.test(core))
  return ["Local patients","Families","Professionals nearby"];
 if(/\b(?:salons?|spas?|barbershops?|fitness|gyms?|pilates|personal training)\b/i.test(core))
  return ["Local clients","Beginners getting started","Regular members"];
 if(/\b(?:audit|tax|advisory|accounting|legal|law firm|professional services)\b/i.test(core))
  return ["Businesses and finance leaders","Founders and directors","Local companies"];
 if(/\b(?:schools?|colleges?|courses?|lessons?|tuition|learners?)\b/i.test(core))
  return ["Adult learners","Students","Parents choosing for their children"];
 if(/\b(?:real estate|estate agency|property|lettings?)\b/i.test(core))
  return ["Buyers and sellers","Landlords and tenants","Families moving home"];
 if(/\b(?:dive|diving|snorkel|tours?|experiences?)\b/i.test(core))
  return ["Beginners trying it first time","Certified enthusiasts","Visitors on holiday"];
 if(/\b(?:electricity|energy|utilities|power supply|water supply)\b/i.test(core))
  return ["Households","Local businesses","Homeowners saving energy"];
 if(/\b(?:newspaper|news|publishing|magazine|broadcast)\b/i.test(core))
  return ["Local readers","Business readers","Sports and community readers"];
 if(/\b(?:football|soccer|sports? club|athletics|stadium)\b/i.test(core))
  return ["Fans and supporters","Players and clubs","Families and young players"];
 if(/\b(?:bank|banking|insurance|mortgage)\b/i.test(core))
  return ["Personal banking customers","Families","Local businesses"];
 if(/\b(?:logistics|freight|shipping|warehousing|maritime)\b/i.test(core))
  return ["Businesses that ship goods","Importers and exporters","Local companies"];
 if(/\b(?:construction|contractor|property development)\b/i.test(core))
  return ["Homebuyers","Property investors","Local businesses"];
 if(/fashion-retail|\b(?:fashion|clothing|apparel|retail|boutique|leather goods)\b/i.test(core))
  return ["Local shoppers","Gift buyers","Visitors shopping locally"];
 if(/\b(?:ngo|charity|non-?profit|foundation|volunteering|fundraising|community organisation)\b/i.test(core))
  return ["Supporters and donors","Volunteers","People we support"];
 if(/\b(?:museum|art gallery|theatre|heritage|cultural|performing arts|exhibition)\b/i.test(core))
  return ["Culture lovers","Families and school groups","Visitors to the area"];
 return ["People nearby","Visitors to the area","Families","Everyone in our community"];
}
/** Apply owner-confirmed step values (incl. a tapped audience answer for
 *  a field that was missing) over the parent snapshot. */
export function withConfirmedStepValues<T extends BrainFieldLike>(fields:Array<T>,values:ReadonlyMap<string,string>):Array<T>{
 if(!values.size)return fields;
 const seen=new Set<string>();
 const next=fields.map(f=>{const v=values.get(f.fieldKey);if(v===undefined)return f;seen.add(f.fieldKey);return {...f,value:v,state:"confirmed"};});
 for(const [fieldKey,value] of values)if(!seen.has(fieldKey))
  next.push({fieldKey,value,state:"confirmed",section:fieldKey.startsWith("audience")?"audience":"identity"} as T);
 return next;
}

/** Ask-later questions: inference suggestions, owner tap confirms.
 *  Standard-extract contract: interpretive fields (category, audience,
 *  offer, tone, objective) are suggestions until tapped — present but
 *  unconfirmed still asks, with the suggestion as first option plus
 *  alternatives, so a wrong inference is one tap to correct, never
 *  auto-fact. Shown onboarding + later (Ask/Today/Brand). */
export const SECTOR_TAP_OPTIONS=[
 {value:"generic",label:"General / another sector"},
 {value:"hospitality",label:"Restaurants & cafés"},
 {value:"clinics",label:"Clinics, dental & aesthetics"},
 {value:"real-estate",label:"Real estate"},
 {value:"salons-spas",label:"Salons, spas & barbers"},
 {value:"hotels-experiences",label:"Hotels & experiences"},
 {value:"fitness-coaching",label:"Fitness & coaching"},
 {value:"ai-technology",label:"AI, SaaS & developer technology"},
 {value:"umrah-religious-travel",label:"Umrah & religious travel"},
 {value:"motorcycles",label:"Motorcycles"},
 {value:"ias-upsc-education",label:"IAS & UPSC education"},
 {value:"fashion-retail",label:"Fashion & retail"},
 {value:"home-services",label:"Home services & contractors"},
 {value:"education",label:"Education & courses"},
 {value:"professional-services",label:"Professional services (audit, tax, legal, advisory)"},
 {value:"banking-finance",label:"Banking & finance"},
 {value:"construction-property",label:"Construction & property development"},
 {value:"logistics-freight",label:"Logistics, freight & transport"},
 {value:"energy-utilities",label:"Energy & utilities"},
 {value:"media-publishing",label:"Media & publishing"},
 {value:"sports",label:"Sport & clubs"},
 {value:"telecom",label:"Telecom & connectivity"},
 {value:"ngo-charity",label:"NGO, charity & community"},
 {value:"arts-culture",label:"Arts, culture & heritage"},
 {value:"capital-markets",label:"Stock exchange & capital markets"},
 {value:"development-bank",label:"Development bank & SME finance"},
 {value:"public-transport",label:"Public transport & transport authority"},
 {value:"public-safety",label:"Police & public safety"},
 {value:"financial-regulation",label:"Financial regulator"},
 {value:"planning-authority",label:"Planning authority & development"},
 {value:"taxi-cab",label:"Taxi & cab service"},
 {value:"science-research",label:"Science, research & innovation"},
 {value:"hospice-care",label:"Hospice & palliative care"},
 {value:"central-bank",label:"Central bank"},
 {value:"government-public-service",label:"Government & public service"},
] as const;
export interface SectorSuggestionContext{brandName?:string;websiteUrl?:string;websiteConfirmed?:boolean;structuredAddress?:string;placesTown?:string}
/** Name/domain demo-sector signal for bot-blocked sites: when the
 *  site cannot be read, "Hotel Juliani" / hoteljuliani.com,
 *  "Rubino Restaurant" / rubinorestaurant.com and
 *  "Dhalia Real Estate" / dhaliarealestate.com still suggest the
 *  right demo sector. Suggestion only — owner tap confirms, and a
 *  confirmed sector always wins. */
export function nameDomainSectorSignal(fields:Array<BrainFieldLike>,context?:SectorSuggestionContext):string|undefined{
 const domainTokens=fields.filter(f=>f.state!=="stale").map(f=>f.value).join(" ")
  .match(/\b[a-z0-9-]+(?:\.[a-z0-9-]+)+\.[a-z]{2,}\b/gi)??[];
 const raw=[context?.brandName??"",context?.websiteUrl??"",...domainTokens].join(" ").toLowerCase();
 if(!raw.trim())return undefined;
 const squashed=raw.replace(/[^a-z]/g," ");
 const has=(re:RegExp)=>re.test(raw)||re.test(squashed);
 if(has(/\bdoctor\b|\bgp\b|general pract|family doctor|dental|dentist|clinic|medical|aesthetic/))return "clinics";
 if(has(/hotel|resort|guesthouse/))return "hotels-experiences";
 if(has(/salon|barber|hairdress|beauty|nails|spa\b/))return "salons-spas";
 if(has(/gym|fitness|pilates|yoga/))return "fitness-coaching";
 if(has(/restaurant|trattoria|pizzeria|bistro/)&&has(/hotel/))return "hospitality";
 if(has(/realestate|real estate|realty|estateagency|estate agency|properties/)&&!/estate wines|winery|vineyard/.test(raw))return "real-estate";
 if(has(/restaurant|trattoria|pizzeria|bistro|eatery|cafe|dining/))return "hospitality";
 return undefined;
}
/* OLD PATH DISABLED 2026-12-20 — reason: shadow straight path.
   Old multi-lock sector suggester preserved recoverable, do not delete.
// export function suggestedSectorPack(fields:Array<BrainFieldLike>,context?:SectorSuggestionContext):string{
//  const storedField=fields.find(f=>f.fieldKey==="identity.sector-pack-id"&&f.state!=="stale");
//  const stored=storedField?.value.trim();
//  if(stored&&storedField?.state==="confirmed"&&SECTOR_TAP_OPTIONS.some(o=>o.value===stored))return stored;
//  const core=fields.filter(f=>/identity\.(category|sector|subsector|description|products-services|offers)/.test(f.fieldKey)&&f.state!=="stale").map(f=>f.value).join(" ");
//  // Bot-blocked site: name/domain signal beats an inferred stored
//  // pack and scraped leakage, unless the readable core hard-signals
//  // a different demo sector (clinic/salon/fitness).
//  const nameDomain=nameDomainSectorSignal(fields,context);
//  if(nameDomain&&!/\b(?:dental|dentist|clinics?|salons?|barbershop|gym|pilates|physiotherapy)\b/i.test(core))return nameDomain;
//  // Demo-sector locks beat a wrong inferred pack (bot-blocked hotel
//  // scraped as dining, clinic scraped as salon). Owner-confirmed
//  // sector above always wins; these only correct inference.
//  if(/\b(?:restaurants?|caf[eé]s?|bistros?|trattoria|pizzeria|menus?|dining|chef)\b/i.test(core)&&!/\b(?:accommodation|rooms? and suites?|suites? and rooms?|check-in|stay with us)\b/i.test(core))return "hospitality";
//  if(/\b(?:hotels?|resorts?|guest ?houses?|boutique hotel|accommodation|rooms? and suites?|suites? and rooms?)\b/i.test(core))return "hotels-experiences";
//  if(/\bboutique\b/i.test(core)&&/\b(?:stay|stays|rooms?|suites?|guests?|spa|pool|breakfast)\b/i.test(core))return "hotels-experiences";
//  if(/\b(?:salons?|barbershops?|hairdressers?|hair styling|nail studio)\b/i.test(core))return "salons-spas";
//  if(/\b(?:restaurants?|caf[eé]s?|bistros?|trattoria|pizzeria|menus?|dining)\b/i.test(core)&&!/\b(?:hotels?|resorts?|salons?|clinics?)\b/i.test(core))return "hospitality";
//  if(/\b(?:real estate|estate agency|property sales|lettings?)\b/i.test(core))return "real-estate";
//  if(/\b(?:dental|dentist|orthodont\w*|medical clinic|aesthetic clinic|dermatolog\w*|physiotherapy|clinics?)\b/i.test(core))return "clinics";
//  if(stored&&SECTOR_TAP_OPTIONS.some(o=>o.value===stored))return stored;
//  const rules:Array<[string,RegExp]>=[
//   ["planning-authority",/\b(?:planning authority|development applications?|planning permits?|development planning)\b/i],
//   ["central-bank",/\b(?:central bank|monetary policy)\b/i],
//   ["hospice-care",/\b(?:hospice|palliative care|bereavement support)\b/i],
//   ["taxi-cab",/\b(?:taxi|cab service|private hire|airport transfers?)\b/i],
//   ["science-research",/\b(?:science council|research funding|innovation agency|research institute|scientific research)\b/i],
//   ["government-public-service",/\b(?:government (?:agency|department|ministry|services?)|public service|civil service|local council|ministry of)\b/i],
//   ["capital-markets",/\b(?:stock exchange|capital markets?|listed (?:companies|securities|bonds|equities))\b/i],
//   ["development-bank",/\b(?:development bank|promotional bank|sme (?:finance|financing)|guarantee schemes?)\b/i],
//   ["financial-regulation",/\b(?:financial (?:regulator|regulation|services authority)|licensing and supervision)\b/i],
//   ["public-safety",/\b(?:police (?:force|service)|community policing|crime prevention|public safety)\b/i],
//   ["public-transport",/\b(?:transport authority|public transport|bus (?:services|routes)|road safety)\b/i],
//   ["energy-utilities",/\b(?:electricity|energy|power (?:station|grid|supply)|utilities|water supply|gas supply|solar|renewable)\b/i],
//   ["media-publishing",/\b(?:newspaper|news (?:site|portal|media)|publishing|publisher|magazine|broadcast(?:ing)?|radio station|tv station|journalism)\b/i],
//   ["sports",/\b(?:football|soccer|sports? (?:club|association|federation)|athletics|olympic|stadium)\b/i],
//   ["telecom",/\b(?:telecom|mobile (?:network|operator)|broadband|fibre|internet provider|5g)\b/i],
//   ["ngo-charity",/\b(?:ngo|charity|non-?profit|foundation|volunteering|fundraising)\b/i],
//   ["arts-culture",/\b(?:museum|art gallery|theatre|heritage|cultural|performing arts|exhibition)\b/i],
//   ["banking-finance",/\b(?:bank|banking|insurance|mortgage|fintech|payments?)\b/i],
//   ["construction-property",/\b(?:construction|contractor|property development|civil engineering)\b/i],
//   ["logistics-freight",/\b(?:logistics|freight|shipping|warehousing|courier|haulage|maritime|port operations)\b/i],
//   ["clinics",/\b(?:hospital|clinic|dental|medical|healthcare|physiotherapy|aesthetic medicine|dermatolog\w*|root[- ]canal|dental hygiene|hygiene appointment|teeth[- ]cleaning|wisdom tooth removal|endodontic treatment|dental crowns?|skin[- ]boosters?|microneedling)\b/i],
//   ["education",/\b(?:school|college|university|(?<!main )courses?|lessons?|tuition|academy)\b/i],
//   ["real-estate",/\b(?:real estate|estate agency|lettings?|property (?:sales|rentals?))\b/i],
//   ["hotels-experiences",/\b(?:hotel|resort|guest ?house|accommodation|tours?|experiences?)\b/i],
//   ["hospitality",/\b(?:restaurant|caf[eé]|bakery|bistro|dining|winery|brunch|patisserie|coffee shop)\b/i],
//   ["fashion-retail",/\b(?:fashion|clothing|retail|jewellery|boutique|supermarket|groceries)\b/i],
//   ["professional-services",/\b(?:audit|tax|advisory|accounting|legal|law firm)\b/i],
//   ["ai-technology",/\b(?:software|saas|artificial intelligence|developer)\b/i],
//   ["fitness-coaching",/\b(?:gym|fitness|pilates|yoga|personal training|reformer)\b/i],
//   ["salons-spas",/\b(?:salon|spa|barber|barbershop|beauty|hair|nail studio|manicure)\b/i],
//  ];
//  return rules.find(([,re])=>re.test(core))?.[0]??"generic";
// }
*/
export function suggestedSectorPack(fields:Array<BrainFieldLike>,context?:SectorSuggestionContext):string{
 const storedField=fields.find(f=>f.fieldKey==="identity.sector-pack-id"&&f.state!=="stale");
 if(storedField?.state==="confirmed"&&SECTOR_TAP_OPTIONS.some(o=>o.value===storedField.value.trim()))return storedField.value.trim();
 const identity=[context?.brandName??"",context?.websiteUrl??"",...fields.filter(f=>/identity\.(name|category|subsector)/.test(f.fieldKey)&&f.state!=="stale").map(f=>f.value)].join(" ");
 // Evidence excludes the unconfirmed offer suggestion itself.
 const body=evidenceExcludingOfferSuggestion(fields);
 const straight=straightSectorPack(identity,body);
 if(straight!=="generic")return straight;
 // Non-demo packs: straight lexicon fallback (generic reliability scope).
 const nonDemo:Array<[string,RegExp]>=[["planning-authority",/planning authority|development applications?/i],["central-bank",/central bank|monetary policy/i],["hospice-care",/hospice|palliative care/i],["taxi-cab",/taxi|cab service|airport transfers?/i],["science-research",/science council|research funding/i],["government-public-service",/government (agency|department|ministry)|public service/i],["capital-markets",/stock exchange|capital markets?/i],["development-bank",/development bank|sme finance/i],["financial-regulation",/financial (regulator|services authority)/i],["public-safety",/police (force|service)|public safety/i],["public-transport",/transport authority|public transport/i],["energy-utilities",/electricity|utilities|power supply/i],["media-publishing",/newspaper|publishing|magazine|broadcast/i],["sports",/football|sports club|stadium/i],["telecom",/telecom|broadband|mobile network/i],["ngo-charity",/ngo|charity|non-profit|foundation/i],["arts-culture",/museum|heritage|theatre|exhibition/i],["banking-finance",/banking|insurance|mortgage/i],["construction-property",/construction|contractor/i],["logistics-freight",/logistics|freight|shipping/i],["education",/school|college|tuition|academy/i],["fashion-retail",/fashion|clothing|retail|boutique/i],["professional-services",/audit|tax advisory|accounting|law firm/i],["ai-technology",/software|saas|artificial intelligence/i],["home-services",/plumber|electrician|home services/i],["motorcycles",/motorcycle|motorbike/i],["umrah-religious-travel",/umrah|pilgrim/i],["ias-upsc-education",/upsc|ias aspirant/i]];
 const nd=nonDemo.find(([,re])=>re.test(identity+" "+body)); if(nd)return nd[0];
 const stored=storedField?.value.trim();
 if(stored&&storedField?.state==="confirmed"&&SECTOR_TAP_OPTIONS.some(o=>o.value===stored))return stored;
 const core=fields.filter(f=>/identity\.(category|sector|subsector|description)/.test(f.fieldKey)&&f.state!=="stale"||(/identity\.(products-services|offers)/.test(f.fieldKey)&&f.state==="confirmed")).map(f=>f.value).join(" ");
 // Bot-blocked site: name/domain signal beats an inferred stored
 // pack and scraped leakage, unless the readable core hard-signals
 // a different demo sector (clinic/salon/fitness).
 const nameDomain=nameDomainSectorSignal(fields,context);
 if(nameDomain&&!/\b(?:dental|dentist|clinics?|salons?|barbershop|gym|pilates|physiotherapy)\b/i.test(core))return nameDomain;
 // Demo-sector locks beat a wrong inferred pack (bot-blocked hotel
 // scraped as dining, clinic scraped as salon). Owner-confirmed
 // sector above always wins; these only correct inference.
 if(/\b(?:doctors?|gp|general pract\w*|family doctor|dental|dentist|medical clinic|aesthetic clinic|dermatolog\w*|physiotherapy|clinics?)\b/i.test(core))return "clinics";
 if(/\b(?:restaurants?|caf[eé]s?|bistros?|trattoria|pizzeria|menus?|dining|chef)\b/i.test(core)&&!/\b(?:accommodation|rooms? and suites?|suites? and rooms?|check-in|stay with us)\b/i.test(core))return "hospitality";
 if(/\b(?:hotels?|resorts?|guest ?houses?|boutique hotel|accommodation|rooms? and suites?|suites? and rooms?)\b/i.test(core))return "hotels-experiences";
 if(/\bresort\b/i.test(core)&&/\bspa\b/i.test(core))return "hotels-experiences";
 if(/\bboutique\b/i.test(core)&&/\b(?:stay|stays|rooms?|suites?|guests?|spa|pool|breakfast)\b/i.test(core))return "hotels-experiences";
 if(/\b(?:salons?|barbershops?|hairdressers?|hair styling|nail studio)\b/i.test(core))return "salons-spas";
 if(/\b(?:restaurants?|caf[eé]s?|bistros?|trattoria|pizzeria|menus?|dining)\b/i.test(core)&&!/\b(?:hotels?|resorts?|salons?|clinics?)\b/i.test(core))return "hospitality";
 if(/\b(?:real estate|estate agency|property sales|lettings?)\b/i.test(core))return "real-estate";
 if(/\b(?:dental|dentist|orthodont\w*|medical clinic|aesthetic clinic|dermatolog\w*|physiotherapy|clinics?)\b/i.test(core))return "clinics";
 if(stored&&SECTOR_TAP_OPTIONS.some(o=>o.value===stored))return stored;
 const rules:Array<[string,RegExp]>=[
  ["planning-authority",/\b(?:planning authority|development applications?|planning permits?|development planning)\b/i],
  ["central-bank",/\b(?:central bank|monetary policy)\b/i],
  ["hospice-care",/\b(?:hospice|palliative care|bereavement support)\b/i],
  ["taxi-cab",/\b(?:taxi|cab service|private hire|airport transfers?)\b/i],
  ["science-research",/\b(?:science council|research funding|innovation agency|research institute|scientific research)\b/i],
  ["government-public-service",/\b(?:government (?:agency|department|ministry|services?)|public service|civil service|local council|ministry of)\b/i],
  ["capital-markets",/\b(?:stock exchange|capital markets?|listed (?:companies|securities|bonds|equities))\b/i],
  ["development-bank",/\b(?:development bank|promotional bank|sme (?:finance|financing)|guarantee schemes?)\b/i],
  ["financial-regulation",/\b(?:financial (?:regulator|regulation|services authority)|licensing and supervision)\b/i],
  ["public-safety",/\b(?:police (?:force|service)|community policing|crime prevention|public safety)\b/i],
  ["public-transport",/\b(?:transport authority|public transport|bus (?:services|routes)|road safety)\b/i],
  ["energy-utilities",/\b(?:electricity|energy|power (?:station|grid|supply)|utilities|water supply|gas supply|solar|renewable)\b/i],
  ["media-publishing",/\b(?:newspaper|news (?:site|portal|media)|publishing|publisher|magazine|broadcast(?:ing)?|radio station|tv station|journalism)\b/i],
  ["sports",/\b(?:football|soccer|sports? (?:club|association|federation)|athletics|olympic|stadium)\b/i],
  ["telecom",/\b(?:telecom|mobile (?:network|operator)|broadband|fibre|internet provider|5g)\b/i],
  ["ngo-charity",/\b(?:ngo|charity|non-?profit|foundation|volunteering|fundraising)\b/i],
  ["arts-culture",/\b(?:museum|art gallery|theatre|heritage|cultural|performing arts|exhibition)\b/i],
  ["banking-finance",/\b(?:bank|banking|insurance|mortgage|fintech|payments?)\b/i],
  ["construction-property",/\b(?:construction|contractor|property development|civil engineering)\b/i],
  ["logistics-freight",/\b(?:logistics|freight|shipping|warehousing|courier|haulage|maritime|port operations)\b/i],
  ["clinics",/\b(?:hospital|clinic|dental|medical|healthcare|physiotherapy|aesthetic medicine|dermatolog\w*|root canal|dental hygiene|skin boosters?|microneedling)\b/i],
  ["education",/\b(?:school|college|university|(?<!main )courses?|lessons?|tuition|academy)\b/i],
  ["real-estate",/\b(?:real estate|estate agency|lettings?|property (?:sales|rentals?)|buy[- ]to[- ]let|off[- ]plan|penthouses?|commercial leasing)\b/i],
  ["hotels-experiences",/\b(?:hotel|resort|guest ?house|accommodation|tours?|experiences?|airport[- ](?:transfers?|shuttle)|late[- ]check[- ]?out|room service|concierge|baggage[- ]storage|luggage storage|24[- ]hour reception)\b/i],
  ["hospitality",/\b(?:restaurant|caf[eé]|bakery|bistro|dining|winery|brunch|patisserie|coffee shop|wood ?fired pizza|sourdough pizza|vegan|plant[- ]based options|take[- ]?away(?: meals)?|wine (?:list|lists|menu|selection))\b/i],
  ["fashion-retail",/\b(?:fashion|clothing|retail|jewellery|boutique|supermarket|groceries)\b/i],
  ["professional-services",/\b(?:audit|tax|advisory|accounting|legal|law firm)\b/i],
  ["ai-technology",/\b(?:software|saas|artificial intelligence|developer)\b/i],
  ["fitness-coaching",/\b(?:gym|fitness|pilates|yoga(?: classes)?|spin classes|group classes|personal train(?:ing|ers?)|reformer|boxing|hiit(?: workouts)?)\b/i],
  ["salons-spas",/\b(?:salon|spa|barber|barbershop|beauty|hair|nail studio|manicure|spray[- ]tans?|spray tanning|hot stone|hair extensions?|tape[- ]in extensions)\b/i],
 ];
 return rules.find(([,re])=>re.test(core))?.[0]??"generic";
}
/** Sector offer fallback is the single path: confirmed/suggested
 * sector always yields tappable offers first, never Offer Unknown
 * typing when a sector pack exists. Clinic subsector orders first. */
export function offerQuestionOptions(fields:Array<BrainFieldLike>,context?:SectorSuggestionContext):string[]{
 const pack=suggestedSectorPack(fields,context);
 // Whole-value residue (fix-loop8 A.1): a fragment category /
 // products-services value residuals the service slot — no
 // template tap rides the identity name past it; owner types.
 if(fields.some(f=>(f.fieldKey==="identity.category"||f.fieldKey==="identity.products-services")&&f.state!=="stale"&&f.value.trim()&&isFragmentServicePhrase(f.value,pack,context?.brandName??"")))return [];
 const cleanFields=fields.map(f=>f.fieldKey==="identity.products-services"&&isContaminatedOfferSuggestion(f.value,pack)?{...f,value:""}:f);
 const s=cleanFields.find(f=>f.fieldKey==="identity.products-services"&&f.state!=="stale"&&f.state!=="confirmed"&&isTappableSuggestion(f.value));
 // Evidence outside the offer suggestion itself, identity first:
 // a café/brunch/bakery suggestion cannot evidence itself (Gululu),
 // a "Dental treatments" suggestion cannot evidence itself for a
 // physio clinic, "Nails…" cannot for a barber (gaps3 shadow).
 const evidence=evidenceExcludingOfferSuggestion(offerEvidenceFields(fields,pack,context?.brandName??""),`${context?.brandName??""} ${context?.websiteUrl??""}`,pack,context?.brandName??"");
 const cleanS=s?(cleanSuggestionValue(s.value)??s.value):undefined;
 const straightSuggestion=s?straightOfferSuggestion(cleanS,pack,context?.brandName??""):undefined;
 // Whole-suggestion exact canonical phrase keeps its own casing
 // ("Hair treatments"), lexicon title-casing is for extracted lists.
 const rawSuggestion=straightSuggestion&&cleanS
  &&cleanS.trim().toLowerCase()===straightSuggestion.toLowerCase()
  ?cleanS.trim():straightSuggestion;
 // Gate the ORIGINAL value too: lexicon transform must not launder
 // "Café, brunch and bakery" into a clean-looking "Brunch" first tap,
 // and a whole-category suggestion maps by identity, not first word.
 const expertise=s?categoryExpertiseLabel(cleanSuggestionValue(s.value)??s.value,evidence,context?.brandName??""):undefined;
 const gated=rawSuggestion&&s&&!isJunkSuggestion(s.value,{pack,evidence,brandName:context?.brandName,service:true})
  &&!isJunkSuggestion(rawSuggestion,{pack,evidence,brandName:context?.brandName,service:true})?rawSuggestion:undefined;
 const suggestion=gated&&expertise&&s!.value.includes(",")&&!isJunkSuggestion(expertise,{pack,evidence,brandName:context?.brandName,service:true})?expertise:gated;
 /* OLD PATH DISABLED 2026-12-21 (gaps3 clinics fallback core bug,
    preserved recoverable): core included EVERY field incl. the
    unconfirmed products-services/offers suggestion itself, so
    "Dental treatments" evidenced Dental first for a physio clinic;
    subsector ranking likewise put café first on any brunch/coffee
    mention and hair first for a barber.
 let fallback=(OFFER_PACKS[pack]??[...]).filter(o=>!isJunkSuggestion(o,{pack,evidence,brandName:context?.brandName,service:true}));
 if(pack==="clinics"){
  const core=[context?.brandName??"",context?.websiteUrl??"",...fields.filter(f=>f.state!=="stale").map(f=>f.value)].join(" ");
  fallback=/dental|dentist|implant|teeth/i.test(core)?["Dental treatments","Clinic appointments and health checks","Aesthetic treatments"]
   :/aesthetic|skin|laser|botox|filler/i.test(core)?["Aesthetic treatments","Clinic appointments and health checks","Dental treatments"]
   :fallback;
 }
 const subsector=/dental|dentist|implant|teeth/i.test(evidence)?/dental/i
  :/caf[eé]|bakery|brunch|coffee/i.test(evidence)&&pack==="hospitality"?/caf[eé]|brunch|bakery/i
  :/hair|salon|barber/i.test(evidence)&&pack==="salons-spas"?/hair|beauty/i:undefined;
 */
 // Identity/sector evidence gate: evidenced primary cluster first,
 // contradictory clusters removed from the pack options entirely.
 /* Template-offer surface removed (QA c8bf970 Slice A.3): a pack
    template with ZERO evidence must never be tap-confirmable into
    identity.products-services. Only evidenced options survive:
    the gated suggestion, the evidenced primary-cluster label, and
    pack templates whose distinctive token is literally in the
    evidence (hotel/rooms, tours, valuations...). Zero evidence
    => no options; the residual queue asks typed instead.
    OLD PATH DISABLED: full pack fallback returned as confirmable
    taps even with no evidence at all. */
 const pool=identityFirstOfferOptions(pack,evidence,
  (OFFER_PACKS[pack]??[])
   .filter(o=>!isJunkSuggestion(o,{pack,evidence,brandName:context?.brandName,service:true})),context?.brandName??"");
 const primaryLabel0=primaryOfferCluster(pack,evidence,context?.brandName??"")?.label;
 /* Exact canonical service term only (fix-loop4 A.3): a
    non-primary pack template survives only when the same exact
    canonical term is present in both evidence and option.
    Distinctive-token presence ("valuations" token in prose,
    generic nouns, label fragments) never evidences a template,
    and no primary cluster means no fallback at all.
    OLD PATH DISABLED: distinctive-token template evidence. */
 // Shared morphology (fix-loop13 A): hyphen/plural/glued
 // evidence ("wood-fired pizzas", "teethwhitening") evidences
 // the canonical term in the option exactly as domain
 // canonical occurrences judge it. OLD PATH DISABLED: exact
 // token sequence + final -s substring on the UI surface.
 const evidenceTerms=new Set(canonicalTermOccurrences(offerTokens(evidence),pack).map(occ=>occ.term));
 const templateEvidenced=(option:string)=>Boolean(primaryLabel0)
  &&canonicalTermOccurrences(offerTokens(option),pack).some(occ=>evidenceTerms.has(occ.term));
 const fallback=pool.filter(o=>o===primaryLabel0||templateEvidenced(o));
 const options=[...(suggestion?[suggestion]:[]),...fallback.filter(o=>o.toLowerCase()!==suggestion?.toLowerCase())];
 // Non-cluster subsector ranking only (hotel/lettings/pilates):
 // cluster packs are already identity-ordered above; an extracted
 // generic offer never beats the evidenced cluster option.
 const coreText=evidence;
 const subsector:RegExp|undefined=/resort|hotel|guest ?house/i.test(coreText)&&pack==="hotels-experiences"?/hotel stays|rooms/i
  :/letting|rental|tenant|\blets\b|pro\s?lets/i.test(coreText)&&pack==="real-estate"?/rentals|lettings/i
  :/pilates|yoga/i.test(coreText)&&pack==="fitness-coaching"?/pilates|yoga/i:undefined;
 const generic=/^(?:clinic appointments|services|products|experiences|general|healthcare services|medical services|beauty services|hospitality services)\b/i;
 const primaryLabel=primaryOfferCluster(pack,evidence,context?.brandName??"")?.label;
 return options.map((o,i)=>({o,i,score:(o===suggestion&&!generic.test(o)?9:0)+(o===primaryLabel?8:0)+(subsector?.test(o)?4:0)-(generic.test(o)?2:0)-(o===suggestion&&generic.test(o)?1:0)}))
  .sort((a,b)=>b.score-a.score||a.i-b.i).map(x=>x.o).slice(0,3);
}
/** Places branch pick (gaps3): Suggested branch options from the
 *  bootstrap placesFallback.branchOptions (prop) or the persisted
 *  identity.branch-options field. Owner pick only — picking
 *  confirms identity.geography, nothing auto-confirms, and a
 *  confirmed geography hides the pick. Mock/shadow attribution is
 *  shown verbatim so fixture data is never passed off as live. */
export interface PlacesBranchFallback{
 status?:string;mode?:string;attribution?:string;matchScore?:number;town?:string;
 branchOptions?:Array<{placeId?:string;name?:string;address?:string;locality?:string;town?:string;country?:string;category?:string;score?:number}>;
 /** Enterprise usage receipt from bootstrap (shared persistent
  *  counter): month/day counts vs hard caps, remaining, reason. */
 usage?:{enterpriseReason?:string;receipt?:{month?:string;date?:string;
  enterpriseMonthCalls?:number|null;enterpriseDayCalls?:number|null;
  enterpriseMonthlyCap?:number;enterpriseDailyCap?:number|null;
  enterpriseMonthRemaining?:number|null;enterpriseDayRemaining?:number|null;
  reason?:string;counter?:string}};
}
export function branchPickOptions(fields:Array<BrainFieldLike>,placesFallback?:PlacesBranchFallback):{options:string[];attribution?:string}{
 if(fields.some(f=>f.fieldKey==="identity.geography"&&f.state==="confirmed"&&f.value.trim()))return {options:[]};
 // Validated branch towns only (fix-loop9 A.4): prop options
 // need an exact Malta town (or structured-address locality),
 // MT country and an in-range integer score; persisted options
 // go through the same typed parser as the residual queue.
 // Malformed branch values grant no pick option.
 // Prop attribution must agree with mode (fix-loop10 A.4):
 // a mock-labelled receipt on a live result (or unlabelled
 // on mock) grants no branch pick.
 const propAttributionValid=placesFallback?.attribution===undefined
  ||(/^Powered by Google( \(mock\/shadow fixture, not live data\))?$/.test(placesFallback.attribution)
   &&(placesFallback?.mode==="mock-shadow")===placesFallback.attribution.includes("mock/shadow"))
  ||(placesFallback.attribution==="Source: Google Places mock/shadow fixture (not live data) — owner must confirm before use."&&placesFallback?.mode==="mock-shadow");
 const fromProp=!propAttributionValid?[]:(placesFallback?.branchOptions??[]).flatMap(b=>{
  if(b.score!==undefined&&(!Number.isInteger(b.score)||b.score<0||b.score>100))return [];
  if(b.country&&b.country!=="MT")return [];
  const town=canonicalPlacesTown(b.town??"")??canonicalPlacesTown(b.locality??"")
   ??(b.address?structuredAddressLocalities(b.address).map(t=>canonicalPlacesTown(t)).find(Boolean):undefined);
  return town?[`${town}, Malta`]:[];
 });
 const field=fields.find(f=>f.fieldKey==="identity.branch-options"&&f.state!=="stale"&&f.state!=="confirmed");
 const fromField=parseBranchTownOptions(field as never).map(t=>`${t}, Malta`);
 const options=[...new Set(fromProp.length?fromProp:fromField)];
 // Attribution: validated prop/field receipt only; mock is
 // labelled, live is not, anything else grants no attribution.
 const propAttribution=placesFallback?.attribution;
 const attribution=propAttribution&&/^Powered by Google( \(mock\/shadow fixture, not live data\))?$/.test(propAttribution)
   &&(placesFallback?.mode==="mock-shadow")===propAttribution.includes("mock/shadow")
  ?propAttribution
  :fromField.length&&field?.evidenceQuote&&/Powered by Google/.test(field.evidenceQuote)
   ?(field.evidenceQuote.includes("mock/shadow fixture, not live data")
     ?"Powered by Google (mock/shadow fixture, not live data)":"Powered by Google")
   :placesFallback?.mode==="live"&&fromProp.length?"Powered by Google":undefined;
 return options.length?{options,attribution}:{options:[]};
}
export interface AskLaterQuestion{fieldKey:string;section:string;label:string;question:string;options:string[];optionLabels?:string[];version?:number}
export function askLaterQuestions(fields:Array<BrainFieldLike>,context?:SectorSuggestionContext):AskLaterQuestion[]{
 const confirmed=(k:string)=>fields.some(f=>f.fieldKey===k&&f.state==="confirmed"&&f.value.trim()&&!/not known yet|to be confirmed/i.test(f.value));
 const suggested=(k:string)=>fields.find(f=>f.fieldKey===k&&f.state!=="stale"&&f.state!=="confirmed"&&isTappableSuggestion(f.value)&&!/not known yet|to be confirmed/i.test(f.value));
 const withSuggestion=(k:string,fallback:string[])=>{
  const s=suggested(k);
  const suggestion=s?cleanSuggestionValue(s.value):undefined;
  const options=[...(suggestion?[suggestion]:[]),...fallback.filter(o=>o.toLowerCase()!==suggestion?.toLowerCase())].slice(0,k==="audience.primary"?4:3);
  return {options,...(s?.version?{version:s.version}:{})};
 };
 const out:AskLaterQuestion[]=[];
 if(!confirmed("identity.sector-pack-id")){
  const suggestedPack=suggestedSectorPack(fields,context);
  const ordered=[...SECTOR_TAP_OPTIONS].sort((a,b)=>(a.value===suggestedPack?-1:b.value===suggestedPack?1:0));
  const stored=fields.find(f=>f.fieldKey==="identity.sector-pack-id"&&f.state!=="stale"&&f.state!=="confirmed");
  out.push({fieldKey:"identity.sector-pack-id",section:"identity",label:"Sector",question:"Which sector are you in?",
   options:ordered.map(o=>o.value),optionLabels:ordered.map(o=>o.label),...(stored?.version?{version:stored.version}:{})});
 }
 if(!confirmed("audience.primary")){
  const pack=suggestedSectorPack(fields,context);
  const clean=fields.map(f=>f.fieldKey==="audience.primary"&&isContaminatedAudienceSuggestion(f.value,pack)?{...f,value:""}:f);
  const s=clean.find(f=>f.fieldKey==="audience.primary"&&f.state!=="stale"&&f.state!=="confirmed"&&isTappableSuggestion(f.value));
  const rawSuggestion=s?cleanSuggestionValue(s.value):undefined;
  const suggestion=rawSuggestion&&sanitizeAudienceValue(rawSuggestion)&&!isJunkSuggestion(rawSuggestion,{pack,evidence:evidenceExcludingOfferSuggestion(fields,`${context?.brandName??""} ${context?.websiteUrl??""}`)})?sanitizeAudienceValue(rawSuggestion):undefined;
  const fallback=audienceQuestionOptions(fields,context);
  out.push({fieldKey:"audience.primary",section:"audience",label:"Audience",question:"Who is this mainly for?",
   options:[...(suggestion?[suggestion]:[]),...fallback.filter(o=>o.toLowerCase()!==suggestion?.toLowerCase())].slice(0,4),...(s?.version?{version:s.version}:{})});
 }
 const offerPack=suggestedSectorPack(fields,context);
 const offerAnswered=fields.some(f=>f.fieldKey==="identity.products-services"&&f.state==="confirmed"&&specificServiceNames(f.value,offerPack,context?.brandName??"").length>0)
  ||fields.some(f=>f.fieldKey==="identity.offers"&&f.state==="confirmed"&&specificServiceNames(f.value,offerPack,context?.brandName??"").length>0);
 if(!offerAnswered){
  const s=fields.find(f=>f.fieldKey==="identity.products-services"&&f.state!=="stale"&&f.state!=="confirmed"&&isTappableSuggestion(f.value));
  // Evidenced offers only (QA A.3): with no evidenced option the
  // residual queue's typed service question is the surface, never
  // a zero-evidence template tap.
  const offerOptions=offerQuestionOptions(fields,context);
  if(offerOptions.length)out.push({fieldKey:"identity.products-services",section:"identity",label:"Offer",question:"What do you mainly offer?",options:offerOptions,...(s?.version?{version:s.version}:{})});
 }
 if(!confirmed("voice.tone")){const pack=suggestedSectorPack(fields,context);const cleanTone=fields.map(f=>f.fieldKey==="voice.tone"&&isContaminatedToneSuggestion(f.value,pack)?{...f,value:""}:f);const s=cleanTone.find(f=>f.fieldKey==="voice.tone"&&f.state!=="stale"&&f.state!=="confirmed"&&isTappableSuggestion(f.value));const suggestion=s?cleanSuggestionValue(s.value):undefined;const tonePack:Record<string,string>={hospitality:"Warm, appetising and local",clinics:"Calm, clear and reassuring","hotels-experiences":"Warm, welcoming and helpful","real-estate":"Confident, clear and trustworthy","salons-spas":"Friendly, fresh and confident","fitness-coaching":"Friendly, fresh and confident"};
const fallback=[tonePack[pack]??"Warm and welcoming","Expert and clear","Playful and lively"].filter((v,i,a)=>a.indexOf(v)===i);out.push({fieldKey:"voice.tone",section:"voice",label:"Tone",question:"How should posts sound?",options:[...(suggestion?[suggestion]:[]),...fallback.filter(o=>o.toLowerCase()!==suggestion?.toLowerCase())].slice(0,3),...(s?.version?{version:s.version}:{})});}
 const geo=confirmed("identity.geography")?undefined:fields.find(f=>f.fieldKey==="identity.geography"&&f.state==="inferred"&&f.value.trim());
 const cleanGeoRaw=geo?straightLocationSuggestion(geo.value):undefined;
 /* Town option only with Places/structured-address provenance
    (fix-loop5 A.2): free-text geography is a typed residual,
    never a tap candidate, and never conflicts a proven town. */
 /* Structured provenance only from an explicit caller field
    (fix-loop6 A.3): identity.address field / context
    structuredAddress / townProvenance marker. An injection
    or address-shaped evidenceQuote never grants it. */
 const explicitAddress=context?.structuredAddress??fields.find(f=>f.fieldKey==="identity.address"&&f.state!=="stale")?.value;
 const structuredPlacesTown=context?.placesTown??placesTownOptions(fields as never).options[0]?.replace(/, Malta$/,"");
 const cleanGeo=cleanGeoRaw&&townOptionProvenance(geo,explicitAddress,structuredPlacesTown)&&!isUnanchoredPropertyTown(suggestedSectorPack(fields,context),cleanGeoRaw,explicitAddress??"")?cleanGeoRaw:undefined;
 if(cleanGeo)out.push({fieldKey:"identity.geography",section:"identity",label:"Location",question:"Is this your location?",options:[cleanGeo],...(geo!.version?{version:geo!.version}:{})});
 if(!confirmed("goals.objectives"))out.push({fieldKey:"goals.objectives",section:"goals",label:"Objective",question:"What should posts mainly drive?",...withSuggestion("goals.objectives",["Bookings and enquiries","Visits and footfall","Online orders"])});
 return out;
}

/** Places attempt receipt for setup: persisted identity.places-fallback
 *  field or bootstrap prop. Honest status + retry surface, Suggested
 *  only — mock-shadow is labelled, never passed off as live. */
export function placesAttemptStatus(fields:Array<BrainFieldLike>,placesFallback?:PlacesBranchFallback&{status?:string;mode?:string;attempted?:boolean}):{attempted:boolean;status:string;mode:string;label:string;attribution?:string;matchScore?:number;town?:string}|undefined{
 const field=fields.find(f=>f.fieldKey==="identity.places-fallback"&&f.state!=="stale");
 // Validated structured grammar + receipt integrity only
 // (fix-loop9 A.4): a malformed persisted value/receipt or a
 // malformed bootstrap prop displays no town, match or
 // attribution grant — honest retry/manual surface instead.
 // OLD PATH DISABLED: raw segments + quote parse displayed
 // match 999 / any town text as a Places receipt.
 const parsedField=field?parsePlacesFallbackField(field as never):undefined;
 if(field&&!parsedField&&!placesFallback?.status)
  return {attempted:true,status:"invalid",mode:"disabled",
   label:"Places receipt could not be verified — retry reading or add details manually."};
 const propStatus=placesFallback?.status;
 const usageReceipt=placesFallback?.usage?.receipt;
 const usageValid=usageReceipt===undefined||(
  [usageReceipt.enterpriseMonthCalls,usageReceipt.enterpriseDayCalls]
   .every(v=>v==null||(Number.isInteger(v)&&v>=0&&v<=900))
  &&(usageReceipt.enterpriseMonthlyCap===undefined
   ||(Number.isInteger(usageReceipt.enterpriseMonthlyCap)
    &&usageReceipt.enterpriseMonthlyCap>=0
    &&usageReceipt.enterpriseMonthlyCap<=900
    &&(usageReceipt.enterpriseMonthCalls==null
     ||usageReceipt.enterpriseMonthCalls<=usageReceipt.enterpriseMonthlyCap)))
  &&(usageReceipt.enterpriseDailyCap==null
   ||(Number.isInteger(usageReceipt.enterpriseDailyCap)
    &&usageReceipt.enterpriseDailyCap>=0
    &&usageReceipt.enterpriseDailyCap<=900
    &&(usageReceipt.enterpriseDayCalls==null
     ||usageReceipt.enterpriseDayCalls<=usageReceipt.enterpriseDailyCap))));
 // Strict prop grammar (fix-loop10 A.4): status/mode and
 // attribution/mode agreement, town only on suggested with
 // its match, empty town invalid, usage bounded by the 900
 // hard cap. Diacritic town variants canonicalise equal.
 const propValid=!propStatus||(["suggested","branch-pick","no-match","cap-exceeded","disabled","api-error"].includes(propStatus)
  &&["live","mock-shadow","disabled"].includes(placesFallback?.mode??"")
  &&((propStatus==="disabled"||propStatus==="api-error")
   ===(placesFallback?.mode==="disabled"))
  &&(placesFallback?.matchScore===undefined
   ||(Number.isInteger(placesFallback.matchScore)&&placesFallback.matchScore>=0&&placesFallback.matchScore<=100))
  &&(placesFallback?.town===undefined||canonicalPlacesTown(placesFallback.town)!==undefined)
  &&(!placesFallback?.town||propStatus==="suggested")
  &&(placesFallback?.matchScore===undefined
   ||propStatus==="suggested"||propStatus==="branch-pick")
  &&(!placesFallback?.town||placesFallback?.matchScore!==undefined)
  &&(placesFallback?.attribution===undefined
   ||(/^Powered by Google( \(mock\/shadow fixture, not live data\))?$/.test(placesFallback.attribution)
    &&(placesFallback?.mode==="mock-shadow")===placesFallback.attribution.includes("mock/shadow"))
   ||(placesFallback.attribution==="Source: Google Places mock/shadow fixture (not live data) — owner must confirm before use."&&placesFallback?.mode==="mock-shadow"))
  &&usageValid
  // Prop vs persisted field agreement under canonicalised
  // compare: Hamrun/Ħamrun agree, a different town does not.
  &&(!parsedField||(parsedField.status===propStatus
   &&parsedField.mode===placesFallback?.mode
   &&(placesFallback?.town===undefined||parsedField.town===undefined
    ||canonicalPlacesTown(placesFallback.town)===parsedField.town)
   &&(placesFallback?.matchScore===undefined
    ||parsedField.matchScore===undefined
    ||placesFallback.matchScore===parsedField.matchScore))));
 if(propStatus&&!propValid)
  return {attempted:true,status:"invalid",mode:"disabled",
   label:"Places receipt could not be verified — retry reading or add details manually."};
 const status=propStatus??parsedField?.status; if(!status)return undefined;
 const mode=placesFallback?.mode??parsedField?.mode??"mock-shadow";
 const attribution=placesFallback?.attribution
  ??(mode==="live"?"Powered by Google":mode==="mock-shadow"?"Powered by Google (mock/shadow fixture, not live data)":undefined);
 const matchScore=placesFallback?.matchScore??parsedField?.matchScore;
 const town=placesFallback?.town?canonicalPlacesTown(placesFallback.town):parsedField?.town;
 const entReceipt=placesFallback?.usage?.receipt;
 const segments=parsedField&&field?field.value.split("|"):[];
 const entMonth=entReceipt?.enterpriseMonthCalls!=null&&entReceipt.enterpriseMonthlyCap
  ?`${entReceipt.enterpriseMonthCalls}/${entReceipt.enterpriseMonthlyCap}`:segments[5]||undefined;
 const entDay=entReceipt?.enterpriseDayCalls!=null
  ?(entReceipt.enterpriseDailyCap?`${entReceipt.enterpriseDayCalls}/${entReceipt.enterpriseDailyCap}`:`${entReceipt.enterpriseDayCalls} (no daily cap)`)
  :segments[6]?segments[6].replace(/\/no-daily-cap$/," (no daily cap)"):undefined;
 const entReason=entReceipt?.reason??placesFallback?.usage?.enterpriseReason??segments[7];
 const entBlocked=entReason==="monthly-cap-exceeded"||entReason==="daily-cap-exceeded"
  ||entReason==="counter-unavailable"||entReason==="cap-exceeded";
 const receipt=[attribution,matchScore!==undefined?`match ${matchScore}/100`:undefined,town?`town ${town}`:undefined,
  entMonth&&entDay?`Enterprise contact usage ${entMonth} this month · ${entDay} today`:undefined,
  entBlocked?`contact details weren't fetched (${entReason==="counter-unavailable"?"usage counter unavailable":"usage cap reached"}) — add them manually`:undefined].filter(Boolean).join(" · ");
 const base=status==="branch-pick"?"Places found possible branches — pick yours below (Suggested, not confirmed)."
  :status==="suggested"?"Places suggested details below — confirm only if right."
  :status==="disabled"?"Places fallback is not enabled — retry reading or add details manually."
  :status==="api-error"?"Places lookup failed — retry reading or add details manually."
  :`Places checked (${mode==="live"?"live":"mock/shadow, not live data"}) and found no match — retry reading or add details manually.`;
 return {attempted:true,status,mode,label:receipt?`${base} ${receipt}.`:base,attribution,matchScore,town};
}
