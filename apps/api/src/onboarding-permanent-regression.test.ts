import { describe, expect, it, vi } from "vitest";
import { SourceRouter } from "@kairo/agent-contracts";
import { BrandBrainBootstrapService, type PublicBrandReferenceReader } from "@kairo/domain/brand-brain-bootstrap";
import { WebsiteAdapter } from "./source-adapters";
import { SecureHttpSourceAdapter, SourceIntelligenceBrandReferenceReader } from "./source-intelligence";
import { brandPhotoUrlsFromFields, renderTemplateMedia, upgradeBrandPhotoUrl } from "./template-media";

const NOW = "2026-12-21T00:00:00.000Z";
const typedReader: PublicBrandReferenceReader = {
  read: async (url) => ({
    url, title: "Apex", retrievedAt: NOW,
    excerpt: `Apex dental implants teeth whitening orthodontics in Sliema, Malta. ${"Real clinic content for patients in Malta. ".repeat(10)}`,
    links: [],
    extraction: {
      location: "Sliema, Malta", categories: ["Dental clinic"],
      products: [{ name: "Dental implants" }, { name: "Teeth whitening" }],
      offers: [{ name: "Initial consultation", amount: 50, currency: "EUR", channel: "website", observedAt: NOW, url: "https://apex.example.mt/pricing" }],
      images: [{ url: "https://apex.example.mt/gallery/clinic.jpg", alt: "Clinic" }],
    },
  }),
};

function fakeRepo() {
  const fields: Array<Record<string, any>> = [];
  const sources: Array<Record<string, any>> = [];
  return {
    fields, sources,
    getBrandForAccount: async () => ({ id: "b1", workspaceId: "w1", name: "Apex", publicSourceUrl: "https://apex.example.mt/" }),
    listBrandBrainFields: async () => fields.map((f) => ({ ...f })),
    listKnowledgeSources: async () => sources.map((s) => ({ ...s })),
    listActiveKnowledgeExtractsForBrandBrain: async () => [],
    createKnowledgeSource: async (_a: string, _b: string, input: Record<string, any>) => {
      const source = { id: `src${sources.length + 1}`, workspaceId: "w1", brandId: "b1", hasPrivateContent: false, createdAt: NOW, updatedAt: NOW, ...input };
      sources.push(source); return source;
    },
    recordInferredBrandBrainField: async (_a: string, _b: string, input: Record<string, any>) => {
      const existing = fields.find((f) => f.fieldKey === input.fieldKey);
      const field = { id: existing?.id ?? `f${fields.length + 1}`, workspaceId: "w1", brandId: "b1",
        state: "inferred", version: (existing?.version ?? 0) + 1, updatedAt: NOW, ...input };
      const index = fields.findIndex((f) => f.fieldKey === input.fieldKey);
      if (index >= 0) fields[index] = field; else fields.push(field);
      return field;
    },
    putConfirmedBrandBrainField: async () => { throw new Error("unused"); },
  };
}

describe("permanent regression: typed extraction reader -> bootstrap -> fields", () => {
  it("WebsiteAdapter.normalize and SecureHttp normalize carry offers/images typed", async () => {
    const website = new WebsiteAdapter({ reader: typedReader, maxPages: 1 });
    const raw = await website.fetch({ url: "https://apex.example.mt/", scope: { visibility: "global-public" }, timeoutMs: 5000 });
    const doc = await website.normalize(raw, website.identify(new URL("https://apex.example.mt/")));
    expect(doc.brandExtraction?.offers?.[0]).toMatchObject({ name: "Initial consultation", amount: 50, currency: "EUR", channel: "website" });
    expect(doc.brandExtraction?.images?.[0]?.url).toContain("clinic.jpg");
    expect(doc.images?.[0]?.url).toContain("clinic.jpg");

    const secure = new SecureHttpSourceAdapter(typedReader);
    const secureRaw = await secure.fetch({ url: "https://apex.example.mt/pricing" });
    const secureDoc = await secure.normalize(secureRaw, secure.identify(new URL("https://apex.example.mt/pricing")));
    expect(secureDoc.brandExtraction?.offers?.[0]?.amount).toBe(50);
    expect(secureDoc.images?.[0]?.url).toContain("clinic.jpg");
  });

  it("SourceIntelligence reader returns typed extraction + typed excerpt lines first", async () => {
    const router = new SourceRouter([new WebsiteAdapter({ reader: typedReader, maxPages: 1 })]);
    const reference = await new SourceIntelligenceBrandReferenceReader(router).read("https://apex.example.mt/");
    expect(reference.extraction?.offers?.[0]?.amount).toBe(50);
    expect(reference.extraction?.images?.[0]?.url).toContain("clinic.jpg");
    expect(reference.excerpt.startsWith("Offer: Initial consultation")).toBe(true);
    expect(reference.excerpt).toContain("Brand photos: https://apex.example.mt/gallery/clinic.jpg");
  });

  it("bootstrap fields carry priced offer + brand photos for tokenless Apex", async () => {
    const repo = fakeRepo();
    const router = new SourceRouter([new WebsiteAdapter({ reader: typedReader, maxPages: 1 })]);
    const service = new BrandBrainBootstrapService(repo as never, undefined,
      new SourceIntelligenceBrandReferenceReader(router) as never,
      { lookup: async () => { throw new Error("Places must not run for readable brands"); } } as never);
    const result = await service.build("a1", "b1", { publicReferenceUrl: "https://apex.example.mt/" } as never);
    expect(result.analysis).toBe("analyzed");
    const offers = repo.fields.find((f) => f.fieldKey === "identity.offers");
    const photos = repo.fields.find((f) => f.fieldKey === "content.brand-photos");
    expect(offers?.value).toContain("EUR 50.00 (website · 2026-12-21)");
    expect(photos?.value).toContain("clinic.jpg");
    expect(repo.fields.every((f) => f.state !== "confirmed")).toBe(true);
  });

  it("timeout partial: slow enrichment never blocks the initial reference", async () => {
    const slowReader: PublicBrandReferenceReader = {
      read: async (url) => {
        if (url.includes("/services")) await new Promise((r) => setTimeout(r, 3000));
        return { url, title: "Apex", retrievedAt: NOW,
          excerpt: `Apex dental implants teeth whitening in Sliema. ${"Clinic content. ".repeat(20)}`,
          links: url.endsWith("/") ? ["https://apex.example.mt/services"] : [],
          extraction: { offers: [{ name: "Initial consultation", amount: 50, currency: "EUR", channel: "website", observedAt: NOW }],
            images: [{ url: "https://apex.example.mt/gallery/clinic.jpg" }] } };
      },
    };
    const router = new SourceRouter([new WebsiteAdapter({ reader: slowReader, maxPages: 3 })]);
    const started = Date.now();
    const reference = await new SourceIntelligenceBrandReferenceReader(router).read("https://apex.example.mt/");
    // WebsiteAdapter deadline is the router timeout (8s cap); the slow
    // subpage resolves in parallel, total stays well under serial stack.
    expect(Date.now() - started).toBeLessThan(6000);
    expect(reference.extraction?.offers?.[0]?.amount).toBe(50);
  }, 15000);
});

