/** Fixloop5 Slice B (QA 8a72518 B.2): website writer
 *  production caller end-to-end — onboarding bootstrap
 *  persists confirmed identity.website from the structured
 *  owner-entered website, and a brand-domain photo then
 *  renders labelled "Your photo" through template-media.
 *  Free-text rival URLs never certify; CDN/lookalike photos
 *  stay stock/none. Local only, builder tests. */
import { describe, expect, it, vi } from "vitest";
import { BrandBrainBootstrapService } from "@kairo/domain/brand-brain-bootstrap";
import {
  brandPhotoUrlsFromFields, isBrandDomainPhotoUrl, renderTemplateMedia,
} from "./template-media";

function fakeRepo(brand: Record<string, unknown>) {
  const fields: Array<Record<string, unknown>> = [];
  const sources: Array<Record<string, unknown>> = [];
  const upsert = (field: Record<string, unknown>) => {
    const next = fields.filter((f) => f.fieldKey !== field.fieldKey);
    fields.length = 0; fields.push(...next, field);
    return field;
  };
  const repo = {
    fields, sources,
    getBrandForAccount: async () => brand,
    listBrandBrainFields: async () => fields.map((f) => ({ ...f })),
    listKnowledgeSources: async () => sources.map((s) => ({ ...s })),
    putConfirmedBrandBrainField: async (
      _a: string, _b: string, fieldKey: string,
      input: { section: string; value: string },
    ) => upsert({
      id: `field-${fieldKey}`, workspaceId: "workspace-1", brandId: "brand-1",
      section: input.section, fieldKey, value: input.value,
      state: "confirmed", sourceIds: [], version: 1,
      updatedAt: "2026-12-23T00:00:00.000Z",
    }),
    recordInferredBrandBrainField: async (
      _a: string, _b: string,
      input: { section: string; fieldKey: string; value: string; sourceIds: string[]; evidenceQuote?: string },
    ) => {
      const existing = fields.find((f) => f.fieldKey === input.fieldKey);
      if (existing?.state === "confirmed") return existing;
      return upsert({
        id: `field-${input.fieldKey}`, workspaceId: "workspace-1",
        brandId: "brand-1", section: input.section, fieldKey: input.fieldKey,
        value: input.value, state: "inferred", sourceIds: [...input.sourceIds],
        ...(input.evidenceQuote ? { evidenceQuote: input.evidenceQuote } : {}),
        version: 1, updatedAt: "2026-12-23T00:00:00.000Z",
      });
    },
    createKnowledgeSource: async (
      _a: string, _b: string,
      input: { type: string; status: string; title?: string; sourceUrl?: string },
    ) => {
      const source = {
        id: `source-${sources.length + 1}`, workspaceId: "workspace-1",
        brandId: "brand-1", type: input.type, status: input.status,
        ...(input.title ? { title: input.title } : {}),
        ...(input.sourceUrl ? { sourceUrl: input.sourceUrl } : {}),
        hasPrivateContent: false,
        createdAt: "2026-12-23T00:00:00.000Z",
        updatedAt: "2026-12-23T00:00:00.000Z",
      };
      sources.push(source);
      return source;
    },
  };
  return repo;
}
const reader = {
  read: async (url: string) => ({
    url, title: "Pearl Dental Clinic",
    excerpt: "Pearl Dental Clinic in Mosta offers dental implants and orthodontics for patients.",
    retrievedAt: "2026-12-23T00:00:00.000Z",
  }),
};
const placesDisabled = {
  lookup: async () => ({
    status: "no-match", mode: "disabled", query: "Pearl Dental Clinic",
    attribution: "Places disabled in test", candidates: [], branchOptions: [],
    proposals: [], typedFacts: [], autoConfirmed: [], manualContinues: true,
    cacheHit: false, usage: { receipt: { reason: "disabled" } },
  }),
};
async function renderWith(fields: Array<Record<string, unknown>>, requestId: string) {
  const jpeg = Buffer.from([0xff, 0xd8, 0xff, 0x00]);
  const render = vi.fn(async () => jpeg) as never;
  const saver = { saveGeneratedImage: vi.fn(
    async (_a: string, _w: string, _b: string, input: { id: string }) =>
      ({ id: input.id })) } as never;
  const fetchAsset = vi.fn(async () => ({ ok: true,
    headers: { get: () => "image/jpeg" },
    arrayBuffer: async () => new Uint8Array([1, 2, 3]).buffer })) as never;
  const out = await renderTemplateMedia(saver, "a", "w", "brand-1",
    { id: "hero-dish", brandName: "Pearl Dental", headline: "Dental implants", imageSource: "owner" },
    requestId, render,
    [{ fieldKey: "identity.sector-pack-id", value: "clinics", state: "confirmed" },
      ...fields] as never,
    { canvixConfig: null, stockConfig: null, fetchAsset });
  const label = (render as never as { mock: { calls: Array<Array<{ media?: { label?: string } }>> } })
    .mock.calls[0]?.[0]?.media?.label;
  return { out, label };
}

