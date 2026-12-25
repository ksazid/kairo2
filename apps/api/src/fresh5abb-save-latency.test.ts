/**
 * Extra batch clinic save 20.3s (>20s gate): sequential save-all
 * burned a full Canvix timeout on every draft and waited for the
 * slowest brand-photo candidate on every draft.
 */
import { describe, expect, it, vi } from "vitest";
import {
  canvixCircuitOpen, renderTemplateMedia, resetCanvixCircuitForTests,
} from "./template-media";

const jpeg = Buffer.from([0xff, 0xd8, 0xff, 0x00]);
const saver = () => ({
  saveGeneratedImage: vi.fn(async (_a: string, _w: string, _b: string, input: any) =>
    ({ id: input.id })),
}) as any;
const input = { id: "hero-dish", brandName: "Acme Dental", headline: "Dental implants in Sliema" };

describe("extra-batch save latency path", () => {
  it("Canvix failure opens circuit: next drafts skip Canvix, Satori immediately", async () => {
    resetCanvixCircuitForTests();
    const config = { baseUrl: "https://canvix-latency.example", token: "t", timeoutMs: 3_000 };
    const renderCanvix = vi.fn(async () => { throw new Error("Canvix timeout"); }) as any;
    const render = vi.fn(async () => jpeg) as any;
    const first = await renderTemplateMedia(saver(), "a", "w", "b", input, "r1",
      render, [], { canvixConfig: config, renderCanvix, stockConfig: null });
    expect(first.engine).toBe("satori");
    expect(canvixCircuitOpen(config.baseUrl, Date.now(), config.token)).toBe(true);
    const second = await renderTemplateMedia(saver(), "a", "w", "b", input, "r2",
      render, [], { canvixConfig: config, renderCanvix, stockConfig: null });
    const third = await renderTemplateMedia(saver(), "a", "w", "b", input, "r3",
      render, [], { canvixConfig: config, renderCanvix, stockConfig: null });
    // One Canvix attempt total across the 3-draft save-all, not 3.
    expect(renderCanvix).toHaveBeenCalledTimes(1);
    expect(second.fallbackReason).toContain("circuit open");
    expect(third.engine).toBe("satori");
    resetCanvixCircuitForTests();
  });

  it("brand-photo fetch resolves on first success, not slowest candidate", async () => {
    const render = vi.fn(async () => jpeg) as any;
    const fetchAsset = vi.fn(async (url: string) => {
      if (url.includes("slow")) await new Promise((r) => setTimeout(r, 400));
      return { ok: true, headers: { get: () => "image/jpeg" },
        arrayBuffer: async () => new Uint8Array([1, 2, 3]).buffer };
    }) as any;
    const started = Date.now();
    const out = await renderTemplateMedia(saver(), "a", "w", "b",
      { ...input, imageSource: "owner", brandPhotoUrl: "https://clinic.example/slow-clinic.jpg" },
      "r-photo", render,
      [{ fieldKey: "identity.sector-pack-id", value: "clinics", state: "confirmed" },
       { fieldKey: "identity.website", value: "https://clinic.example", state: "confirmed" },
       { fieldKey: "content.brand-photos",
         value: "https://clinic.example/fast-clinic.jpg", state: "inferred" }],
      { canvixConfig: null, stockConfig: null, fetchAsset });
    expect(Date.now() - started).toBeLessThan(350);
    expect(out.brandPhotoUsed).toBe(true);
  });
});
