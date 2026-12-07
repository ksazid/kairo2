import { describe, expect, it, vi } from "vitest";
import sharp from "sharp";
import type { CarouselProject } from "@kairo/domain/carousel-project";
import type { CreativeObjectStorePort } from "@kairo/worker/creative-renderer";
import { CarouselRenderService } from "./carousel-render-service";
import type { PgCarouselStudioStore } from "./carousel-studio-postgres";
import { EDITORIAL_CAROUSEL_VERSION } from "./editorial-carousel-renderer";

function project(): CarouselProject {
  const title = "Same bike. Two frames.";
  const cta = "Try it when you’re safely parked.";
  const claim = ["claim-one"];
  return {
    schemaVersion: 1, format: "carousel", structure: "listicle", coverHook: title,
    slides: [
      { id: "cover", role: "hook", headline: title, body: "A simple camera exercise for your next stop.", supportingClaimIds: claim },
      { id: "tip", role: "list-item", headline: "Move, don’t zoom.", body: "Wide angle & a clearer background < no new equipment.", supportingClaimIds: claim },
      { id: "finish", role: "cta", headline: "Pick the cleaner frame.", body: cta, supportingClaimIds: claim },
    ],
    cta, caption: "Same bike. Same stop.", supportingClaimIds: claim,
  };
}

function fixture(draft = project(), templateId = "kairo-editorial-v1", accent = [255, 122, 33], photoSource?: ConstructorParameters<typeof CarouselRenderService>[3]) {
  const putPrivateObject = vi.fn<CreativeObjectStorePort["putPrivateObject"]>(async (i) => ({ objectId: i.objectKey }));
  const saveRenderedVersion = vi.fn<PgCarouselStudioStore["saveRenderedVersion"]>();
  const getRenderSource = vi.fn().mockResolvedValue({
    workspaceId: "workspace-1", brandId: "brand-1", revision: 3, version: 1, templateId,
    project: draft, style: { background: [23, 25, 30], foreground: [245, 241, 232], accent },
  });
  const service = new CarouselRenderService({ getRenderSource, saveRenderedVersion } as unknown as PgCarouselStudioStore, { putPrivateObject }, "fixture", photoSource);
  return { render: () => service.render("owner", "brand-1", "project-1", 3), putPrivateObject, saveRenderedVersion };
}

