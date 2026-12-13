import { describe, expect, it, vi } from "vitest";
import { renderTemplateMedia } from "./template-media";

const jpeg = Buffer.from([0xff, 0xd8, 0xff, 0x00]);
function saver() {
  const saveGeneratedImage = vi.fn(async (_a: string, _w: string, _b: string, input: any) => ({ id: input.id }));
  return { saveGeneratedImage } as any;
}
describe("template media render", () => {
  it("renders post JPEG, saves to library, returns attachable id deterministically", async () => {
    const home = saver(); const render = vi.fn(async () => jpeg) as any;
    const input = { id: "hero-dish", brandName: "Naan Bar", headline: "Biryani at Naan Bar", palette: { bg: "#101014", fg: "#f4f3ef", accent: "#c2410c" } };
    const a = await renderTemplateMedia(home, "a", "w", "b", input, "req-1", render);
    const b = await renderTemplateMedia(home, "a", "w", "b", input, "req-1", render);
    expect(a.mediaAssetIds).toEqual([a.coverMediaId]); expect(b.coverMediaId).toBe(a.coverMediaId);
    expect(render.mock.calls[0][2]).toEqual(input.palette);
    expect(home.saveGeneratedImage.mock.calls[0][3]).toMatchObject({ mimeType: "image/jpeg", bytes: jpeg });
  });
  it("reel renders cover to library but does not attach image as video", async () => {
    const out = await renderTemplateMedia(saver(), "a", "w", "b", { id: "first-bite", brandName: "Naan Bar", headline: "First bite" }, "req-2", (async () => jpeg) as any);
    expect(out).toMatchObject({ mediaAssetIds: [], format: "reel" }); expect(out.coverMediaId).toMatch(/^template-/);
  });
  it("rejects unknown template and bad palette falls back", async () => {
    await expect(renderTemplateMedia(saver(), "a", "w", "b", { id: "nope", brandName: "X", headline: "Y" }, "r", (async () => jpeg) as any)).rejects.toThrow(/known template/);
    const render = vi.fn(async () => jpeg) as any;
    await renderTemplateMedia(saver(), "a", "w", "b", { id: "hero-dish", brandName: "X", headline: "Y", palette: { bg: "red" } }, "r", render);
    expect(render.mock.calls[0][2].bg).toMatch(/^#/);
  });
  it("real renderer produces JPEG", async () => {
    const out = await renderTemplateMedia(saver(), "a", "w", "b", { id: "menu-tour", brandName: "Naan Bar", headline: "A tour of Naan Bar" }, "req-3");
    expect(out.mediaAssetIds).toHaveLength(1);
  }, 30000);
});
