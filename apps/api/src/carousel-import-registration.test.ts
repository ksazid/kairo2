import {createHash} from "node:crypto";
import sharp from "sharp";
import {describe,expect,it,vi} from "vitest";
import {privateCarouselRegistration} from "./carousel-import-registration";

const now=Date.parse("2026-12-08T12:30:00Z");
const hash=(value:string|Uint8Array)=>createHash("sha256").update(value).digest("hex");
const draft={workspaceId:"workspace",brandId:"brand",projectId:"carousel",projectRevision:1,contentVersionId:"version",channelAccountId:"ig"};
const storage={provider:"r2",bucket:"kairo-private-fixture",endpoint:`https://${"a".repeat(32)}.r2.cloudflarestorage.com`,
 region:"auto",accessKeyId:"fixture-access",secretAccessKey:"fixture-secret"};
async function fixture(){
 const jpeg=await sharp({create:{width:1080,height:1350,channels:3,background:"#121212"}}).jpeg().toBuffer();
 const slides=[{slideId:"first",bytes:jpeg},{slideId:"second",bytes:jpeg}];
 const caption="Exact reviewed caption";
 const manifest=Buffer.from(JSON.stringify({schemaVersion:1,draft,destinationRef:"instagram",
   captionSha256:hash(caption),slides:slides.map(s=>({slideId:s.slideId,sha256:hash(s.bytes)}))}));
 const descriptor={accountId:"account",bucket:storage.bucket,verifiedAt:new Date(now).toISOString(),
   manifestBase64:manifest.toString("base64")};
 const studio={getPrivateImportBinding:vi.fn().mockResolvedValue({...draft,caption,destinationRef:"instagram",slideIds:["first","second"]}),
  getPendingImportedSlide:vi.fn(),saveReviewedImportedVersion:vi.fn(),savePendingImportedVersion:vi.fn().mockResolvedValue({id:"saved"})};
 const fetcher=vi.fn<typeof fetch>();
 return {descriptor,slides,studio,fetcher,manifestPin:hash(manifest)};
}
describe("production R2 import registration",()=>{
 it("is off by default, and rejects other storage or an unverified manifest",async()=>{
  const {descriptor,studio,manifestPin}=await fixture();
  expect(privateCarouselRegistration({storage,studio})).toEqual({});
  const options={registration:JSON.stringify(descriptor),storage,studio,now:()=>now,manifestPin};
  expect(()=>privateCarouselRegistration({...options,storage:{...storage,endpoint:"https://another-storage.invalid"}})).toThrow("Invalid private R2");
  expect(()=>privateCarouselRegistration({...options,manifestPin:"b".repeat(64)})).toThrow("Invalid trusted");
 });
 it("refuses an expired allowance or another operator without contacting R2",async()=>{
  const {descriptor,slides,studio,manifestPin,fetcher}=await fixture();
  const configured=privateCarouselRegistration({registration:JSON.stringify(descriptor),manifestPin,storage,studio,fetch:fetcher,now:()=>now+900_001});
  const scope=configured.privateImport!.scope;
  await expect(configured.privateImport!.stage({...scope,accountId:"other"},slides)).rejects.toThrow("No matching");
  await expect(configured.privateImport!.stage(scope,slides)).rejects.toThrow("storage is not verified free");
  expect(fetcher).not.toHaveBeenCalled();
  expect(studio.savePendingImportedVersion).not.toHaveBeenCalled();
 });
 it("passes the verified registration to scoped mock R2 and saves a pending render, never an approval",async()=>{
  const {descriptor,slides,studio,manifestPin,fetcher}=await fixture();
  const objects=new Map<string,Buffer>();
  fetcher.mockImplementation(async (source,init)=>{
   const url=new URL(String(source));
   expect(url.origin).toBe(storage.endpoint);
   expect(url.pathname.startsWith("/kairo-private-fixture/generated/")).toBe(true);
   if(init?.method==="PUT"){objects.set(url.pathname,Buffer.from(init.body as Buffer));return new Response(null,{status:200})}
   const value=objects.get(url.pathname);
   return value?new Response(Uint8Array.from(value)):new Response(null,{status:404});
  });
  const result=privateCarouselRegistration({registration:JSON.stringify(descriptor),manifestPin,storage,studio,fetch:fetcher,now:()=>now});
  expect(await result.privateImport!.stage(result.privateImport!.scope,slides)).toEqual({id:"saved"});
  expect(objects.size).toBe(4);
  expect(studio.savePendingImportedVersion.mock.calls[0]?.[3]).toMatchObject({status:"rendering",qualityReport:{blockingErrorCount:1}});
 });
});
