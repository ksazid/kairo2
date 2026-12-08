import {createHash} from "node:crypto";
import {bindVerifiedCarouselSource} from "./verified-carousel-source";
import type {PgVerifiedCarouselSource} from "./verified-carousel-source-postgres";
import {validateCarouselProject,type CarouselProject} from "@kairo/domain/carousel-project";

type Attach=PgVerifiedCarouselSource["attach"];
const id=(value:unknown):value is string=>typeof value==="string" && /^[a-zA-Z0-9._:-]{1,200}$/.test(value);
const invalid=()=>new Error("Invalid verified carousel source registration.");

export function privateVerifiedCarouselSource(input:{
  registration?:string; pin?:string; store:Pick<PgVerifiedCarouselSource,"attach">; now?:()=>Date;
  prepare?:(scope:{accountId:string;brandId:string;campaignId:string;assetId:string}, versionId:string, project:CarouselProject)=>Promise<unknown>;
}) {
  if(!input.registration&&!input.pin) return undefined;
  if(!input.registration || input.registration.length>16_000 || !/^[a-f0-9]{64}$/.test(input.pin??"") ||
      createHash("sha256").update(input.registration,"utf8").digest("hex")!==input.pin) throw invalid();
  let configured:{accountId:unknown;snapshot:Parameters<Attach>[1];review:Parameters<Attach>[2];project?:Omit<CarouselProject,"supportingClaimIds">};
  try { configured=JSON.parse(input.registration); }
  catch { throw invalid(); }
  if(!configured || !id(configured.accountId) || !configured.review?.binding || !configured.snapshot) throw invalid();
  const {accountId,snapshot,review}=configured;
  const {workspaceId,brandId,campaignId,assetId,contentVersionId}=review.binding;
  if(![workspaceId,brandId,campaignId,assetId,contentVersionId].every(id)) throw invalid();
  let project:CarouselProject|undefined;
  try {
    const preflight=bindVerifiedCarouselSource(review.binding,snapshot,review,(input.now??(()=>new Date()))());
    if(configured.project){
      if(!input.prepare || createHash("sha256").update(configured.project.caption,"utf8").digest("hex")!==review.binding.captionSha256 ||
        configured.project.slides.some(slide=>slide.imageAssetId)) throw invalid();
      const supportingClaimIds=[preflight.claim.id];
      project=validateCarouselProject({...configured.project,supportingClaimIds,
        slides:configured.project.slides.map(slide=>({...slide,supportingClaimIds}))});
    }
  } catch { throw invalid(); }
  const scope={accountId,brandId,campaignId,assetId};
  return {
    scope,prepareStudio:Boolean(project),
    attach:async()=>{
      const saved=await input.store.attach(accountId,snapshot,review);
      // The exact source write is idempotent, so an interrupted private
      // bootstrap can be resumed without another version or approval.
      if(project && input.prepare) await input.prepare(scope,saved.versionId,project);
      return saved;
    },
  };
}
