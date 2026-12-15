import { describe, expect, it } from "vitest";
import type { BrandBrainFieldDto } from "@kairo/contracts";
import type { KairoRepository } from "./index";
import { BrandBrainBootstrapService, type BrandBrainProposal, type PublicBrandReferenceReader } from "./brand-brain-bootstrap";
import { cleanBrandFieldProposals, correctNearMissSpellings, hasEducationEvidence } from "./brand-field-cleanup";
import { resolveBrandSectorClassification } from "./brand-sector";

const NOW = "2026-12-15T00:00:00.000Z";
/** ESE Malta (ese-edu.com) re-proof regression, 2026-12-15: European
 *  School of English in St Julian's. Student accommodation / host
 *  families / hotel options on the site made it a boutique hotel.
 *  Evidence synthetic. */
const EXCERPT = [
  "ESE - European School of English in St Julian's, Malta. Learn English in Malta with General English, Long-Term General English, Intensive English and General English Mini for 30+ courses.",
  "Private English lessons and exam preparation for students and adult learners. Our teachers help students improve their English and enrol on the right course.",
  "Student accommodation options include host families, student residence and hotel accommodation for students staying in Malta. Couples can stay together while studying.",
  "Student life, social activities and excursions for learners from around the world.",
].join(" ");

function harness() {
  const fields: BrandBrainFieldDto[] = [];
  const repository = {
    getBrandForAccount: async () => ({ id: "brand-1", workspaceId: "workspace-1", name: "ESE Malta Test", publicSourceUrl: "https://ese-edu.com" }),
    listBrandBrainFields: async () => fields.map((f) => ({ ...f, sourceIds: [...f.sourceIds] })),
    listKnowledgeSources: async () => [{ id: "source-1", workspaceId: "workspace-1", brandId: "brand-1", type: "url", status: "active", sourceUrl: "https://ese-edu.com", createdAt: NOW, updatedAt: NOW }],
    createKnowledgeSource: async () => { throw new Error("exists"); },
    recordInferredBrandBrainField: async (_a: string, _b: string, input: { section: BrandBrainFieldDto["section"]; fieldKey: string; value: string; sourceIds: string[] }) => {
      const field: BrandBrainFieldDto = { id: `field-${input.fieldKey}`, workspaceId: "workspace-1", brandId: "brand-1", section: input.section, fieldKey: input.fieldKey, value: input.value, state: "inferred", sourceIds: [...input.sourceIds], version: 1, updatedAt: NOW };
      fields.splice(0, fields.length, ...fields.filter((i) => i.fieldKey !== input.fieldKey), field);
      return field;
    },
  } as unknown as KairoRepository;
  const reader: PublicBrandReferenceReader = {
    read: async (u) => ({ url: u, title: "ESE Malta - European School of English", excerpt: EXCERPT, retrievedAt: NOW,
      extraction: { language: "en-MT", location: "St Julian's, Malta", categories: [], products: [], offers: [] } }),
  };
  return { fields, service: new BrandBrainBootstrapService(repository, undefined, reader) };
}

describe("ESE Malta education extraction", () => {
  it("education sector/category/audience/offer/objective/voice, no hotel leakage", async () => {
    const { fields, service } = harness();
    await service.build("account-1", "brand-1", {});
    const byKey = (k: string) => fields.find((f) => f.fieldKey === k)?.value ?? "";
    const all = fields.map((f) => f.value).join(" | ");
    expect(hasEducationEvidence(EXCERPT)).toBe(true);
    expect(byKey("identity.sector")).toMatch(/education/i);
    expect(byKey("identity.category")).toMatch(/language school/i);
    expect(resolveBrandSectorClassification(fields)).toMatchObject({ status: "ready", sectorPackId: "education" });
    expect(byKey("audience.primary")).toMatch(/students|learners/i);
    expect(byKey("audience.primary")).not.toMatch(/guests|travellers|coupled|boutique hotel/i);
    expect(byKey("identity.products-services")).toMatch(/english/i);
    expect(byKey("goals.objectives")).toMatch(/enrol|course enquiries/i);
    expect(byKey("voice.tone")).toMatch(/learning-led/i);
    expect(byKey("content.pillars")).toMatch(/courses|student/i);
    expect(all).not.toMatch(/boutique hotel stay|hospitality-led|guest stays|coupled looking/i);
  });

  it("cleanup rewrites hotel audience/voice/objective/category/pillars", () => {
    const proposal = (fieldKey: string, value: string, section: BrandBrainProposal["section"]): BrandBrainProposal =>
      ({ section, fieldKey, value, sourceIds: ["s"], evidence: "quote-derived", evidenceQuote: value });
    const cleaned = cleanBrandFieldProposals([
      proposal("audience.primary", "Guests, travellers and coupled looking for a boutique hotel stay in Valletta", "audience"),
      proposal("identity.category", "Boutique hotel", "identity"),
      proposal("identity.sector", "Hotels / Experiences", "identity"),
      proposal("goals.objectives", "Book direct stays", "goals"),
      proposal("voice.tone", "Warm, welcoming and hospitality-led, centred on guest stays and local experiences", "voice"),
      proposal("content.pillars", "Rooms and suites, guest experiences, local guidance", "content-strategy"),
      proposal("positioning.value-proposition", "ESE Malta is a boutique hotel in Valletta, welcoming guests, travellers and couples.", "positioning"),
    ], { brandName: "ESE Malta Test", pageTitle: "ESE Malta - European School of English", vocabulary: [EXCERPT] });
    const byKey = (k: string) => cleaned.find((i) => i.fieldKey === k)?.value ?? "";
    expect(byKey("audience.primary")).toMatch(/students|learners/i);
    expect(byKey("identity.category")).toMatch(/language school/i);
    expect(byKey("identity.sector")).toMatch(/education/i);
    expect(byKey("goals.objectives")).toMatch(/enrol|course enquiries/i);
    expect(byKey("voice.tone")).toMatch(/learning-led/i);
    expect(byKey("content.pillars")).toMatch(/courses|student/i);
    expect(byKey("positioning.value-proposition")).toMatch(/language school|english/i);
    expect(cleaned.map((i) => i.value).join(" | ")).not.toMatch(/boutique hotel|hospitality-led|guest stays|coupled/i);
  });

  it("spelling corrector never rewrites couples to coupled", () => {
    expect(correctNearMissSpellings("Guests, travellers and couples", ["coupled coupled coupled coupled couples"])).toContain("couples");
  });
});
