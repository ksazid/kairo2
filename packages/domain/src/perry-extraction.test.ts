import { describe, expect, it } from "vitest";
import type { BrandBrainFieldDto } from "@kairo/contracts";
import type { KairoRepository } from "./index";
import { BrandBrainBootstrapService, type BrandBrainProposal, type PublicBrandReferenceReader } from "./brand-brain-bootstrap";
import { boundaryClaimPhrases, cleanBrandFieldProposals, hasRealEstateEvidence, isJunkClaimPhrase, isNavActionItem } from "./brand-field-cleanup";
import { resolveBrandSectorClassification } from "./brand-sector";

const NOW = "2026-12-15T00:00:00.000Z";
/** Perry Estate Agents (perry.com.mt) re-proof regression, 2026-12-15:
 *  family-run Malta estate agency since 1981, Sliema/St Julian's,
 *  residential/commercial sales and lettings. Read as boutique-hotel
 *  guests in Valletta, offer was site nav, claims since 2004. */
const EXCERPT = [
  "Perry Estate Agents is a family-run Malta estate agency since 1981, with a Sliema head office and St Julian's branch.",
  "Residential sales, commercial sales and lettings across Malta for buyers, sellers, landlords and tenants.",
  "Search properties for sale and properties to let, book a viewing with our estate agents.",
  "Hotel properties for sale in Valletta and boutique guesthouses listed by our agency.",
].join(" ");
const NAV_OFFER = "Sliema | Head Office, St. Julian's, Email Us, Favourites 0, Search Properties For Sale, Buying Process, Buyer Expenses, Overseas Buyers Guide Malta, Global Residence Programme (GRP), Malta Permanent Residence Programme, Retirement in Malta (MRP)";

function service() {
  const fields: BrandBrainFieldDto[] = [];
  const repository = {
    getBrandForAccount: async () => ({ id: "brand-1", workspaceId: "workspace-1", name: "Perry Estate Agents Test", publicSourceUrl: "https://www.perry.com.mt" }),
    listBrandBrainFields: async () => fields.map((f) => ({ ...f, sourceIds: [...f.sourceIds] })),
    listKnowledgeSources: async () => [{ id: "source-1", workspaceId: "workspace-1", brandId: "brand-1", type: "url", status: "active", sourceUrl: "https://www.perry.com.mt", createdAt: NOW, updatedAt: NOW }],
    createKnowledgeSource: async () => { throw new Error("exists"); },
    recordInferredBrandBrainField: async (_a: string, _b: string, input: { section: BrandBrainFieldDto["section"]; fieldKey: string; value: string; sourceIds: string[] }) => {
      const field: BrandBrainFieldDto = { id: `field-${input.fieldKey}`, workspaceId: "workspace-1", brandId: "brand-1", section: input.section, fieldKey: input.fieldKey, value: input.value, state: "inferred", sourceIds: [...input.sourceIds], version: 1, updatedAt: NOW };
      fields.splice(0, fields.length, ...fields.filter((i) => i.fieldKey !== input.fieldKey), field);
      return field;
    },
  } as unknown as KairoRepository;
  const reader: PublicBrandReferenceReader = {
    read: async (url) => ({
      url, title: "Perry Estate Agents", excerpt: EXCERPT, retrievedAt: NOW,
      extraction: {
        language: "en-MT", location: "Sliema, Malta",
        categories: ["Email Us", "Favourites 0", "Search Properties For Sale"],
        products: [{ name: "Email Us" }, { name: "Favourites 0" }],
        offers: [],
      },
    }),
  };
  return { fields, service: new BrandBrainBootstrapService(repository, undefined, reader) };
}

