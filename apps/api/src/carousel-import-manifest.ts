import { createHash } from "node:crypto";
import type { TrustedCarouselImportManifest } from "./carousel-import-service";

const isRecord=(value:unknown):value is Record<string,unknown> =>
  value!==null && typeof value==="object" && !Array.isArray(value);
const isText=(value:unknown):value is string =>
  typeof value==="string" && value.length>0 && value.length<=300 &&
  value===value.trim() && !/[\x00-\x1f\x7f]/u.test(value);
const isHash=(value:unknown):value is string =>
  typeof value==="string" && /^[a-f0-9]{64}$/.test(value);
const invalid=()=>new Error("Invalid trusted carousel manifest.");

/** The pin must come from separate trusted server config, never from the API caller or artifact. */
export function readPinnedCarouselManifest(input:Buffer,pin:string):TrustedCarouselImportManifest {
  if(!Buffer.isBuffer(input) || !input.length || input.length>8192 || !isHash(pin) ||
      createHash("sha256").update(input).digest("hex")!==pin) throw invalid();
  let decoded:unknown;
  try { decoded=JSON.parse(new TextDecoder("utf-8",{fatal:true}).decode(input)); }
  catch { throw invalid(); }
  if(!isRecord(decoded) || decoded.schemaVersion!==1 || !isRecord(decoded.draft) ||
      !isHash(decoded.captionSha256) || !isText(decoded.destinationRef) ||
      !Array.isArray(decoded.slides) || decoded.slides.length<2 || decoded.slides.length>10) throw invalid();
  const {workspaceId,brandId,projectId,projectRevision,contentVersionId,channelAccountId}=decoded.draft;
  if(!isText(workspaceId) || !isText(brandId) || !isText(projectId) ||
      !isText(contentVersionId) || !isText(channelAccountId) || typeof projectRevision!=="number" ||
      !Number.isSafeInteger(projectRevision) || projectRevision<1) throw invalid();
  // The trusted operator attests the exact images and their matching Studio
  // transcription were visually reviewed. Absence preserves pending-only imports.
  const visualReview = decoded.visualReview;
  if (visualReview !== undefined &&
      (!isRecord(visualReview) || visualReview.method !== "human-exact-artwork" ||
       !isHash(visualReview.projectSha256))) throw invalid();
  const slides: {slideId:string;sha256:string}[]=[];
  const seen=new Set<string>();
  for(const entry of decoded.slides) {
    if(!isRecord(entry) || !isText(entry.slideId) || !isHash(entry.sha256) || seen.has(entry.slideId)) throw invalid();
    seen.add(entry.slideId);
    slides.push({slideId:entry.slideId,sha256:entry.sha256});
  }
  return {
    draft:{workspaceId,brandId,projectId,projectRevision,contentVersionId,channelAccountId},
    captionSha256:decoded.captionSha256,destinationRef:decoded.destinationRef,slides,
    ...(isRecord(visualReview) && isHash(visualReview.projectSha256)
      ? {reviewedProjectSha256:visualReview.projectSha256} : {}),
  };
}
