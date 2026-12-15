import { describe, expect, it } from "vitest";
import {
  DEFAULT_LAYERS, TEMPLATE_CATALOG, brandTemplateKey, filterTemplates, intakeBrief,
  monogram, moveLayer, normalizeWhatsAppNumber, parseBrandTemplates, stockSearchPhrases,
  parseStudioInitial, recommendedTemplates, studioCaption, studioIntent, studioThumbnail, upsertBrandTemplate, whatsAppLink, type StudioDesign,
} from "./template-studio";

const design: StudioDesign = {
  templateId: "hero-dish", styleId: "clean", headline: "Biryani at Naan Bar",
  body: "Slow-cooked, served hot.", cta: "Order today", price: "€10 in store",
  badgeText: "New", badgeShape: "pill", sticker: "star", fontPair: "editorial",
  logoMode: "monogram", focalX: 50, focalY: 40, zoom: 1.2, layers: DEFAULT_LAYERS,
};

describe("template studio catalog", () => {
  it("covers all 38 backend-known pool templates with sector/goal tags", () => {
    expect(TEMPLATE_CATALOG).toHaveLength(38);
    expect(new Set(TEMPLATE_CATALOG.map((x) => x.id)).size).toBe(38);
    expect(TEMPLATE_CATALOG.every((x) => x.sectors.length && x.goal)).toBe(true);
  });
  it("searches and filters by sector, goal and format", () => {
    expect(filterTemplates("price", "", "", "").map((x) => x.id)).toContain("price-anchor");
    expect(filterTemplates("", "clinic", "", "").every((x) => x.sectors.includes("clinic") || x.sectors.includes("all"))).toBe(true);
    expect(filterTemplates("", "", "Footfall", "reel").map((x) => x.id)).toEqual(["walk-in"]);
    expect(filterTemplates("zzzz", "", "", "")).toEqual([]);
  });
});

describe("recommended for your brand (DNA selection)", () => {
  const dukeFields = [
    { fieldKey: "identity.category", value: "Motorcycle stories", state: "confirmed" },
    { fieldKey: "audience.primary", value: "Duke riders", state: "confirmed" },
    { fieldKey: "voice.tone", value: "explained simply", state: "confirmed" },
    { fieldKey: "identity.offers", value: "Secret offer €999 instagram 2026-12-01", state: "suggested" },
  ];
  it("ranks by confirmed sector, fills DNA copy, ignores suggested fields", () => {
    const result = recommendedTemplates("TheDukeMan", dukeFields, true, 6);
    expect(result.sector).toBe("bike-auto");
    expect(result.confirmedFields).toBe(3);
    expect(result.items).toHaveLength(6);
    expect(result.items[0]!.reasons.join(" ")).toContain("bike-auto");
    expect(result.items.map((x) => x.headline + x.body).join(" ")).not.toContain("Secret offer");
    expect(result.items.map((x) => x.template.id)).not.toContain("testimonial-proof");
  });
  it("is honestly sector-neutral with no confirmed DNA", () => {
    const result = recommendedTemplates("New Brand", [], false, 6);
    expect(result.confirmedFields).toBe(0);
    expect(result.sector).toBeUndefined();
    expect(result.items).toHaveLength(6);
  });
});

describe("layers and design folding", () => {
  it("moves layers up/down and clamps at the ends", () => {
    const moved = moveLayer(DEFAULT_LAYERS, "headline", -1);
    expect(moved.map((l) => l.id).indexOf("headline")).toBe(2);
    expect(moveLayer(DEFAULT_LAYERS, "photo", -1)).toBe(DEFAULT_LAYERS);
    expect(moveLayer(DEFAULT_LAYERS, "cta", 1)).toBe(DEFAULT_LAYERS);
  });
  it("caption folds visible headline/body/price/cta and drops hidden layers", () => {
    expect(studioCaption(design)).toBe("Biryani at Naan Bar\nSlow-cooked, served hot.\n€10 in store\nOrder today");
    const hidden = { ...design, layers: DEFAULT_LAYERS.map((l) => l.id === "price" ? { ...l, visible: false } : l) };
    expect(studioCaption(hidden)).not.toContain("€10");
  });
  it("intent records preview-only choices honestly", () => {
    const intent = studioIntent(design, "Morning paper");
    expect(intent).toContain("font=editorial");
    expect(intent).toContain("focal=50,40");
    expect(intent).toContain("layers=photo>logo>badge>headline>body>price>cta");
  });
  it("monogram from brand name", () => {
    expect(monogram("Naan Bar")).toBe("NB");
    expect(monogram("Kinnie")).toBe("K");
    expect(monogram("  ")).toBe("?");
  });
});