describe("Perry real-estate extraction", () => {
  it("sector/category/audience/offer/voice/objective, no hotel/nav leakage", async () => {
    const { fields, service: svc } = service();
    await svc.build("account-1", "brand-1", {});
    const byKey = (k: string) => fields.find((f) => f.fieldKey === k)?.value ?? "";
    const all = fields.map((f) => f.value).join(" | ");
    expect(hasRealEstateEvidence(EXCERPT)).toBe(true);
    expect(byKey("identity.sector")).toMatch(/real estate/i);
    expect(byKey("identity.category")).toMatch(/estate agency/i);
    expect(resolveBrandSectorClassification(fields)).toMatchObject({ status: "ready", sectorPackId: "real-estate" });
    expect(byKey("audience.primary")).toMatch(/buyers/i);
    expect(byKey("audience.primary")).toMatch(/landlords|tenants/i);
    expect(byKey("audience.primary")).not.toMatch(/guests|travellers|hotel/i);
    expect(byKey("goals.objectives")).toMatch(/enquiries|viewings/i);
    expect(byKey("identity.products-services")).toMatch(/sales|lettings/i);
    expect(byKey("identity.products-services")).not.toMatch(/favourites|email us|residence programme/i);
    expect(byKey("voice.tone")).not.toMatch(/hospitality-led|guest stays/i);
    expect(all).not.toMatch(/since 2004|boutique hotel stay in Valletta/i);
  });

  it("cleanup rewrites hotel audience/voice/objective, nav offer, wrong since claim", () => {
    const proposal = (fieldKey: string, value: string, section: BrandBrainProposal["section"]): BrandBrainProposal =>
      ({ section, fieldKey, value, sourceIds: ["s"], evidence: "quote-derived", evidenceQuote: value });
    const cleaned = cleanBrandFieldProposals([
      proposal("audience.primary", "Guests, travellers and couples looking for a boutique hotel stay in Valletta", "audience"),
      proposal("identity.products-services", NAV_OFFER, "identity"),
      proposal("voice.tone", "Warm, welcoming and hospitality-led, centred on guest stays and local experiences", "voice"),
      proposal("goals.objectives", "Book direct stays", "goals"),
      proposal("identity.category", "Luxury boutique hotel", "identity"),
      proposal("identity.sector", "Hotels / Experiences", "identity"),
      proposal("content.pillars", "Rooms and suites, guest experiences, local guidance", "content-strategy"),
      proposal("boundaries.claims-to-avoid", "Verify before repeating: since 2004; family-run", "boundaries"),
      proposal("positioning.value-proposition", "A boutique hotel welcoming guests in Valletta", "positioning"),
    ], { brandName: "Perry Estate Agents Test", pageTitle: "Perry Estate Agents", vocabulary: [EXCERPT] });
    const byKey = (k: string) => cleaned.find((i) => i.fieldKey === k)?.value;
    expect(byKey("audience.primary")).toMatch(/buyers.*landlords|landlords.*tenants/i);
    expect(byKey("identity.products-services")).toMatch(/residential sales/i);
    expect(byKey("identity.products-services")).toMatch(/lettings/i);
    expect(byKey("identity.products-services")).not.toMatch(/favourites|email|programme|head office/i);
    expect(byKey("voice.tone")).toMatch(/trusted.*property-led/i);
    expect(byKey("voice.tone")).toMatch(/since 1981/i);
    expect(byKey("goals.objectives")).toMatch(/enquiries and viewings/i);
    expect(byKey("identity.category")).toMatch(/estate agency/i);
    expect(byKey("identity.sector")).toMatch(/real estate/i);
    expect(byKey("content.pillars")).toMatch(/listings/i);
    expect(byKey("boundaries.claims-to-avoid") ?? "").not.toMatch(/2004/i);
    expect(byKey("positioning.value-proposition")).toMatch(/estate agency/i);
    expect(byKey("positioning.value-proposition")).toMatch(/since 1981/i);
  });

  it("nav/claims junk and evidence specificity", () => {
    for (const item of ["Email Us", "Favourites 0", "Search Properties For Sale", "Buying Process", "Buyer Expenses", "Overseas Buyers Guide Malta", "Global Residence Programme (GRP)", "Retirement in Malta (MRP)", "Sliema | Head Office"]) {
      expect(isNavActionItem(item), item).toBe(true);
    }
    expect(isJunkClaimPhrase("since 2004", EXCERPT)).toBe(true);
    expect(isJunkClaimPhrase("since 1981", EXCERPT)).toBe(false);
    expect(boundaryClaimPhrases("Family-run estate agency since 2004 in Malta.", EXCERPT).join("; ")).not.toMatch(/2004/);
    expect(hasRealEstateEvidence("Boutique hotel nine suites guests check-in Valletta")).toBe(false);
    expect(hasRealEstateEvidence("Holiday rentals and guesthouses to book")).toBe(false);
    expect(hasRealEstateEvidence("Estate agency properties for sale and lettings for buyers")).toBe(true);
  });
});
