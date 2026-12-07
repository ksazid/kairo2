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

function fixture(draft = project(), templateId = "kairo-editorial-v1", accent = [255, 122, 33]) {
  const putPrivateObject = vi.fn<CreativeObjectStorePort["putPrivateObject"]>(async (i) => ({ objectId: i.objectKey }));
  const saveRenderedVersion = vi.fn<PgCarouselStudioStore["saveRenderedVersion"]>();
  const getRenderSource = vi.fn().mockResolvedValue({
    workspaceId: "workspace-1", brandId: "brand-1", revision: 3, version: 1, templateId,
    project: draft, style: { background: [23, 25, 30], foreground: [245, 241, 232], accent },
  });
  const service = new CarouselRenderService({ getRenderSource, saveRenderedVersion } as unknown as PgCarouselStudioStore, { putPrivateObject }, "fixture");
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