describe("save-as-brand-template (localStorage payload)", () => {
  it("parses only valid saved templates and upserts by name", () => {
    expect(parseBrandTemplates(null)).toEqual([]);
    expect(parseBrandTemplates("not json")).toEqual([]);
    expect(parseBrandTemplates(JSON.stringify([{ name: "X", design: { templateId: "nope" } }]))).toEqual([]);
    const entry = { name: "Weekend", savedAt: "2026-12-13T00:00:00Z", design };
    const list = upsertBrandTemplate(upsertBrandTemplate([], entry), { ...entry, savedAt: "later" });
    expect(list).toHaveLength(1);
    expect(parseBrandTemplates(JSON.stringify(list))[0]?.name).toBe("Weekend");
    expect(brandTemplateKey("b1")).toBe("kairo:brand-templates:b1");
  });
  it("stock phrases are owner search terms, empty without a query", () => {
    expect(stockSearchPhrases("", "restaurant")).toEqual([]);
    expect(stockSearchPhrases("biryani", "restaurant")).toContain("biryani restaurant");
  });
});

describe("whatsapp intake", () => {
  it("normalizes numbers and builds wa.me links only for valid numbers", () => {
    expect(normalizeWhatsAppNumber("+356 7900 0000")).toBe("35679000000");
    expect(normalizeWhatsAppNumber("00356 79000000")).toBe("35679000000");
    expect(normalizeWhatsAppNumber("123")).toBe("");
    expect(whatsAppLink("+356 7900 0000", "Hi there")).toBe("https://wa.me/35679000000?text=Hi%20there");
    expect(whatsAppLink("123", "Hi")).toBe("");
  });
  it("brief never invents price/offer and flags owner-stated price", () => {
    const plain = intakeBrief({ brand: "Naan Bar", kind: "photo", description: "New biryani photo. Shot today." });
    expect(plain.title).toBe("New biryani photo");
    expect(plain.caption).not.toMatch(/€|\$/);
    expect(plain.caption).toContain("attach the original photo");
    const priced = intakeBrief({ brand: "Naan Bar", kind: "voice", description: "Weekend deal", price: "€10", cta: "Message us" });
    expect(priced.caption).toContain("Price (owner-stated, verify channel/date): €10");
    expect(priced.caption).toContain("voice note");
  });
});

describe("studio thumbnail brand isolation + change-design seed", () => {
  it("thumbnail shows only the current brand, never a baked sample brand", () => {
    for (const tpl of TEMPLATE_CATALOG) {
      const thumb = studioThumbnail(tpl, "Manouche");
      expect(thumb.brand).toBe("Manouche");
      expect(thumb.monogram).toBe("M");
      expect(JSON.stringify(thumb)).not.toMatch(/Duke/i);
    }
  });
  it("parseStudioInitial validates template/style and caps copy", () => {
    expect(parseStudioInitial({ template: "first-time", headline: "First time at Manouche?", caption: "Start here", cta: "Start here", style: "playful", replace: "1" }))
      .toEqual({ templateId: "first-time", headline: "First time at Manouche?", body: "Start here", cta: "Start here", styleId: "playful", replaceImage: true });
    expect(parseStudioInitial({ template: "nope", style: "neon" })).toBeUndefined();
    expect(parseStudioInitial({})).toBeUndefined();
  });
  it("copy caps cut at a word boundary with ellipsis, never mid-word", () => {
    const seeded = parseStudioInitial({
      template: "first-time",
      headline: `Body treatments ${"and relaxing wellness rituals ".repeat(12)}`,
      caption: `Start with a facial ${"and a calm massage for guests ".repeat(14)}`,
      cta: `Book your relaxing treatment ${"today at the salon ".repeat(6)}`,
    });
    for (const value of [seeded?.headline, seeded?.body, seeded?.cta]) {
      expect(value).toMatch(/…$/);
      expect(value).not.toMatch(/\b(?:and|the|of)…$/);
    }
    expect(seeded!.headline!.length).toBeLessThanOrEqual(241);
    expect(seeded!.body!.length).toBeLessThanOrEqual(301);
    expect(seeded!.cta!.length).toBeLessThanOrEqual(81);
  });
});
