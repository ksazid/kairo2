import {createHash} from "node:crypto";
import {describe,expect,it,vi} from "vitest";
import type {CriticEvaluationPort} from "@kairo/domain/review-service";
import {CAROUSEL_CRITIC_RUBRIC} from "./critic-adapter";
import {exactCriticReviewFingerprint,verifiedCarouselCritic} from "./verified-carousel-critic";

const request:Parameters<CriticEvaluationPort["evaluate"]>[0]={
 workspaceId:"workspace",brandId:"brand",versionId:"source-version-"+"f".repeat(64),
 brandContextVersion:"brand@current",content:"An exact caption",
 supportingClaims:[{id:"claim",text:"A dated supported fact",verificationState:"supported",freshness:"fresh",
  evidence:[{sourceUrl:"https://example.test/guide",sourceTitle:"Test guide"}]}],
 carousel:{coverHook:"Hook",cta:"Keep this",slides:[{headline:"Hook",body:"Start here"},{headline:"Finish",body:"Keep this"}],
  exactImport:{renderVersionId:"carousel-import-"+"a".repeat(64),mediaFingerprint:"b".repeat(64)}},
};
const now=new Date("2026-01-02T00:00:00.000Z");
const config={method:"independent-editorial-review",versionId:request.versionId,
 fingerprint:exactCriticReviewFingerprint(request),reviewedAt:"2026-01-01T23:30:00.000Z",
 validUntil:"2026-01-02T01:00:00.000Z",criteria:CAROUSEL_CRITIC_RUBRIC.map(key=>({key,verdict:"pass",note:"Fixture review note."}))};
const pin=(s:string)=>createHash("sha256").update(s).digest("hex");
function setup(raw:unknown=config){
  const registration=JSON.stringify(raw);
  const fallback={evaluate:vi.fn<CriticEvaluationPort["evaluate"]>().mockResolvedValue({passed:true,score:93,findings:[]})};
  return {fallback,critic:verifiedCarouselCritic({registration,pin:pin(registration),fallback,now:()=>now})};
}
describe("independent exact carousel review with no model fallback",()=>{
 it("binds a full current editorial assessment, then leaves normal approval to Kairo",async()=>{
  const {critic,fallback}=setup();
  expect(await critic.evaluate(request)).toMatchObject({passed:true,findings:[{code:"independent-editorial-review"}]});
  expect(fallback.evaluate).not.toHaveBeenCalled();
 });
 it("rejects edits to caption, source, visual binding, or missing locked media without calling a model",async()=>{
  const {critic,fallback}=setup();
  for(const changed of [{...request,content:"Different"},
    {...request,supportingClaims:[]},
    {...request,carousel:{...request.carousel!,exactImport:{...request.carousel!.exactImport!,mediaFingerprint:"c".repeat(64)}}},
    {...request,carousel:undefined}]){
    expect(await critic.evaluate(changed)).toMatchObject({passed:false,findings:[{code:"exact-review-required"}]});
  }
  expect(fallback.evaluate).not.toHaveBeenCalled();
 });
 it("does not mistake an incomplete rubric or an expired receipt for a pass",async()=>{
  for(const raw of [{...config,criteria:config.criteria.slice(1)},{...config,validUntil:"2026-01-01T23:59:59.000Z"}]){
    const {critic,fallback}=setup(raw);
    expect((await critic.evaluate(request)).passed).toBe(false);
    expect(fallback.evaluate).not.toHaveBeenCalled();
  }
 });
 it("preserves explicit revision findings and leaves non-import jobs on their original path",async()=>{
  const {critic,fallback}=setup({...config,criteria:config.criteria.map(c=>c.key==="cta"?{...c,verdict:"revision",note:"Too vague."}:c)});
  expect(await critic.evaluate(request)).toMatchObject({passed:false,findings:[{code:"independent-editorial-review"},{code:"review-cta",message:"Too vague."}]});
  expect((await critic.evaluate({...request,versionId:"normal",carousel:undefined})).score).toBe(93);
  expect(fallback.evaluate).toHaveBeenCalledOnce();
 });
});
