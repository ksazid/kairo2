import { describe, expect, it } from "vitest";
import type { BrandBrainFieldDto } from "@kairo/contracts";
import type { KairoRepository } from "./index";
import { BrandBrainBootstrapService, type BrandBrainProposal, type PublicBrandReferenceReader } from "./brand-brain-bootstrap";
import { cleanBrandFieldProposals, hasProfessionalServicesEvidence } from "./brand-field-cleanup";
import { resolveBrandSectorClassification } from "./brand-sector";

const NOW = "2026-12-15T00:00:00.000Z";
/** Grant Thornton Malta re-proof regression, 2026-12-15: audit, tax and
 *  advisory firm. Read as mobility (audience drivers/riders) with
 *  retail first-week framing; the offer itself was correct. Evidence
 *  synthetic. */
const EXCERPT = [
  "Grant Thornton Malta is a professional services firm providing audit, tax and advisory services to businesses in Malta.",
  "Our audit and assurance, tax compliance and business advisory teams support finance leaders, companies and decision-makers across Malta.",
  "Global mobility tax services help employers manage tax for staff moving to Malta. Contact us to talk to our team about audit, tax and advisory support.",
].join(" ");

function harness() {
  const fields: BrandBrainFieldDto[] = [];
  const repository = {
    getBrandForAccount: async () => ({ id: "brand-1", workspaceId: "workspace-1", name: "Grant Thornton Malta Test", publicSourceUrl: "https://www.grantthornton.com.mt" }),
    listBrandBrainFields: async () => fields.map((f) => ({ ...f, sourceIds: [...f.sourceIds] })),
    listKnowledgeSources: async () => [{ id: "source-1", workspaceId: "workspace-1", brandId: "brand-1", type: "url", status: "active", sourceUrl: "https://www.grantthornton.com.mt", createdAt: NOW, updatedAt: NOW }],
    createKnowledgeSource: async () => { throw new Error("exists"); },
    recordInferredBrandBrainField: async (_a: string, _b: string, input: { section: BrandBrainFieldDto["section"]; fieldKey: string; value: string; sourceIds: string[] }) => {
      const field: BrandBrainFieldDto = { id: `field-${input.fieldKey}`, workspaceId: "workspace-1", brandId: "brand-1", section: input.section, fieldKey: input.fieldKey, value: input.value, state: "inferred", sourceIds: [...input.sourceIds], version: 1, updatedAt: NOW };
      fields.splice(0, fields.length, ...fields.filter((i) => i.fieldKey !== input.fieldKey), field);
      return field;
    },
  } as unknown as KairoRepository;
  const reader: PublicBrandReferenceReader = {
    read: async (u) => ({ url: u, title: "Grant Thornton Malta", excerpt: EXCERPT, retrievedAt: NOW,
      extraction: { language: "en-MT", location: "Malta", categories: [], products: [], offers: [] } }),
  };
  return { fields, service: new BrandBrainBootstrapService(repository, undefined, reader) };
}

