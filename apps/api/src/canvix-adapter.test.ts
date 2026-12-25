import { describe, expect, it, vi } from "vitest";
import sharp from "sharp";
import { CanvixMcpClient, canvixConfigFromEnv, renderCanvixTemplateJpeg, type FetchImpl } from "./canvix-adapter";
import { buildCanvixDesignPlan } from "./canvix-templates";
import { confirmedFactsFromBrandFields, renderTemplateMedia } from "./template-media";
import type { FilledVariant } from "@kairo/domain/restaurant-templates";

const palette = { bg: "#faf7f2", fg: "#1c1a17", accent: "#c2410c" };
const variant: FilledVariant = {
  templateId: "hero-dish", format: "post", variant: 1, layout: "full-bleed",
  media: { source: "placeholder", label: "Add your photo" },
  slots: { brand: "DukeMan Studio", photo: "Add your photo", headline: "City ride or open road?", body: "Plan the ride before you roll.", price: "", cta: "Save this", badge: "Hero" },
  caption: "City ride or open road?", truth: { pass: true, reasons: [] },
};
const jpeg = Buffer.from([0xff, 0xd8, 0xff, 0x00]);
const saver = () => ({ saveGeneratedImage: vi.fn(async (_a: string, _w: string, _b: string, input: any) => ({ id: input.id })) }) as any;

async function fakeCanvixFetch(calls: Array<{ name: string; args: any }>): Promise<FetchImpl> {
  const png = await sharp({ create: { width: 1080, height: 1350, channels: 3, background: "#faf7f2" } }).png().toBuffer();
  return async (_url, init) => {
    const body = JSON.parse(String(init.body));
    const { name, arguments: args } = body.params;
    calls.push({ name, args });
    const content = name === "create_design"
      ? [{ type: "text", text: JSON.stringify({ design_id: "design-1", width: args.width, height: args.height }) }]
      : name === "export_design"
        ? [{ type: "image", data: png.toString("base64"), mimeType: "image/png" }, { type: "text", text: "PNG export" }]
        : [{ type: "text", text: JSON.stringify({ ok: true, design_id: args.design_id }) }];
    return { ok: true, status: 200, json: async () => ({ jsonrpc: "2.0", id: body.id, result: { content } }) };
  };
}

describe("canvix config", () => {
  it("disabled without env, so production falls back to Satori", () => {
    expect(canvixConfigFromEnv({})).toBeNull();
    expect(canvixConfigFromEnv({ KAIRO_CANVIX_BASE_URL: "https://canvix.example" })).toBeNull();
    expect(canvixConfigFromEnv({ KAIRO_CANVIX_BASE_URL: "http://evil.example", KAIRO_CANVIX_MCP_TOKEN: "x" })).toBeNull();
    expect(canvixConfigFromEnv({ KAIRO_CANVIX_BASE_URL: "https://canvix.example/", KAIRO_CANVIX_MCP_TOKEN: "cvx_scoped" }))
      // Default budget capped at 8s (gaps2 save-latency guard).
      .toMatchObject({ baseUrl: "https://canvix.example", token: "cvx_scoped", timeoutMs: 8000 });
  });
});

describe("canvix overall render deadline", () => {
  it("timeout bounds the whole render, not each MCP step", async () => {
    let calls = 0;
    const slow: FetchImpl = async (_url, init) => {
      calls++;
      await new Promise((resolve, reject) => {
        const timer = setTimeout(resolve, 40);
        (init.signal as AbortSignal | undefined)?.addEventListener("abort", () => {
          clearTimeout(timer); reject(new Error("aborted"));
        });
      });
      return { ok: true, status: 200, json: async () => ({ result: { content: [{ type: "text", text: "{}" }] } }) };
    };
    const client = new CanvixMcpClient({ baseUrl: "https://canvix.example", token: "cvx_scoped", timeoutMs: 70 }, slow);
    await client.callTool("create_design", {});
    await expect(client.callTool("set_background", {})).rejects.toThrow(/budget|abort/i);
    expect(calls).toBeLessThanOrEqual(2);
  });
});

describe("kairo-owned canvix template plan", () => {
  it("visibly designed: brand row, photo slot, headline, body, CTA pill", () => {
    const plan = buildCanvixDesignPlan(variant, { palette });
    expect(plan).toMatchObject({ width: 1080, height: 1350 });
    expect(plan.photoRect).toMatchObject({ x: 72, width: 936 });
    const texts = plan.steps.filter((s) => s.tool === "add_text").map((s) => s.args.text);
    expect(texts).toContain("DukeMan Studio");
    expect(texts).toContain("City ride or open road?");
    expect(texts).toContain("Save this");
    expect(plan.steps.some((s) => s.tool === "add_shape" && s.args.shape === "ellipse")).toBe(true);
  });
  it("every existing layout maps to a plan", () => {
    for (const layout of ["full-bleed", "split", "editorial", "price-badge", "carousel-list", "quote"] as const) {
      const plan = buildCanvixDesignPlan({ ...variant, layout }, { palette });
      expect(plan.steps.length).toBeGreaterThan(5);
    }
  });
});

