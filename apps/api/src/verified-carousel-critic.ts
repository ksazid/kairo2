import {createHash} from "node:crypto";
import {DomainValidationError} from "@kairo/domain";
import type {CriticResult} from "@kairo/domain/review";
import type {CriticEvaluationPort} from "@kairo/domain/review-service";
import {CAROUSEL_CRITIC_RUBRIC} from "./critic-adapter";

type ReviewInput=Parameters<CriticEvaluationPort["evaluate"]>[0];
const hash=(text:string)=>createHash("sha256").update(text,"utf8").digest("hex");
const isSha=(value:unknown):value is string=>typeof value==="string"&&/^[a-f0-9]{64}$/.test(value);
const isText=(value:unknown,max:number):value is string=>typeof value==="string"&&value.trim().length>0&&value.length<=max;
const isSourceVersion=(value:unknown):value is string=>typeof value==="string"&&/^source-version-[a-f0-9]{64}$/.test(value);

export function exactCriticReviewFingerprint(input:ReviewInput) {
  const carousel=input.carousel;
  return hash(JSON.stringify([
    "verified-carousel-critic-v1",input.workspaceId,input.brandId,input.versionId,input.brandContextVersion,input.content,
    input.supportingClaims.map(c=>[c.id,c.text,c.verificationState,c.freshness,c.evidence.map(e=>[e.sourceUrl,e.sourceTitle])]),
    carousel ? [carousel.coverHook,carousel.cta,carousel.slides.map(s=>[s.headline,s.body]),
      carousel.exactImport?.renderVersionId??null,carousel.exactImport?.mediaFingerprint??null] : null,
    input.editorial??null,
  ]));
}

const missing=():CriticResult=>({passed:false,score:0,findings:[
  {code:"exact-review-required",severity:"revision",message:"This original carousel needs a current, independent review of its exact caption, evidence and slides."},
]});

/** Retains normal truth/copy/media gates and approval. Source-version drafts never fall back to a model. */
export function verifiedCarouselCritic(input:{
  registration?:string;pin?:string;fallback?:CriticEvaluationPort;now?:()=>Date;
}):CriticEvaluationPort {
  let reviewed:{versionId:string; fingerprint:string; validUntil:number; result:CriticResult} | undefined;
  if(input.registration && input.registration.length<=12_000 && isSha(input.pin) && hash(input.registration)===input.pin) {
    try {
      const r=JSON.parse(input.registration);
      const validUntil=Date.parse(r?.validUntil), reviewedAt=Date.parse(r?.reviewedAt);
      const now=(input.now??(()=>new Date()))().getTime();
      if(r?.method==="independent-editorial-review" && isSourceVersion(r.versionId) && isSha(r.fingerprint) &&
        reviewedAt<=now && now<validUntil && validUntil-reviewedAt<=86_400_000 &&
        Array.isArray(r.criteria) && r.criteria.length===CAROUSEL_CRITIC_RUBRIC.length){
        const criteria=r.criteria as Array<{key:unknown;verdict:unknown;note:unknown}>;
        const ordered=CAROUSEL_CRITIC_RUBRIC.map(key=>criteria.find(x=>x?.key===key));
        if(ordered.every(c=>c&&(c.verdict==="pass"||c.verdict==="revision")&&isText(c.note,300))){
          const revisions=ordered.flatMap((c,i)=>c?.verdict==="revision"&&typeof c.note==="string"
            ?[{code:`review-${CAROUSEL_CRITIC_RUBRIC[i]}`,severity:"revision" as const,message:c.note}]:[]);
          reviewed={versionId:r.versionId,fingerprint:r.fingerprint,validUntil,
            result:{passed:!revisions.length,score:100-revisions.length*10,findings:[
              {code:"independent-editorial-review",severity:"advisory",message:"An independent editorial review was recorded for these exact slides and caption. It does not grant publishing approval."},
              ...revisions,
            ]}};
        }
      }
    } catch { /* leave the registered draft blocked, never fall back to a model */ }
  }
  return {
    evaluate:async request=>{
      if(!isSourceVersion(request.versionId) && !request.carousel?.exactImport){
        if(!input.fallback)throw new DomainValidationError("Content review is not configured.");
        return input.fallback.evaluate(request);
      }
      if(!reviewed || reviewed.versionId!==request.versionId || !request.carousel?.exactImport ||
         (input.now??(()=>new Date()))().getTime()>=reviewed.validUntil ||
         exactCriticReviewFingerprint(request)!==reviewed.fingerprint) return missing();
      return reviewed.result;
    },
  };
}
