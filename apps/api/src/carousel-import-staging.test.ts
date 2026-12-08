import { createHash } from "node:crypto";
import sharp from "sharp";
import { beforeAll, expect, it, vi } from "vitest";
import { buildPrivateCarouselVersion, stageExactCarouselImport, type CarouselImportStagingPorts } from "./carousel-import-staging";

const scope = { accountId:"account", workspaceId:"workspace", brandId:"brand", projectId:"project" };
const draft = { ...scope, contentVersionId:"version", projectRevision:2, channelAccountId:"instagram" };
type Bundle = Parameters<CarouselImportStagingPorts["savePrivateOnce"]>[1];
let slides: {slideId:string; bytes:Buffer}[];
const hash = (bytes: Buffer) => createHash("sha256").update(bytes).digest("hex");
beforeAll(async () => {
  slides = await Promise.all(["#112233", "#443322"].map(async (background,i) => ({
    slideId: `slide-${i}`, bytes: await sharp({create:{width:1080,height:1350,channels:3,background}}).jpeg().toBuffer(),
  })));
});
function fixture() {
  const staged = new Map<string,Bundle>();
  const trusted = { draft, slides: slides.map(s => ({ slideId:s.slideId, sha256:hash(s.bytes) })) };
  const save = vi.fn(async (_scope: typeof scope,bundle: Bundle) => {
    if (!staged.has(bundle.idempotencyKey)) staged.set(bundle.idempotencyKey,bundle);
    return { id:bundle.idempotencyKey };
  });
  const ports: CarouselImportStagingPorts = { resolve: async () => ({current:draft,trusted}), savePrivateOnce:save };
  return { staged,save,ports,trusted };
}

it("gives concurrent attempts and a fresh caller the same private staging key", async () => {
  const { staged,ports } = fixture();
  const [a,b] = await Promise.all([stageExactCarouselImport(ports,scope,slides),stageExactCarouselImport(ports,scope,slides)]);
  const c = await stageExactCarouselImport({...ports},scope,slides);
  expect(a).toEqual(b);
  expect(b).toEqual(c);
  expect(staged.size).toBe(1);
  const saved = staged.get(a.id);
  expect(saved?.status).toBe("private-staged");
  expect(saved?.slides.map(s => hash(s.bytes))).toEqual(slides.map(s => hash(s.bytes)));
});
it("never asks to stage an out-of-workspace or stale draft", async () => {
  const {ports,save,trusted} = fixture();
  await expect(stageExactCarouselImport(ports,{...scope,workspaceId:"other"},slides)).rejects.toThrow("workspace");
  await expect(stageExactCarouselImport({...ports,resolve:async () => ({current:{...draft,projectRevision:3},trusted})},scope,slides)).rejects.toThrow("changed");
  expect(save).not.toHaveBeenCalled();
});
it("does not save any result when a single slide differs", async () => {
  const {ports,save} = fixture();
  await expect(stageExactCarouselImport(ports,scope,[slides[0]!,{...slides[1]!,bytes:slides[0]!.bytes}])).rejects.toThrow("changed");
  expect(save).not.toHaveBeenCalled();
});

it("prepares scoped existing Carousel Studio records without re-encoding slides or making them publishable",async()=>{
  const {staged,ports} = fixture();
  const {id} = await stageExactCarouselImport(ports,scope,slides);
  const bundle = staged.get(id)!;
  const a = await buildPrivateCarouselVersion(bundle, 3, "private-fixture");
  const b = await buildPrivateCarouselVersion(bundle, 3, "private-fixture");
  expect(a).toEqual(b);
  expect(a.record.status).toBe("rendering");
  expect(a.record.qualityReport.blockingErrorCount).toBe(1);
  expect(a.objects.slice(0,2).map(o=>hash(o.bytes))).toEqual(slides.map(s=>hash(s.bytes)));
  const scopeKey = hash(Buffer.from(`${scope.workspaceId}\u0000${scope.brandId}`)).slice(0,24);
  expect(a.objects.every(o=>o.objectKey.startsWith(`generated/${scopeKey}/carousel-import/${id}/`))).toBe(true);
  expect(a.record.manifestSha256).toBe(hash(a.objects.at(-1)!.bytes));
  const changed = {...bundle,slides:[{...bundle.slides[0]!,bytes:Buffer.from("changed")},...bundle.slides.slice(1)]};
  await expect(buildPrivateCarouselVersion(changed,3,"private-fixture")).rejects.toThrow("bytes changed");
});