describe("canvix adapter (mocked MCP)", () => {
  it("creates layered design, exports PNG, returns JPEG + design id", async () => {
    const calls: Array<{ name: string; args: any }> = [];
    const out = await renderCanvixTemplateJpeg(variant, { palette },
      { baseUrl: "https://canvix.example", token: "cvx_scoped", timeoutMs: 5000 }, await fakeCanvixFetch(calls));
    expect(out.designId).toBe("design-1");
    expect(out.jpeg[0]).toBe(0xff); expect(out.jpeg[1]).toBe(0xd8);
    expect(calls.map((c) => c.name)).toEqual([
      "create_design", "set_background",
      ...buildCanvixDesignPlan(variant, { palette }).steps.map((s) => s.tool),
      "export_design",
    ]);
    expect(calls[0]!.args).toMatchObject({ width: 1080, height: 1350 });
  });
  it("composites private owner photo locally; photo never sent to Canvix", async () => {
    const calls: Array<{ name: string; args: any }> = [];
    const photo = await sharp({ create: { width: 400, height: 300, channels: 3, background: "#123456" } }).jpeg().toBuffer();
    const out = await renderCanvixTemplateJpeg(variant, { palette, imageSource: "owner", photoBytes: photo },
      { baseUrl: "https://canvix.example", token: "cvx_scoped", timeoutMs: 5000 }, await fakeCanvixFetch(calls));
    expect(out.jpeg.length).toBeGreaterThan(1000);
    expect(JSON.stringify(calls)).not.toContain("add_image");
    expect(JSON.stringify(calls)).not.toContain(photo.toString("base64").slice(0, 40));
  });
});

describe("truth gate before render (both engines)", () => {
  const input = { id: "hero-dish", brandName: "Naan Bar", headline: "Warm naan. Bold flavour.", palette };
  it("rejects unsupported claim and renders nothing", async () => {
    const render = vi.fn(async () => jpeg) as any;
    await expect(renderTemplateMedia(saver(), "a", "w", "b",
      { ...input, headline: "The best local naan" }, "r", render, [], { canvixConfig: null }))
      .rejects.toThrow(/truth gate.*unsupported claim/);
    expect(render).not.toHaveBeenCalled();
  });
  it("rejects price without channel+date; accepts provenanced confirmed offer", async () => {
    const render = vi.fn(async () => jpeg) as any;
    await expect(renderTemplateMedia(saver(), "a", "w", "b",
      { ...input, price: "€10" }, "r", render, [], { canvixConfig: null }))
      .rejects.toThrow(/price without channel\+date/);
    const fields = [{ fieldKey: "identity.offers", value: "Chicken Biryani €10 on Instagram, 2026-12-03", state: "confirmed" }];
    const out = await renderTemplateMedia(saver(), "a", "w", "b",
      { ...input, price: "€10" }, "r", render, fields, { canvixConfig: null });
    expect(out.engine).toBe("satori");
    expect(render.mock.calls.at(-1)[0].slots.price).toBe("€10");
  });
  it("owner-confirmed residual price passes save truth gate (Fresco regression)", async () => {
    const fields = [{ fieldKey: "identity.offers", value: "Fish platter for two — €65 (owner · 2026-12-21)", state: "confirmed" }];
    expect(confirmedFactsFromBrandFields("Fresco's", fields).offers?.[0]).toMatchObject({ price: "€65", channel: "owner" });
    const out = await renderTemplateMedia(saver(), "a", "w", "b",
      { ...input, headline: "Fish platter for two — €65", price: "€65" }, "r", (async () => jpeg) as any, fields, { canvixConfig: null });
    expect(out.engine).toBe("satori");
  });
  it("unconfirmed fields do not provenance a price or claim", async () => {
    const fields = [{ fieldKey: "identity.offers", value: "Biryani €10 Instagram 2026-12-03", state: "suggested" }];
    expect(confirmedFactsFromBrandFields("Naan Bar", fields).offers).toEqual([]);
    await expect(renderTemplateMedia(saver(), "a", "w", "b",
      { ...input, price: "€10" }, "r", (async () => jpeg) as any, fields, { canvixConfig: null }))
      .rejects.toThrow(/truth gate/);
  });
  it("rejects owner-prohibited wording", async () => {
    const fields = [{ fieldKey: "voice.prohibited-wording", value: "cheap eats", state: "confirmed" }];
    await expect(renderTemplateMedia(saver(), "a", "w", "b",
      { ...input, headline: "Cheap eats in Valletta" }, "r", (async () => jpeg) as any, fields, { canvixConfig: null }))
      .rejects.toThrow(/prohibited wording/);
  });
});

