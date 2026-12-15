import { describe, expect, it } from "vitest";
import type { BrandBrainFieldDto } from "@kairo/contracts";
import type { KairoRepository } from "./index";
import { BrandBrainBootstrapService, type BrandBrainProposal, type PublicBrandReferenceReader } from "./brand-brain-bootstrap";
import { boundaryClaimPhrases, cleanBrandFieldProposals, hasHotelEvidence, isJunkClaimPhrase, isJunkOfferItem } from "./brand-field-cleanup";
import { resolveBrandSectorClassification } from "./brand-sector";

const NOW = "2026-12-15T00:00:00.000Z";
/** Casa Ellul (casaellul.com) re-proof regression, 2026-12-15: small
 *  luxury boutique hotel, nine suites, Valletta. Read as fashion
 *  shoppers, offer "brunch", voice centred on brunch, claims best
 *  sushi, sector manual confirmation. Evidence synthetic. */
const EXCERPT = [
  "Casa Ellul is a small luxury boutique hotel with nine suites at 81 Old Theatre Street, Valletta, Malta.",
  "Guests, travellers and couples book direct stays in our suites and rooms, with breakfast served daily for guests.",
  "Check-in from 3pm, check-out by 11am. Book your stay direct for the best rate.",
  "Explore Valletta, the capital city, from our boutique hotel in the heart of Malta.",
  "Brunch and sushi nearby in Valletta.",
].join(" ");

function service() {
  const fields: BrandBrainFieldDto[] = [];
  const repository = {
    getBrandForAccount: async () => ({ id: "brand-1", workspaceId: "workspace-1", name: "Casa Ellul Test", publicSourceUrl: "https://www.casaellul.com" }),
    listBrandBrainFields: async () => fields.map((f) => ({ ...f, sourceIds: [...f.sourceIds] })),
    listKnowledgeSources: async () => [{ id: "source-1", workspaceId: "workspace-1", brandId: "brand-1", type: "url", status: "active", sourceUrl: "https://www.casaellul.com", createdAt: NOW, updatedAt: NOW }],
    createKnowledgeSource: async () => { throw new Error("exists"); },
    recordInferredBrandBrainField: async (_a: string, _b: string, input: { section: BrandBrainFieldDto["section"]; fieldKey: string; value: string; sourceIds: string[] }) => {
      const field: BrandBrainFieldDto = { id: `field-${input.fieldKey}`, workspaceId: "workspace-1", brandId: "brand-1", section: input.section, fieldKey: input.fieldKey, value: input.value, state: "inferred", sourceIds: [...input.sourceIds], version: 1, updatedAt: NOW };
      fields.splice(0, fields.length, ...fields.filter((i) => i.fieldKey !== input.fieldKey), field);
      return field;
    },
  } as unknown as KairoRepository;
  const reader: PublicBrandReferenceReader = {
    read: async (url) => ({
      url, title: "Casa Ellul", excerpt: EXCERPT, retrievedAt: NOW,
      extraction: {
        language: "en-MT", location: "81 Old Theatre Street, Valletta, Malta",
        categories: ["Brunch", "Suites", "Rooms"],
        products: [{ name: "Brunch" }, { name: "Suites" }],
        offers: [],
      },
    }),
  };
  return { fields, service: new BrandBrainBootstrapService(repository, undefined, reader) };
}

