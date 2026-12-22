/**
 * Live partial regression (API): claims warning-list fragments
 * truth-blocked restaurant saves; Canvix budget stacked to 41s.
 */
import { describe, expect, it, vi } from "vitest";
import { renderTemplateMedia } from "./template-media";

const jpeg = Buffer.from([0xff, 0xd8, 0xff, 0xd9]);
const palette = { bg: "#ffffff", fg: "#111111", accent: "#c2410c" };
const saver = () => ({
  saveGeneratedImage: vi.fn(async () => ({ id: "media-1" })),
}) as never;
const input = {
  id: "hero-dish", brandName: "Commando", headline: "Fresh fish in Valletta",
  caption: "Fresh fish at Commando in Valletta. Book a table.", palette,
};

describe("live admission save", () => {
  it("claims-to-avoid fragments do not truth-block an ordinary caption", async () => {
    const fields = [{
      fieldKey: "boundaries.claims-to-avoid", state: "confirmed",
      value: "Verify before repeating: best, fresh, Valletta",
    }];
    const out = await renderTemplateMedia(saver(), "a", "w", "b", input, "r",
      (async () => jpeg) as never, fields, { canvixConfig: null });
    expect(out.engine).toBe("satori");
  });

  it("whole claim phrase in caption still blocks", async () => {
    const fields = [{
      fieldKey: "boundaries.claims-to-avoid", state: "confirmed",
      value: "Verify before repeating: best restaurant in Malta",
    }];
    await expect(renderTemplateMedia(saver(), "a", "w", "b",
      { ...input, caption: "The best restaurant in Malta. Book a table." }, "r",
      (async () => jpeg) as never, fields, { canvixConfig: null }))
      .rejects.toThrow(/truth gate|prohibited/);
  });

  it("Canvix receives at most a 4s budget", async () => {
    const renderCanvix = vi.fn(async (_v: unknown, _o: unknown, config: { timeoutMs: number }) => {
      expect(config.timeoutMs).toBeLessThanOrEqual(4_000);
      return { jpeg, designId: "design-1" };
    });
    const out = await renderTemplateMedia(saver(), "a", "w", "b", input, "r",
      (async () => jpeg) as never, [],
      { canvixConfig: { baseUrl: "https://canvix.example", token: "t", timeoutMs: 8_000 },
        renderCanvix: renderCanvix as never });
    expect(out.engine).toBe("canvix");
  });
});