describe("Grant Thornton Malta professional-services extraction", () => {
  it("professional sector/category/audience/offer/objective/voice, no mobility leakage", async () => {
    const { fields, service } = harness();
    await service.build("account-1", "brand-1", {});
    const byKey = (k: string) => fields.find((f) => f.fieldKey === k)?.value ?? "";
    expect(hasProfessionalServicesEvidence(EXCERPT)).toBe(true);
    expect(byKey("identity.sector")).toMatch(/professional services/i);
    expect(byKey("identity.category")).toMatch(/audit, tax and advisory firm/i);
    expect(resolveBrandSectorClassification(fields)).toMatchObject({ status: "ready", sectorPackId: "professional-services" });
    expect(byKey("audience.primary")).toMatch(/businesses/i);
    expect(byKey("audience.primary")).toMatch(/finance leaders/i);
    expect(byKey("audience.primary")).not.toMatch(/drivers|riders/i);
    expect(byKey("identity.products-services")).toMatch(/audit/i);
    expect(byKey("identity.products-services")).toMatch(/tax/i);
    expect(byKey("identity.products-services")).toMatch(/advisory/i);
    expect(byKey("goals.objectives")).toMatch(/enquiries|authority/i);
    expect(byKey("voice.tone")).toMatch(/expert|trusted/i);
    expect(byKey("content.pillars")).toMatch(/expert|regulatory/i);
    expect(byKey("positioning.value-proposition")).toMatch(/audit/i);
    expect(byKey("positioning.value-proposition")).toMatch(/businesses|finance leaders/i);
    const core = ["audience.primary", "identity.category", "identity.sector", "goals.objectives",
      "voice.tone", "content.pillars", "content.preferred-topics", "positioning.value-proposition"]
      .map(byKey).join(" | ");
    expect(core).not.toMatch(/drivers|riders|fill tables|sell products online|hero product|plan your visit/i);
  });

  it("cleanup rewrites mobility audience/category/objective/voice/pillars/positioning/products", () => {
    const proposal = (fieldKey: string, value: string, section: BrandBrainProposal["section"]): BrandBrainProposal =>
      ({ section, fieldKey, value, sourceIds: ["s"], evidence: "quote-derived", evidenceQuote: value });
    const cleaned = cleanBrandFieldProposals([
      proposal("audience.primary", "Drivers, riders, owners and people researching vehicles or mobility", "audience"),
      proposal("identity.products-services", "Vehicles, mobility products and ownership services", "identity"),
      proposal("identity.category", "Automotive, vehicles and mobility", "identity"),
      proposal("identity.sector", "Motorcycles / Bikes", "identity"),
      proposal("goals.objectives", "Sell products online to drivers and riders", "goals"),
      proposal("voice.tone", "Warm, welcoming and food-led, centred on dining experiences", "voice"),
      proposal("content.pillars", "Vehicles, ownership guidance, driving or riding insights and mobility updates", "content-strategy"),
      proposal("positioning.value-proposition", "Grant Thornton Malta provides vehicle, mobility or ownership value for drivers and riders.", "positioning"),
    ], { brandName: "Grant Thornton Malta Test", pageTitle: "Grant Thornton Malta", vocabulary: [EXCERPT] });
    const byKey = (k: string) => cleaned.find((i) => i.fieldKey === k)?.value ?? "";
    expect(byKey("audience.primary")).toMatch(/businesses/i);
    expect(byKey("audience.primary")).toMatch(/finance leaders/i);
    expect(byKey("identity.products-services")).toMatch(/audit/i);
    expect(byKey("identity.category")).toMatch(/audit, tax and advisory firm/i);
    expect(byKey("identity.sector")).toMatch(/professional services/i);
    expect(byKey("goals.objectives")).toMatch(/enquiries|authority/i);
    expect(byKey("voice.tone")).toMatch(/expert|trusted/i);
    expect(byKey("content.pillars")).toMatch(/expert|regulatory/i);
    expect(byKey("positioning.value-proposition")).toMatch(/audit/i);
    expect(cleaned.map((i) => i.value).join(" | ")).not.toMatch(/drivers|riders|vehicles|food-led/i);
  });

  it("generic consulting or a passing tax mention alone is not a firm", () => {
    expect(hasProfessionalServicesEvidence("We offer consulting for growing teams.")).toBe(false);
    expect(hasProfessionalServicesEvidence("Advisory and consulting services for founders.")).toBe(false);
    expect(hasProfessionalServicesEvidence("Our restaurant prices include tax. Book a table for dinner.")).toBe(false);
    expect(hasProfessionalServicesEvidence("Accounting and tax services for small businesses.")).toBe(true);
    expect(hasProfessionalServicesEvidence("A law firm providing legal services and tax advice.")).toBe(true);
  });
});
