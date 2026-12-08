import { createHash } from "node:crypto";
import sharp from "sharp";
import { beforeAll, describe, expect, it } from "vitest";
import { preflightCarouselImport } from "./carousel-import-preflight";

const draft = { workspaceId: "test-w", brandId: "test-b", contentVersionId: "v1", projectId: "p1",
  projectRevision: 1, channelAccountId: "account-1" };
const hash = (bytes: Buffer) => createHash("sha256").update(bytes).digest("hex");
const trust = (slides: {slideId:string;bytes:Buffer}[]) =>
  ({draft, slides: slides.map(({slideId,bytes}) => ({slideId,sha256:hash(bytes)}))});
let slides: {slideId:string;bytes:Buffer}[];
beforeAll(async () => {
  slides = await Promise.all(["#112233", "#443322"].map(async (background,i) => ({
    slideId: `slide-${i}`, bytes: await sharp({create:{width:1080,height:1350,channels:3,background}}).jpeg().toBuffer(),
  })));
});

describe("private exact-carousel preflight", () => {
  it("keeps the original bytes and positions, without sharing mutable upload buffers", async () => {
    const verified = await preflightCarouselImport(trust(slides), draft, slides);
    expect(verified.map(({bytes,position}) => [hash(bytes),position])).toEqual(slides.map(({bytes},i) => [hash(bytes),i]));
    expect(verified[0]?.bytes).not.toBe(slides[0]?.bytes);
  });
  it("rejects a stale caption version, project revision, account, or workspace", async () => {
    for (const delta of [{contentVersionId:"v2"},{projectRevision:2},{channelAccountId:"other"},{workspaceId:"other"}]) {
      await expect(preflightCarouselImport(trust(slides),{...draft,...delta},slides)).rejects.toThrow("changed");
    }
  });
  it("rejects omitted slides and changed order", async () => {
    await expect(preflightCarouselImport(trust(slides),draft,slides.slice(1))).rejects.toThrow("count");
    await expect(preflightCarouselImport(trust(slides),draft,[...slides].reverse())).rejects.toThrow("order");
  });
  it("rejects substituted bytes without trusting upload labels", async () => {
    const candidate = [{...slides[0]!,bytes:slides[1]!.bytes},slides[1]!];
    await expect(preflightCarouselImport(trust(slides),draft,candidate)).rejects.toThrow("bytes changed");
  });
  it("rejects invalid JPEG bytes even if the stored signature matches", async () => {
    const candidate = [{...slides[0]!,bytes:slides[0]!.bytes.subarray(0,512)},slides[1]!];
    await expect(preflightCarouselImport(trust(candidate),draft,candidate)).rejects.toThrow("readable");
  });
});
