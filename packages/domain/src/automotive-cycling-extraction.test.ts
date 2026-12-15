import { describe, expect, it } from "vitest";
import type { BrandBrainFieldDto } from "@kairo/contracts";
import type { KairoRepository } from "./index";
import { BrandBrainBootstrapService, type PublicBrandReferenceReader } from "./brand-brain-bootstrap";
import { hasAutomotiveDealerEvidence, hasCyclingEvidence } from "./brand-field-cleanup";
const NOW = "2026-12-15T00:00:00.000Z";
function harness(name: string, url: string, title: string, excerpt: string) {
  const fields: BrandBrainFieldDto[] = [];
  const repository = {
    getBrandForAccount: async () => ({ id: "brand-1", workspaceId: "workspace-1", name, publicSourceUrl: url }),
    listBrandBrainFields: async () => fields.map((f) => ({ ...f, sourceIds: [...f.sourceIds] })),
    listKnowledgeSources: async () => [{ id: "source-1", workspaceId: "workspace-1", brandId: "brand-1", type: "url", status: "active", sourceUrl: url, createdAt: NOW, updatedAt: NOW }],
    createKnowledgeSource: async () => { throw new Error("exists"); },
    recordInferredBrandBrainField: async (_a: string, _b: string, input: { section: BrandBrainFieldDto["section"]; fieldKey: string; value: string; sourceIds: string[] }) => {
      const field: BrandBrainFieldDto = { id: `field-${input.fieldKey}`, workspaceId: "workspace-1", brandId: "brand-1", section: input.section, fieldKey: input.fieldKey, value: input.value, state: "inferred", sourceIds: [...input.sourceIds], version: 1, updatedAt: NOW };
      fields.splice(0, fields.length, ...fields.filter((i) => i.fieldKey !== input.fieldKey), field);
      return field;
    },
  } as unknown as KairoRepository;
  const reader: PublicBrandReferenceReader = { read: async (u) => ({ url: u, title, excerpt, retrievedAt: NOW,
    extraction: { language: "en-MT", location: "Malta", categories: [], products: [], offers: [] } }) };
  return { fields, service: new BrandBrainBootstrapService(repository, undefined, reader),
    byKey: (k: string) => fields.find((f) => f.fieldKey === k)?.value ?? "" };
}
describe("automotive/cycling extraction (Toyota/Fapi/Magri)", () => {
  it("Toyota Malta: dealer audience, not automotive news readers", async () => {
    const excerpt = "Toyota Malta is the island's Toyota dealer and service centre in Malta. Explore new cars and hybrid models including Yaris Hybrid and C-HR Hybrid, starting from EUR 25,315. Book a test drive at our showroom. Latest news and model updates for drivers in Malta.";
    const h = harness("Toyota Malta", "https://toyota.com.mt/", "Toyota Malta", excerpt);
    await h.service.build("account-1", "brand-1", {});
    expect(hasAutomotiveDealerEvidence(excerpt)).toBe(true);
    expect(h.byKey("identity.sector")).toMatch(/automotive/i);
    expect(h.byKey("identity.category")).toMatch(/dealer/i);
    expect(h.byKey("audience.primary")).toMatch(/drivers|car buyers/i);
    expect(h.byKey("audience.primary")).not.toMatch(/news readers|readers/i);
    expect(h.byKey("identity.products-services")).toMatch(/hybrid|new cars|test drives/i);
    expect(h.byKey("goals.objectives")).toMatch(/test-drive/i);
  });
  it("Fapi Motors: distributor offer from evidenced brands", async () => {
    const excerpt = "Fapi Motors is the exclusive distributor of KTM, Husqvarna and GASGAS motorcycles in Malta, and represents Changan electric vehicles. Visit our showroom in Attard for motorcycles, spare parts and servicing. Contact us to book a test drive.";
    const h = harness("Fapi Motors", "https://fapimotors.com/", "Fapi Motors", excerpt);
    await h.service.build("account-1", "brand-1", {});
    expect(h.byKey("identity.category")).toMatch(/distributor/i);
    expect(h.byKey("identity.products-services")).toMatch(/KTM/);
    expect(h.byKey("identity.products-services")).toMatch(/Husqvarna|motorcycles/i);
    expect(h.byKey("audience.primary")).toMatch(/riders|drivers/i);
  });
  it("Magri Cycles: bicycle shop, not motorcycle/mobility", async () => {
    const excerpt = "Magri Cycles is a specialist bicycle shop in Iklin, Malta, specialising in bicycle sales and repairs since 1889. We stock road bikes, mountain bikes, e-bikes, city bikes and kids bikes, plus cycling accessories, helmets and bicycle servicing.";
    const h = harness("Magri Cycles", "https://magricycles.com/", "Magri Cycles", excerpt);
    await h.service.build("account-1", "brand-1", {});
    expect(hasCyclingEvidence(excerpt)).toBe(true);
    expect(h.byKey("identity.category")).toMatch(/bicycle shop/i);
    expect(h.byKey("audience.primary")).toMatch(/cyclists/i);
    expect(h.byKey("identity.products-services")).toMatch(/road bikes|e-bikes/i);
    expect(h.byKey("goals.objectives")).toMatch(/repair|shop visits/i);
  });
});
