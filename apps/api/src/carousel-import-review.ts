import { createHash } from "node:crypto";
import type { PgCarouselStudioStore } from "./carousel-studio-postgres";
import { ResourceNotFoundError } from "@kairo/domain";

const maxBytes = 2_000_000;
type SlideRecord = Awaited<ReturnType<PgCarouselStudioStore["getPendingImportedSlide"]>>;
type Reader = {
  // A concrete private reader must enforce this bound during retrieval, not after buffering.
  readBounded(input: {objectKey:string; maxBytes:number}): Promise<Uint8Array>;
  provider:string;
};

export async function readPrivateImportedSlide(
  studio:Pick<PgCarouselStudioStore,"getPendingImportedSlide">,
  reader:Reader,
  query:{accountId:string;brandId:string;projectId:string;versionId:string;position:number},
) {
  const {accountId,brandId,projectId,versionId,position}=query;
  const slide:SlideRecord=await studio.getPendingImportedSlide(accountId,brandId,projectId,versionId,position);
  const scope=createHash("sha256").update(`${slide.workspaceId}\u0000${brandId}`).digest("hex").slice(0,24);
  const prefix=`generated/${scope}/carousel-import/${versionId.slice("carousel-import-".length)}/`;
  const name=`carousel-${String(position+1).padStart(2,"0")}.jpg`;
  if(slide.provider!==reader.provider || slide.objectKey!==prefix+name ||
    !Number.isInteger(slide.sizeBytes) || slide.sizeBytes<1 || slide.sizeBytes>maxBytes) {
    throw new ResourceNotFoundError("Private carousel slide not found");
  }
  const bytes=Buffer.from(await reader.readBounded({objectKey:slide.objectKey,maxBytes:slide.sizeBytes}));
  if(bytes.length!==slide.sizeBytes || createHash("sha256").update(bytes).digest("hex")!==slide.sha256) {
    throw new ResourceNotFoundError("Private carousel slide not found");
  }
  return {bytes,mimeType:"image/jpeg" as const,cacheControl:"private, no-store" as const};
}