describe("permanent regression: media preview = saved + save latency", () => {
  const jpeg = Buffer.from([0xff, 0xd8, 0xff, 0x00]);
  const saver = () => ({ saveGeneratedImage: vi.fn(async (_a: string, _w: string, _b: string, input: any) => ({ id: input.id })) }) as any;

  it("http brand photo upgrades to https; private/logo still rejected", () => {
    expect(upgradeBrandPhotoUrl("http://apex.example.mt/gallery/clinic.jpg"))
      .toBe("https://apex.example.mt/gallery/clinic.jpg");
    expect(upgradeBrandPhotoUrl("http://127.0.0.1/gallery/clinic.jpg")).toBeUndefined();
    expect(upgradeBrandPhotoUrl("https://apex.example.mt/logo.png")).toBeUndefined();
    expect(brandPhotoUrlsFromFields([
      { fieldKey: "identity.website", value: "https://apex.example.mt", state: "confirmed" },
      { fieldKey: "content.brand-photos", state: "inferred",
        value: "http://apex.example.mt/gallery/clinic.jpg" }]))
      .toEqual(["https://apex.example.mt/gallery/clinic.jpg"]);
  });

  it("payload brand photo fetched with UA, brandPhotoUsed reported, price in variant", async () => {
    const fetchAsset = vi.fn(async (_url: string, init?: RequestInit) => {
      expect((init?.headers as Record<string, string>)["user-agent"]).toContain("KairoBrandMedia");
      return { ok: true, headers: { get: () => "image/jpeg" },
        arrayBuffer: async () => new Uint8Array([1, 2, 3]).buffer };
    }) as any;
    const render = vi.fn(async () => jpeg) as any;
    const out = await renderTemplateMedia(saver(), "a", "w", "b",
      { id: "hero-dish", brandName: "Apex", headline: "Initial consultation EUR 50.00", price: "EUR 50.00",
        imageSource: "owner", brandPhotoUrl: "http://apex.example.mt/gallery/preview-unique.jpg" },
      "req-brand-photo", render,
      [{ fieldKey: "identity.website", value: "https://apex.example.mt", state: "confirmed" },
       { fieldKey: "identity.offers", value: "Initial consultation — EUR 50.00 (website · 2026-12-21)", state: "confirmed" },
       { fieldKey: "identity.products-services", value: "Dental implants", state: "confirmed" },
       // QA B.1: payload photo must be persisted brand media.
       { fieldKey: "content.brand-photos", value: "https://apex.example.mt/gallery/preview-unique.jpg", state: "inferred" }],
      { canvixConfig: null, stockConfig: null, fetchAsset });
    expect(out.brandPhotoUsed).toBe(true);
    expect(fetchAsset.mock.calls[0][0]).toBe("https://apex.example.mt/gallery/preview-unique.jpg");
    expect(render.mock.calls[0][0].media).toMatchObject({ source: "owner", label: "Your photo" });
    expect(render.mock.calls[0][0].slots.price).toBe("EUR 50.00");
  });

  it("save latency: 3 parallel drafts share one stock search + one asset fetch", async () => {
    const searchStock = vi.fn(async () => ({ assets: [{ url: "https://images.example/shared-latency.jpg", attribution: "Photo by A on Unsplash" }] })) as any;
    const fetchAsset = vi.fn(async () => ({ ok: true, headers: { get: () => "image/jpeg" },
      arrayBuffer: async () => new Uint8Array([1, 2, 3]).buffer })) as any;
    const render = vi.fn(async () => jpeg) as any;
    const fields = [{ fieldKey: "identity.sector-pack-id", value: "hospitality", state: "confirmed" }];
    const started = Date.now();
    const results = await Promise.all([1, 2, 3].map((n) => renderTemplateMedia(saver(), "a", "w", "b",
      { id: "hero-dish", brandName: "Harbour Club", headline: `Draft ${n}`, imageSource: "stock" },
      `req-latency-${n}`, render, fields,
      { canvixConfig: null, stockConfig: { accessKey: "test" } as any, searchStock, fetchAsset })));
    expect(results.every((r) => r.mediaAssetIds.length === 1)).toBe(true);
    expect(searchStock).toHaveBeenCalledTimes(1);
    expect(fetchAsset).toHaveBeenCalledTimes(1);
    expect(Date.now() - started).toBeLessThan(5000);
  });
});
