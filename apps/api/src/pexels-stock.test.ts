import { describe, expect, it } from "vitest";
import { parsePexelsPhotos, pickDistinctStock, pexelsConfigFromEnv, searchSectorStock, PEXELS_FIXTURE, SECTOR_STOCK_QUERIES } from "./pexels-stock";
import { buildCanvixDesignPlan } from "./canvix-templates";
import type { FilledVariant } from "@kairo/domain/restaurant-templates";

describe("pexels stock supply", () => {
  it("missing key disables honestly", async () => {
    expect(pexelsConfigFromEnv({})).toBeNull();
    const r = await searchSectorStock("clinics", 3, null);
    expect(r.assets).toEqual([]); expect(r.disabled).toMatch(/KAIRO_PEXELS_API_KEY/);
  });
  it("parses fixture, rejects before/after, licence+label recorded", () => {
    const assets = parsePexelsPhotos(PEXELS_FIXTURE, "clinics", "smile");
    expect(assets.map((a) => a.providerId)).toEqual([101, 101]);
    expect(assets[0]!.licence).toMatch(/Pexels License/);
    expect(assets[0]!.label).toMatch(/Sample imagery/);
    expect(pickDistinctStock(assets, 3)).toHaveLength(1);
  });
  it("all 6 demo sectors have queries (salon/fitness split + legacy combined); search uses key header", async () => {
    expect(Object.keys(SECTOR_STOCK_QUERIES)).toHaveLength(7);
    expect(SECTOR_STOCK_QUERIES["salons-spas"]).toBeTruthy();
    expect(SECTOR_STOCK_QUERIES["fitness-coaching"]).toBeTruthy();
    let auth = "";
    const r = await searchSectorStock("clinics", 1, { apiKey: "test-key" }, async (_u, init) => {
      auth = init?.headers?.Authorization ?? "";
      return { ok: true, status: 200, json: async () => PEXELS_FIXTURE };
    });
    expect(auth).toBe("test-key"); expect(r.assets).toHaveLength(1);
  });
  it("canvix photo-hero geometry: photo top, panel below, sample label", () => {
    const variant = { templateId: "photo-hero-post", format: "post", variant: 1, layout: "photo-hero",
      media: { source: "stock", label: "Sample imagery · Licensed stock" },
      slots: { brand: "Savina Clinic", photo: "Sample imagery", headline: "Implants, planned first", body: "Assessment first.", price: "", cta: "Book a consultation", badge: "Sample concept" },
      caption: "x", truth: { pass: true, reasons: [] } } as FilledVariant;
    const plan = buildCanvixDesignPlan(variant, { palette: { bg: "#ffffff", fg: "#102a43", accent: "#b9975b" }, imageSource: "stock", hasPhoto: true });
    expect(plan.photoRect).toEqual({ x: 0, y: 0, width: 1080, height: 756 });
    expect(plan.steps.some((s) => String(s.args.text ?? "").includes("Sample imagery"))).toBe(true);
    const headlineStep = plan.steps.find((s) => s.args.text === "Implants, planned first")!;
    const ctaStep = plan.steps.find((s) => s.args.text === "Book a consultation")!;
    const attrStep = plan.steps.find((s) => String(s.args.text ?? "").includes("Not official content"))!;
    expect(Number(ctaStep.args.y)).toBeGreaterThan(Number(headlineStep.args.y) + 68);
    expect(Number(attrStep.args.y)).toBeGreaterThan(Number(ctaStep.args.y) + 72);
  });
});
