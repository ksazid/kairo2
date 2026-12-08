import { createHash } from "node:crypto";
import { buildPrivateCarouselVersion, stageExactCarouselImport } from "./carousel-import-staging";
import type { CarouselImportStagingPorts } from "./carousel-import-staging";
import type { PgCarouselStudioStore } from "./carousel-studio-postgres";

type Scope = Parameters<CarouselImportStagingPorts["resolve"]>[0];
export type TrustedCarouselImportManifest = NonNullable<Awaited<ReturnType<CarouselImportStagingPorts["resolve"]>>>["trusted"]
  & Readonly<{ captionSha256:string; destinationRef:string; reviewedProjectSha256?:string }>;
type Slides = Parameters<typeof stageExactCarouselImport>[2];
type Writes = ReturnType<typeof buildPrivateCarouselVersion> extends Promise<infer T>
  ? T extends { objects: infer O } ? O : never : never;

/** Internal/private only. The trusted manifest loader and the bounded private writer are server dependencies. */
export class PrivateCarouselImportService {
  constructor(
    private readonly studio: Pick<PgCarouselStudioStore,"getPrivateImportBinding"|"savePendingImportedVersion"|"saveReviewedImportedVersion">,
    private readonly loadTrustedManifest: (scope:Scope) => Promise<TrustedCarouselImportManifest|null>,
    private readonly writer: { provider:string; ensurePrivateBatch(scope:Scope,objects:Writes):Promise<void> },
  ) {}

  async stage(scope:Scope,slides:Slides) {
    let verified: TrustedCarouselImportManifest | undefined;
    return stageExactCarouselImport({
      resolve:async requested=>{
        const trusted=await this.loadTrustedManifest(requested);
        if(!trusted || trusted.draft.workspaceId!==requested.workspaceId ||
            trusted.draft.brandId!==requested.brandId || trusted.draft.projectId!==requested.projectId) return null;
        const current=await this.studio.getPrivateImportBinding(requested.accountId,requested.brandId,requested.projectId, trusted.draft.channelAccountId);
        if(!current || current.destinationRef!==trusted.destinationRef ||
            createHash("sha256").update(current.caption,"utf8").digest("hex")!==trusted.captionSha256 ||
            current.slideIds.length!==trusted.slides.length ||
            current.slideIds.some((id,i)=>id!==trusted.slides[i]?.slideId)) return null;
        verified=trusted;
        return {current,trusted};
      },
      savePrivateOnce:async (requested,bundle)=>{
        // Carousel Studio assigns the next committed version under lock.
        const {objects,record}=await buildPrivateCarouselVersion(bundle,1,this.writer.provider);
        if(!verified) throw new Error("Missing verified carousel manifest.");
        const {captionSha256,destinationRef}=verified;
        await this.writer.ensurePrivateBatch(requested,objects);
        const binding={contentVersionId:bundle.draft.contentVersionId,channelAccountId:bundle.draft.channelAccountId,captionSha256,destinationRef};
        if(verified.reviewedProjectSha256) {
          return this.studio.saveReviewedImportedVersion(requested.accountId,requested.brandId,requested.projectId,record,
            {...binding,reviewedProjectSha256:verified.reviewedProjectSha256});
        }
        return this.studio.savePendingImportedVersion(requested.accountId,requested.brandId,requested.projectId,record,binding);
      },
    },scope,slides);
  }
}
