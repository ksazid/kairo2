import { ResourceNotFoundError } from "@kairo/domain";
import { readPinnedCarouselManifest } from "./carousel-import-manifest";
import { readPrivateImportedSlide } from "./carousel-import-review";
import { PrivateCarouselImportService } from "./carousel-import-service";
import { carouselImportBundleId } from "./carousel-import-staging";
import { createPrivateCarouselStorage } from "./carousel-import-storage";
import type { PgCarouselStudioStore } from "./carousel-studio-postgres";
import type { S3PrivateObjectStorageConfig } from "./private-object-storage";

type Studio=Pick<PgCarouselStudioStore,"getPrivateImportBinding"|"savePendingImportedVersion"|"saveReviewedImportedVersion"|"getPendingImportedSlide">;
const invalid=()=>new Error("Invalid private R2 carousel registration.");
const maxAttestationAge=15*60*1000;
const acceptableAccountId=(s:unknown):s is string=>typeof s==="string"&&/^[a-zA-Z0-9._:-]{1,200}$/.test(s);

/** Optional one-carousel registration, never sourced from client input. */
export function privateCarouselRegistration(input:{
 registration?:string;manifestPin?:string;storage:S3PrivateObjectStorageConfig|null;
 studio:Studio;now?:()=>number;fetch?:typeof fetch;
}){
 const {registration,manifestPin,studio,storage}=input;
 if(!registration&&!manifestPin)return {};
 const now=input.now??Date.now;
 if(!registration||registration.length>16_000||!manifestPin||!storage||
    !/^[a-z0-9]{32}(?:\.(?:eu|fedramp))?\.r2\.cloudflarestorage\.com$/.test(new URL(storage.endpoint).hostname))throw invalid();
 let descriptor:{accountId?:unknown;manifestBase64?:unknown;verifiedAt?:unknown;bucket?:unknown};
 try{descriptor=JSON.parse(registration)}catch{throw invalid()}
 if(!descriptor||!acceptableAccountId(descriptor.accountId)||typeof descriptor.manifestBase64!=="string"||
    descriptor.bucket!==storage.bucket||typeof descriptor.verifiedAt!=="string")throw invalid();
 const checkedAt=Date.parse(descriptor.verifiedAt);
 if(!Number.isFinite(checkedAt)||checkedAt>now())throw invalid();
 const bytes=Buffer.from(descriptor.manifestBase64,"base64");
 if(bytes.toString("base64")!==descriptor.manifestBase64)throw invalid();
 const manifest=readPinnedCarouselManifest(bytes,manifestPin);
 const {workspaceId,brandId,projectId}=manifest.draft;
 const scope={accountId:descriptor.accountId,workspaceId,brandId,projectId};
 const bundleId=carouselImportBundleId(manifest.draft,manifest.slides.map((s,position)=>({...s,position})));
 const bounded=createPrivateCarouselStorage({storage,scope,bundleId,fetch:input.fetch,
  // This is a short-lived operational attestation for this bucket and exact import only, not a billing API.
  verifyFreePrivateStorage:async()=>now()>=checkedAt&&now()-checkedAt<maxAttestationAge,
 });
 const service=new PrivateCarouselImportService(studio,async q=>
   q.accountId===scope.accountId&&q.workspaceId===workspaceId&&q.brandId===brandId&&q.projectId===projectId?manifest:null,bounded);
 return {
  privateImport:{scope,stage:service.stage.bind(service)},
  readPendingSlide:(q:Parameters<typeof readPrivateImportedSlide>[2])=>{
   if(q.accountId!==scope.accountId||q.brandId!==brandId||q.projectId!==projectId||q.versionId!==`carousel-import-${bundleId}`)
    throw new ResourceNotFoundError("Private carousel slide not found");
   return readPrivateImportedSlide(studio,bounded,q);
  },
 };
}
