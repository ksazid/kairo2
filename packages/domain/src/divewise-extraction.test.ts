import { describe, expect, it } from "vitest";
import type { BrandBrainFieldDto } from "@kairo/contracts";
import type { KairoRepository } from "./index";
import { BrandBrainBootstrapService, type BrandBrainProposal, type PublicBrandReferenceReader } from "./brand-brain-bootstrap";
import { cleanBrandFieldProposals, hasDiveEvidence, isJunkOfferItem } from "./brand-field-cleanup";
const NOW = "2026-12-16T00:00:00.000Z";
/** Divewise Malta fresh-brand fail: dive centre inside a resort hotel
 *  read as hotel guests / hospitality guest stays; offer carried
 *  filter artifacts "No" and "1-4 Dive Specialties". Synthetic. */
const EXCERPT = [
  "Divewise Malta is a PADI dive centre located at the Westin Dragonara Resort hotel in St Julian's, Malta, with guest rooms and suites nearby for hotel guests.",
  "Scuba diving courses for beginners and certified divers: try dives, Discover Scuba, Open Water course and Advanced Open Water course.",
  "Guided dives, wreck diving and night diving around Malta, plus dive packages and specialty courses with equipment rental.",
  "Filter: No. 1-4 Dive Specialties. Book your dive course or guided dive package today.",
].join(" ");
function harness() {
  const fields: BrandBrainFieldDto[] = [];
  const repository = {
    getBrandForAccount: async () => ({ id: "brand-1", workspaceId: "workspace-1", name: "Divewise Malta", publicSourceUrl: "https://divewise.com.mt/" }),
    listBrandBrainFields: async () => fields.map((f) => ({ ...f, sourceIds: [...f.sourceIds] })),
    listKnowledgeSources: async () => [{ id: "source-1", workspaceId: "workspace-1", brandId: "brand-1", type: "url", status: "active", sourceUrl: "https://divewise.com.mt/", createdAt: NOW, updatedAt: NOW }],
    createKnowledgeSource: async () => { throw new Error("exists"); },
    recordInferredBrandBrainField: async (_a: string, _b: string, input: { section: BrandBrainFieldDto["section"]; fieldKey: string; value: string; sourceIds: string[] }) => {
      const field: BrandBrainFieldDto = { id: `field-${input.fieldKey}`, workspaceId: "workspace-1", brandId: "brand-1", section: input.section, fieldKey: input.fieldKey, value: input.value, state: "inferred", sourceIds: [...input.sourceIds], version: 1, updatedAt: NOW };
      fields.splice(0, fields.length, ...fields.filter((i) => i.fieldKey !== input.fieldKey), field);
      return field;
    },
  } as unknown as KairoRepository;
  const reader: PublicBrandReferenceReader = { read: async (u) => ({ url: u, title: "Divewise Malta", excerpt: EXCERPT, retrievedAt: NOW,
    extraction: { language: "en-MT", location: "St Julian's, Malta", categories: ["No", "1-4 Dive Specialties"], products: [], offers: [] } }) };
  return { fields, service: new BrandBrainBootstrapService(repository, undefined, reader),
    byKey: (k: string) => fields.find((f) => f.fieldKey === k)?.value ?? "" };
}
describe("Divewise Malta extraction (dive beats hotel location)", () => {
  it("audience divers, category dive centre, clean courses/packages offer", async () => {
    const h = harness();
    await h.service.build("account-1", "brand-1", {});
    expect(hasDiveEvidence(EXCERPT)).toBe(true);
    expect(h.byKey("identity.category")).toMatch(/dive centre/i);
    expect(h.byKey("identity.sector")).toMatch(/experiences/i);
    expect(h.byKey("audience.primary")).toMatch(/divers/i);
    expect(h.byKey("audience.primary")).not.toMatch(/hotel guests|boutique hotel/i);
    expect(h.byKey("identity.products-services")).toMatch(/scuba diving courses|try dives|guided dives/i);
    expect(h.byKey("identity.products-services")).not.toMatch(/\bNo\b|1-4/);
    expect(h.byKey("goals.objectives")).toMatch(/dive/i);
    const all = h.fields.map((f) => f.value).join(" | ");
    expect(all).not.toMatch(/hospitality-led, centred on guest stays|boutique hotel stay/i);
  });
  it("filter artifacts are junk offer items", () => {
    expect(isJunkOfferItem("No")).toBe(true);
    expect(isJunkOfferItem("Yes")).toBe(true);
    expect(isJunkOfferItem("1-4 Dive Specialties")).toBe(true);
    expect(isJunkOfferItem("2-5 days")).toBe(true);
    expect(isJunkOfferItem("Open Water course")).toBe(false);
  });
  it("cleanup rewrites hotel leakage on a dive brand", () => {
    const proposal = (fieldKey: string, value: string, section: BrandBrainProposal["section"]): BrandBrainProposal =>
      ({ section, fieldKey, value, sourceIds: ["source-1"] });
    const cleaned = cleanBrandFieldProposals([
      proposal("audience.primary", "Guests, travellers and couples looking for a boutique hotel stay in Malta", "audience"),
      proposal("voice.tone", "Warm, welcoming and hospitality-led, centred on guest stays and local experiences", "voice"),
      proposal("identity.products-services", "No, 1-4 Dive Specialties", "identity"),
    ], { brandName: "Divewise Malta", vocabulary: [EXCERPT] });
    const byKey = (k: string) => cleaned.find((i) => i.fieldKey === k)?.value ?? "";
    expect(byKey("audience.primary")).toMatch(/divers/i);
    expect(byKey("voice.tone")).not.toMatch(/hospitality-led|guest stays/i);
    expect(byKey("identity.products-services")).toMatch(/courses|dives/i);
    expect(byKey("identity.products-services")).not.toMatch(/\bNo\b|1-4/);
  });
});