describe("engine selection + fallback", () => {
  const input = { id: "hero-dish", brandName: "Naan Bar", headline: "Warm naan. Bold flavour.", palette };
  const config = { baseUrl: "https://canvix.example", token: "cvx_scoped", timeoutMs: 5000 };
  it("uses Canvix when configured and reports engine + design id", async () => {
    const render = vi.fn(async () => jpeg) as any;
    const renderCanvix = vi.fn(async () => ({ jpeg, designId: "design-9" })) as any;
    const out = await renderTemplateMedia(saver(), "a", "w", "b", input, "r", render, [], { canvixConfig: config, renderCanvix });
    expect(out).toMatchObject({ engine: "canvix", designId: "design-9" });
    expect(render).not.toHaveBeenCalled();
  });
  it("falls back to Satori on Canvix failure and says why", async () => {
    const render = vi.fn(async () => jpeg) as any;
    const renderCanvix = vi.fn(async () => { throw new Error("Canvix export_design failed (503)"); }) as any;
    const out = await renderTemplateMedia(saver(), "a", "w", "b", input, "r", render, [], { canvixConfig: config, renderCanvix });
    expect(out.engine).toBe("satori");
    expect(out.fallbackReason).toContain("503");
    expect(render).toHaveBeenCalledOnce();
  });
  it("unconfigured Canvix = Satori, no fallback reason", async () => {
    const out = await renderTemplateMedia(saver(), "a", "w", "b", input, "r",
      (async () => jpeg) as any, [], { canvixConfig: null });
    expect(out).toMatchObject({ engine: "satori" });
    expect(out.fallbackReason).toBeUndefined();
  });
});

describe("visual acceptance (grid crop, reuse, placeholder)", () => {
  it("carousel plan keeps brand/headline/CTA inside grid side-crop (x 135..945)", () => {
    const plan = buildCanvixDesignPlan(
      { ...variant, templateId: "menu-tour", format: "carousel", layout: "carousel-list",
        slots: { ...variant.slots, headline: "Duke 390 pre-ride checklist", body: "Tyre pressure \u2022 Chain \u2022 Lights \u2022 Fuel" } },
      { palette });
    for (const step of plan.steps) {
      const x = Number(step.args.x ?? 0), w = Number(step.args.width ?? 0);
      expect(x).toBeGreaterThanOrEqual(135);
      expect(x + w).toBeLessThanOrEqual(945);
    }
    const texts = plan.steps.filter((s) => s.tool === "add_text").map((s) => s.args.text);
    expect(texts).toContain("DukeMan Studio");
    expect(texts).toContain("Tyre pressure");
    expect(texts).toContain("Chain");
    expect(plan.photoRect!.height).toBeGreaterThanOrEqual(240);
    const ctaStep = plan.steps.find((s) => s.args.text === "Save this")!;
    const lastItem = plan.steps.filter((s) => ["Tyre pressure","Chain","Lights","Fuel"].includes(String(s.args.text))).at(-1)!;
    expect(Number(lastItem.args.y) + 76).toBeLessThanOrEqual(Number(ctaStep.args.y));
  });
  it("reel plan keeps brand + photo + headline inside centre-square grid crop (y 420..1500)", () => {
    const plan = buildCanvixDesignPlan(
      { ...variant, templateId: "first-bite", format: "reel", layout: "split" }, { palette });
    const brandStep = plan.steps.find((s) => s.args.text === "DukeMan Studio")!;
    const headlineStep = plan.steps.find((s) => s.args.text === variant.slots.headline)!;
    expect(Number(brandStep.args.y)).toBeGreaterThanOrEqual(420);
    expect(Number(headlineStep.args.y)).toBeLessThan(1500);
    if (plan.photoRect) expect(plan.photoRect.y).toBeGreaterThanOrEqual(420);
  });
  it("placeholder wording is sector-neutral (no dish wording for a bike brand)", () => {
    const plan = buildCanvixDesignPlan(variant, { palette });
    expect(JSON.stringify(plan).toLowerCase()).not.toContain("dish");
    expect(plan.steps.some((s) => s.args.text === "Add your photo")).toBe(true);
  });
  it("rejects previously rendered template artwork as photo (wrong-headline reuse)", async () => {
    await expect(renderTemplateMedia(saver(), "a", "w", "b",
      { id: "first-time", brandName: "DukeMan Studio", headline: "New to DukeMan?", photoMediaId: "template-abc123" },
      "r", (async () => jpeg) as any, [], { canvixConfig: null }))
      .rejects.toThrow(/previously rendered template artwork/);
  });
  it("owner photo is composited in Satori fallback too (photoDataUri reaches renderer)", async () => {
    const home = { ...saver(), readCarouselPhoto: vi.fn(async () => ({ bytes: new Uint8Array([1, 2, 3]), mimeType: "image/jpeg" })),
      requireAssets: vi.fn(async () => [{ id: "photo-1", name: "mine.jpg", kind: "image", source: "uploaded" }]) } as any;
    const render = vi.fn(async () => jpeg) as any;
    await renderTemplateMedia(home, "a", "w", "b",
      { id: "hero-dish", brandName: "DukeMan Studio", headline: "City ride or open road?", photoMediaId: "photo-1", imageSource: "owner" },
      "r", render, [], { canvixConfig: null });
    expect(render.mock.calls[0][2].photoDataUri).toMatch(/^data:image\/jpeg;base64,/);
    expect(render.mock.calls[0][0].media.source).toBe("owner");
  });
});