describe("website writer live path: bootstrap -> Your photo (8a72518 B.2)", () => {
  it("brand-domain photo renders Your photo after onboarding bootstrap", async () => {
    const repo = fakeRepo({
      id: "brand-1", workspaceId: "workspace-1", name: "Pearl Dental Clinic",
      publicSourceUrl: "https://www.pearldental.mt/book",
    });
    const service = new BrandBrainBootstrapService(
      repo as never, undefined, reader, placesDisabled as never);
    const result = await service.build("account-1", "brand-1", {});
    expect(result.brain.find((f) => f.fieldKey === "identity.website"))
      .toMatchObject({ value: "https://pearldental.mt", state: "confirmed" });
    // Extracted brand photos persist beside the website field.
    repo.fields.push({
      fieldKey: "content.brand-photos", section: "content-strategy",
      state: "inferred", value: "https://pearldental.mt/gallery/clinic-pearl.jpg",
    });
    expect(brandPhotoUrlsFromFields(repo.fields as never))
      .toContain("https://pearldental.mt/gallery/clinic-pearl.jpg");
    const { out, label } = await renderWith(repo.fields, "req-fixloop5-own");
    expect(out.brandPhotoUsed).toBe(true);
    expect(out.mediaSource).toBe("brand");
    expect(label).toBe("Your photo");
  });

  it.each([
    "https://res.cloudinary.com/rival/image/upload/clinic.jpg",
    "https://images.unsplash.com/photo-rival",
    "https://pearldental.evil.example/clinic.jpg",
    "https://evil-pearldental.example/clinic.jpg",
    "https://pearldental.mt.evil.example/clinic.jpg",
    "https://rivalclinic.mt/pearldental.jpg",
  ])("CDN/lookalike/competitor photo never Your photo: %s", async (url) => {
    const repo = fakeRepo({
      id: "brand-1", workspaceId: "workspace-1", name: "Pearl Dental Clinic",
      publicSourceUrl: "https://pearldental.mt/",
    });
    const service = new BrandBrainBootstrapService(
      repo as never, undefined, reader, placesDisabled as never);
    await service.build("account-1", "brand-1", {});
    expect(isBrandDomainPhotoUrl(url, repo.fields as never), url).toBe(false);
    repo.fields.push({
      fieldKey: "content.brand-photos", section: "content-strategy",
      state: "inferred", value: url,
    });
    expect(brandPhotoUrlsFromFields(repo.fields as never), url).toEqual([]);
    const { out, label } = await renderWith(
      repo.fields, `req-fixloop5-${url.length}-${url.charCodeAt(9)}`);
    expect(out.brandPhotoUsed, url).toBe(false);
    expect(out.mediaSource, url).not.toBe("brand");
    expect(label, url).not.toBe("Your photo");
  });

  it("free-text rival URL never certifies a photo host", async () => {
    const fields = [
      { fieldKey: "identity.description", section: "identity", state: "confirmed",
        value: "Partnered with https://rivalclinic.mt for referrals in Mosta" },
      { fieldKey: "identity.contact", section: "identity", state: "confirmed",
        value: "https://rivalclinic.mt · +356 2100 0000" },
      { fieldKey: "content.brand-photos", section: "content-strategy",
        state: "inferred", value: "https://rivalclinic.mt/gallery/clinic.jpg" },
    ];
    expect(isBrandDomainPhotoUrl(
      "https://rivalclinic.mt/gallery/clinic.jpg", fields as never)).toBe(false);
    const { out, label } = await renderWith(fields, "req-fixloop5-freetext");
    expect(out.brandPhotoUsed).toBe(false);
    expect(label).not.toBe("Your photo");
  });
});
