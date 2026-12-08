import { createHash } from "node:crypto";
import sharp from "sharp";
import type { RenderedVersionInput } from "./carousel-studio-postgres";
import { preflightCarouselImport } from "./carousel-import-preflight";

type BoundDraft = Parameters<typeof preflightCarouselImport>[1];
type Trust = Parameters<typeof preflightCarouselImport>[0];
type Slides = Parameters<typeof preflightCarouselImport>[2];
type ScopedRequest = Readonly<{ accountId: string; workspaceId: string; brandId: string; projectId: string }>;
type ImportBundle = Readonly<{
  idempotencyKey: string;
  draft: BoundDraft;
  status: "private-staged";
  slides: readonly Readonly<{ slideId: string; position: number; sha256: string; bytes: Buffer }>[];
}>;
export type CarouselImportStagingPorts = {
  // Read only within the authenticated route scope; never accept expected hashes from a request body.
  resolve(scope: ScopedRequest): Promise<{ current: BoundDraft; trusted: Trust } | null>;
  // A real adapter must recheck the draft binding in the same transaction, deduplicate by key,
  // and persist private bytes without producing a content approval or a publish command.
  savePrivateOnce(scope: ScopedRequest, bundle: ImportBundle): Promise<{ id: string }>;
};

export async function stageExactCarouselImport(ports: CarouselImportStagingPorts, scope: ScopedRequest, input: Slides) {
  const resolved = await ports.resolve(scope);
  if (!resolved || resolved.current.workspaceId !== scope.workspaceId ||
      resolved.current.brandId !== scope.brandId || resolved.current.projectId !== scope.projectId) {
    throw new Error("No matching carousel draft in this workspace.");
  }
  const { current, trusted } = resolved;
  const draft = { ...current };
  const slides = await preflightCarouselImport(trusted, draft, input);
  const idempotencyKey = carouselImportBundleId(draft, slides);
  return ports.savePrivateOnce(scope, { idempotencyKey, draft, status: "private-staged", slides });
}

/** Used to pin the allowed private storage prefix to the verified draft and ordered images. */
export function carouselImportBundleId(draft:BoundDraft,slides:readonly {slideId:string;position:number;sha256:string}[]) {
  return createHash("sha256").update(JSON.stringify([
    "exact-carousel-import-v1", draft.workspaceId, draft.brandId, draft.projectId,
    draft.projectRevision, draft.contentVersionId, draft.channelAccountId,
    slides.map(s => [s.slideId, s.position, s.sha256]),
  ])).digest("hex");
}

/** Prepare existing Carousel Studio records without writing storage or marking artwork ready. */
export async function buildPrivateCarouselVersion(
  bundle: ImportBundle, version: number, storageProvider: string,
) {
  if (!Number.isSafeInteger(version) || version < 1 || !storageProvider.trim()) {
    throw new Error("Choose a valid carousel version and storage provider.");
  }
  const { draft, idempotencyKey } = bundle;
  const digest = (value: Uint8Array | string) => createHash("sha256").update(value).digest("hex");
  const scope = digest(`${draft.workspaceId}\u0000${draft.brandId}`).slice(0,24);
  const base = `generated/${scope}/carousel-import/${idempotencyKey}`;
  if (!/^[a-f0-9]{64}$/.test(idempotencyKey) || bundle.slides.length < 2) throw new Error("Invalid private staging result.");
  const objects = bundle.slides.map(slide => {
    const bytes = Buffer.from(slide.bytes);
    const sha256 = digest(bytes);
    if (sha256 !== slide.sha256) throw new Error("Verified slide bytes changed before staging.");
    return { objectKey:`${base}/carousel-${String(slide.position + 1).padStart(2,"0")}.jpg`,
      bytes, sha256, mimeType:"image/jpeg" as const };
  });
  const thumbnailBytes = await sharp(objects[0]!.bytes).resize(270,338,{fit:"fill"}).png().toBuffer();
  const thumbnail = {objectKey:`${base}/thumbnail.png`,bytes:thumbnailBytes,sha256:digest(thumbnailBytes),mimeType:"image/png" as const};
  const slides = objects.map(({bytes,...object},index) => ({
    ...object,slideId:bundle.slides[index]!.slideId,position:index,width:1080,height:1350,sizeBytes:bytes.length,
  }));
  const {bytes,...thumbnailObject} = thumbnail;
  const thumbnailRecord = {...thumbnailObject,width:270,height:338,sizeBytes:bytes.length};
  const manifestBytes = Buffer.from(JSON.stringify({schemaVersion:1,format:"carousel",source:"exact-private-import",
    projectId:draft.projectId,projectRevision:draft.projectRevision,contentVersionId:draft.contentVersionId,
    sourceFingerprint:idempotencyKey,slides,thumbnail:thumbnailRecord}));
  const manifest = {objectKey:`${base}/manifest.json`,bytes:manifestBytes,sha256:digest(manifestBytes),mimeType:"application/json" as const};
  const record: RenderedVersionInput = {
    id:`carousel-import-${idempotencyKey}`,version,projectRevision:draft.projectRevision,storageProvider,
    manifestObjectKey:manifest.objectKey,manifestSha256:manifest.sha256,thumbnail:thumbnailRecord,
    slides,status:"rendering",
    qualityReport:{ findings:[{message:"Imported artwork still requires private quality review."}],blockingErrorCount:1 },
  };
  return {objects:[...objects,thumbnail,manifest],record};
}