describe("Casa Ellul hotel extraction", () => {
  it("hotel sector/category/audience/offer/voice/objective, no fashion/brunch leakage", async () => {
    const { fields, service: svc } = service();
    await svc.build("account-1", "brand-1", {});
    const byKey = (k: string) => fields.find((f) => f.fieldKey === k)?.value ?? "";
    const all = fields.map((f) => f.value).join(" | ");
    expect(hasHotelEvidence(EXCERPT)).toBe(true);
    expect(byKey("identity.sector")).toMatch(/hotels/i);
    expect(byKey("identity.category")).toMatch(/boutique hotel/i);
    expect(resolveBrandSectorClassification(fields)).toMatchObject({ status: "ready", sectorPackId: "hotels-experiences" });
    expect(byKey("audience.primary")).toMatch(/guests/i);
    expect(byKey("audience.primary")).toMatch(/travellers|couples/i);
    expect(byKey("audience.primary")).not.toMatch(/shoppers|fashion/i);
    expect(byKey("goals.objectives")).toMatch(/book direct stays/i);
    expect(byKey("identity.products-services")).toMatch(/suites/i);
    expect(byKey("identity.products-services")).not.toMatch(/^\s*brunch\s*$/i);
    expect(byKey("voice.tone")).not.toMatch(/centred on brunch|food-led|fashion/i);
    expect(byKey("content.pillars")).toMatch(/rooms|suites|guest/i);
    expect(byKey("content.pillars")).not.toMatch(/collections|styling|fashion/i);
    expect(all).not.toMatch(/best sushi|shoppers looking for designed fashion/i);
  });

  it("cleanup rewrites fashion audience/brunch offer/voice and drops sushi claim", () => {
    const proposal = (fieldKey: string, value: string, section: BrandBrainProposal["section"]): BrandBrainProposal =>
      ({ section, fieldKey, value, sourceIds: ["s"], evidence: "quote-derived", evidenceQuote: value });
    const cleaned = cleanBrandFieldProposals([
      proposal("audience.primary", "Shoppers looking for designed fashion, distinctive prints and heritage-inspired collections", "audience"),
      proposal("identity.products-services", "brunch", "identity"),
      proposal("voice.tone", "Warm, welcoming and food-led, centred on brunch", "voice"),
      proposal("goals.objectives", "Fill tables", "goals"),
      proposal("identity.category", "Designed fashion label and retailer", "identity"),
      proposal("identity.sector", "Fashion / Retail", "identity"),
      proposal("content.pillars", "Collections, styling, materials and care guidance", "content-strategy"),
      proposal("boundaries.claims-to-avoid", "Verify before repeating: best sushi", "boundaries"),
      proposal("positioning.value-proposition", "Designed collections with print, textile and heritage references", "positioning"),
    ], { brandName: "Casa Ellul Test", pageTitle: "Casa Ellul", vocabulary: [EXCERPT] });
    const byKey = (k: string) => cleaned.find((i) => i.fieldKey === k)?.value;
    expect(byKey("audience.primary")).toMatch(/guests/i);
    expect(byKey("identity.products-services")).toMatch(/suites/i);
    expect(byKey("voice.tone")).toMatch(/hospitality-led/i);
    expect(byKey("goals.objectives")).toMatch(/book direct stays/i);
    expect(byKey("identity.category")).toMatch(/boutique hotel/i);
    expect(byKey("identity.sector")).toMatch(/hotels/i);
    expect(byKey("content.pillars")).toMatch(/rooms|suites/i);
    expect(byKey("boundaries.claims-to-avoid") ?? "").not.toMatch(/sushi/i);
    expect(byKey("positioning.value-proposition")).toMatch(/boutique hotel/i);
  });

  it("brunch/sushi junk unless menu evidence; hotel evidence specific", () => {
    expect(isJunkOfferItem("brunch", EXCERPT)).toBe(true);
    expect(isJunkOfferItem("sushi", EXCERPT)).toBe(true);
    expect(isJunkOfferItem("brunch", "Brunch menu served daily at our restaurant")).toBe(false);
    expect(isJunkClaimPhrase("best sushi", EXCERPT)).toBe(true);
    expect(boundaryClaimPhrases("The best sushi in town. Casa Ellul boutique hotel suites Valletta guests stay.").join("; ")).not.toMatch(/sushi/i);
    expect(hasHotelEvidence("Boutique hotel with nine suites, guests check-in Valletta")).toBe(true);
    expect(hasHotelEvidence("Women's boutique selling resort wear dresses scarves")).toBe(false);
    expect(hasHotelEvidence("Restaurant serving brunch menu and sushi")).toBe(false);
    expect(hasHotelEvidence("Hair salon blowdry facials manicure")).toBe(false);
  });
});