describe("template pool geometry (all 41, grid-crop safe)", () => {
  it("every pool template plans inside its format crop with badge + brand + CTA", async () => {
    const { RESTAURANT_TEMPLATES } = await import("@kairo/domain/restaurant-templates");
    for (const tpl of RESTAURANT_TEMPLATES) {
      const plan = buildCanvixDesignPlan(
        { ...variant, templateId: tpl.id, format: tpl.format, layout: tpl.layout,
          slots: { ...variant.slots, badge: tpl.badge, body: "Tyre pressure \u2022 Chain \u2022 Lights \u2022 Fuel" } },
        { palette: tpl.palette });
      const texts = plan.steps.filter((s) => s.tool === "add_text");
      expect(texts.map((s) => s.args.text)).toContain(tpl.badge);
      expect(texts.map((s) => s.args.text)).toContain("DukeMan Studio");
      const cta = texts.find((s) => s.args.text === "Save this")!;
      if (tpl.format === "carousel") for (const s of plan.steps) {
        if (Number(s.args.width ?? 0) >= 1080) continue;
        expect(Number(s.args.x ?? 0)).toBeGreaterThanOrEqual(135);
        expect(Number(s.args.x ?? 0) + Number(s.args.width ?? 0)).toBeLessThanOrEqual(945);
      }
      if (tpl.format === "reel") {
        expect(Number(cta.args.y)).toBeLessThan(1500);
        if (plan.photoRect) expect(plan.photoRect.y).toBeGreaterThanOrEqual(420);
      }
      if (tpl.format === "post") {
        const brand = texts.find((s) => s.args.text === "DukeMan Studio")!;
        expect(Number(brand.args.y)).toBeGreaterThanOrEqual(135);
        expect(Number(cta.args.y) + 56).toBeLessThanOrEqual(1215);
      }
    }
  });
  it("mocked adapter renders one per format at pool dimensions", async () => {
    for (const [id, format, layout, h] of [
      ["checklist-post", "post", "checklist", 1350],
      ["myth-fact-carousel", "carousel", "myth-fact", 1080],
      ["tip-reel", "reel", "tip", 1920],
    ] as const) {
      const calls: Array<{ name: string; args: any }> = [];
      const out = await renderCanvixTemplateJpeg(
        { ...variant, templateId: id, format, layout }, { palette },
        { baseUrl: "https://canvix.example", token: "cvx_scoped", timeoutMs: 5000 },
        await fakeCanvixFetch(calls));
      expect(out.designId).toBe("design-1");
      expect(calls[0]!.args).toMatchObject({ width: 1080, height: h });
    }
  });
});
describe("batch2 headline geometry",()=>{
 it("photo-hero long headline/body never pushes CTA/attribution off canvas",()=>{
  const plan=buildCanvixDesignPlan({...variant,templateId:"photo-hero-post",layout:"photo-hero",slots:{...variant.slots,headline:"A very long headline that would wrap over three lines and collide with the visit pill below it",body:"Supporting body copy that is also long enough to wrap several lines and push everything down the panel",cta:"Visit us",photo:"Photo by Jane Doe on Unsplash"}},{palette,imageSource:"stock",hasPhoto:true});
  const texts=plan.steps.filter(s=>s.tool==="add_text");
  for(const t of texts) expect(Number(t.args.y)).toBeLessThan(plan.height-20);
  const cta=texts.find(t=>t.args.text==="Visit us"); expect(Number(cta?.args.y)).toBeLessThanOrEqual(plan.height-238+16);
 });
});