describe("Editorial Cards production render pipeline", () => {
  it("uses the actual Barlow renderer and produces the checked private JPEGs and thumbnail", async () => {
    const { render, putPrivateObject, saveRenderedVersion } = fixture();
    await render();
    const [account, brand, projectId, record] = saveRenderedVersion.mock.calls[0]!;
    expect([account, brand, projectId]).toEqual(["owner", "brand-1", "project-1"]);
    expect(record).toMatchObject({ status: "ready", projectRevision: 3, qualityReport: { blockingErrorCount: 0 } });
    expect(record.slides.map(s => s.slideId)).toEqual(["cover", "tip", "finish"]);
    const objects = putPrivateObject.mock.calls.map(([i]) => i);
    expect(objects).toHaveLength(5);
    const cover = objects.find(o => o.contentType === "image/jpeg")!;
    expect(await sharp(cover.bytes).metadata()).toMatchObject({ width: 1080, height: 1350, format: "jpeg" });
    expect(JSON.parse(Buffer.from(objects.at(-1)!.bytes).toString())).toMatchObject({ rendererVersion: EDITORIAL_CAROUSEL_VERSION, projectRevision: 3 });
    const first = record.slides.map(s => s.sha256);
    await render();
    expect(saveRenderedVersion.mock.calls[1]![3].slides.map(s => s.sha256)).toEqual(first);
  });

  it("composites a private Brand photo only on its chosen slide and changes the exact output identity when replaced", async () => {
    const draft = project();
    draft.slides[1]!.imageAssetId = "owned-photo";
    const image = (background: string) => sharp({ create: { width: 720, height: 420, channels: 3, background } }).png().toBuffer();
    let bytes = await image("#ef2148");
    const photoSource = vi.fn(async () => ({ bytes, mimeType: "image/png" }));
    const photos = fixture(draft, undefined, undefined, photoSource);
    const plain = fixture();
    await photos.render();
    await plain.render();
    expect(photoSource).toHaveBeenCalledExactlyOnceWith("owner", "brand-1", "owned-photo", "workspace-1");
    const initial = photos.saveRenderedVersion.mock.calls[0]![3];
    const noPhoto = plain.saveRenderedVersion.mock.calls[0]![3];
    expect(initial.slides[0]!.sha256).toBe(noPhoto.slides[0]!.sha256);
    expect(initial.slides[1]!.sha256).not.toBe(noPhoto.slides[1]!.sha256);
    expect(initial.slides[2]!.sha256).toBe(noPhoto.slides[2]!.sha256);
    const imageBytes = photos.putPrivateObject.mock.calls[1]![0].bytes;
    const pixel = await sharp(imageBytes).extract({ left: 540, top: 1000, width: 1, height: 1 }).raw().toBuffer();
    expect(pixel[0]).toBeGreaterThan(220);
    expect(pixel[1]).toBeLessThan(50);
    await photos.render();
    expect(photos.saveRenderedVersion.mock.calls[1]![3].manifestObjectKey).toBe(initial.manifestObjectKey);
    bytes = await image("#1437ef");
    await photos.render();
    expect(photos.saveRenderedVersion.mock.calls[2]![3].manifestObjectKey).not.toBe(initial.manifestObjectKey);
  });

  it("does not write or silently fall back when a selected Brand photo is unavailable or invalid", async () => {
    const draft = project();
    draft.slides[1]!.imageAssetId = "photo";
    for (const [source, message] of [
      [async () => { throw new Error("storage detail"); }, /^Slide 2: The selected Brand photo is unavailable/],
      [async () => ({ bytes: Buffer.from("not an image"), mimeType: "image/png" }), /^Slide 2: Editorial Cards needs/],
    ] as const) {
      const photo = fixture(draft, undefined, undefined, source);
      await expect(photo.render()).rejects.toThrow(message);
      expect(photo.putPrivateObject).not.toHaveBeenCalled();
      expect(photo.saveRenderedVersion).not.toHaveBeenCalled();
    }
  });

  it("does not use the editorial renderer for Classic projects", async () => {
    const draft = project();
    for (const slide of draft.slides) {
      slide.headline = slide.headline.replaceAll(/[’&<>]/gu, "");
      slide.body = slide.body.replaceAll(/[’&<>]/gu, "");
    }
    draft.cta = draft.cta.replaceAll("’", "");
    const { render, putPrivateObject } = fixture(draft, "kairo-brand");
    await render();
    expect(JSON.parse(Buffer.from(putPrivateObject.mock.calls.at(-1)![0].bytes).toString()).rendererVersion).toMatch(/^kairo-bitmap/);
  });

  it.each([
    ["contrast", (p: CarouselProject) => p, [35, 38, 42], /contrast/i],
    ["unsupported glyph", (p: CarouselProject) => { p.slides[1]!.body = "Motorcycle 🏍"; return p; }, undefined, /characters not supported/],
    ["overflow", (p: CarouselProject) => { p.slides[1]!.body = "Try the next frame and observe the background. ".repeat(40).trim(); return p; }, undefined, /shorten/i],
    ["unresolved attached photo", (p: CarouselProject) => { p.slides[1]!.imageAssetId = "image-one"; return p; }, undefined, /cannot render attached photos/i],
  ] as const)("holds %s before any write", async (_reason, change, accent, message) => {
    const { render, putPrivateObject, saveRenderedVersion } = fixture(change(project()), undefined, accent ? [...accent] : undefined);
    await expect(render()).rejects.toThrow(message);
    expect(putPrivateObject).not.toHaveBeenCalled();
    expect(saveRenderedVersion).not.toHaveBeenCalled();
  });
});
