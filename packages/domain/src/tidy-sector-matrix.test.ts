import { describe, expect, it } from "vitest";
import type { BrandBrainFieldDto } from "@kairo/contracts";
import type { KairoRepository } from "./index";
import { BrandBrainBootstrapService, type BrandBrainProposal, type PublicBrandReferenceReader } from "./brand-brain-bootstrap";
import { cleanBrandFieldProposals, hasCleaningEvidence, hasRealEstateEvidence } from "./brand-field-cleanup";
import { resolveBrandSectorClassification } from "./brand-sector";

const NOW = "2026-12-15T00:00:00.000Z";
/** Tidy Malta (tidy.mt) re-proof regression, 2026-12-15: professional
 *  residential/commercial/deep/move-in-out/Airbnb cleaning across Malta
 *  and Gozo. Read as real estate because landlords/tenants/property
 *  management are its customers. Evidence synthetic. */
const EXCERPT = [
  "Tidy Malta is a professional cleaning company offering residential cleaning and commercial cleaning across Malta and Gozo.",
  "Deep cleaning, move-in / move-out cleaning and Airbnb cleaning for homeowners, businesses, landlords, tenants and short-let hosts.",
  "Regular cleaning and office cleaning by our cleaning team. Book a clean or get a quote today.",
  "Trusted by property management companies and Airbnb hosts in Malta.",
].join(" ");

function harness(name: string, title: string, excerpt: string, url = "https://tidy.mt") {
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
  const reader: PublicBrandReferenceReader = {
    read: async (u) => ({ url: u, title, excerpt, retrievedAt: NOW,
      extraction: { language: "en-MT", location: "Malta", categories: [], products: [], offers: [] } }),
  };
  return { fields, service: new BrandBrainBootstrapService(repository, undefined, reader) };
}

describe("Tidy Malta cleaning extraction", () => {
  it("home-services sector/category/audience/offer/objective, no real-estate leakage", async () => {
    const { fields, service } = harness("Tidy Malta Test", "Tidy Malta", EXCERPT);
    await service.build("account-1", "brand-1", {});
    const byKey = (k: string) => fields.find((f) => f.fieldKey === k)?.value ?? "";
    const all = fields.map((f) => f.value).join(" | ");
    expect(hasCleaningEvidence(EXCERPT)).toBe(true);
    expect(hasRealEstateEvidence(EXCERPT)).toBe(false);
    expect(byKey("identity.sector")).toMatch(/home services/i);
    expect(byKey("identity.category")).toMatch(/cleaning/i);
    expect(resolveBrandSectorClassification(fields)).toMatchObject({ status: "ready", sectorPackId: "home-services" });
    expect(byKey("audience.primary")).toMatch(/homeowners/i);
    expect(byKey("audience.primary")).toMatch(/businesses|hosts/i);
    expect(byKey("audience.primary")).not.toMatch(/buyers|sellers|listings/i);
    expect(byKey("goals.objectives")).toMatch(/book cleaning/i);
    expect(byKey("identity.products-services")).toMatch(/cleaning/i);
    expect(byKey("identity.products-services")).not.toMatch(/^property management$/i);
    expect(all).not.toMatch(/estate agency|property guidance and listings|enquiries and viewings/i);
  });

  it("cleanup rewrites real-estate audience/category/objective/voice/pillars", () => {
    const proposal = (fieldKey: string, value: string, section: BrandBrainProposal["section"]): BrandBrainProposal =>
      ({ section, fieldKey, value, sourceIds: ["s"], evidence: "quote-derived", evidenceQuote: value });
    const cleaned = cleanBrandFieldProposals([
      proposal("audience.primary", "Buyers, sellers, landlords and tenants booking for property guidance and listings in Malta", "audience"),
      proposal("identity.products-services", "property management", "identity"),
      proposal("identity.category", "Real estate agency in Malta", "identity"),
      proposal("identity.sector", "Real Estate", "identity"),
      proposal("goals.objectives", "Drive enquiries from buyers, sellers, landlords and tenants", "goals"),
      proposal("voice.tone", "Trusted, local and property-led, centred on buyers and sellers", "voice"),
      proposal("content.pillars", "New listings, buying and renting guidance, neighbourhood living", "content-strategy"),
      proposal("positioning.value-proposition", "Trusted local estate agency helping buyers and sellers", "positioning"),
    ], { brandName: "Tidy Malta Test", pageTitle: "Tidy Malta", vocabulary: [EXCERPT] });
    const byKey = (k: string) => cleaned.find((i) => i.fieldKey === k)?.value ?? "";
    expect(byKey("audience.primary")).toMatch(/homeowners/i);
    expect(byKey("identity.products-services")).toMatch(/residential cleaning/i);
    expect(byKey("identity.category")).toMatch(/cleaning/i);
    expect(byKey("identity.sector")).toMatch(/home services/i);
    expect(byKey("goals.objectives")).toMatch(/book cleaning/i);
    expect(byKey("voice.tone")).toMatch(/service-led/i);
    expect(byKey("content.pillars")).toMatch(/cleaning/i);
    expect(byKey("positioning.value-proposition")).toMatch(/cleaning/i);
  });
});

/** Sector matrix: every sector template needs its own positive evidence
 *  cluster; no sector may borrow another's audience/objective, and an
 *  unknown business gets honest gaps, never the last-added template. */
const MATRIX: ReadonlyArray<{ name: string; title: string; excerpt: string; sector: RegExp; pack: string; audience: RegExp; forbidden: RegExp }> = [
  { name: "R Test", title: "Ta Example", excerpt: "A traditional Maltese restaurant in Valletta serving traditional Maltese dishes, ftira and rabbit. Diners and tourists book a table for lunch and dinner from our seasonal menu.", sector: /hospitality|restaurants/i, pack: "hospitality", audience: /locals|tourists|diners|guests/i, forbidden: /estate agency|homeowners|shoppers looking for dresses/i },
  { name: "F Test", title: "Atelier Example", excerpt: "Women's boutique in Valletta: resort wear, dresses, scarves and jewellery in silk, linen and cashmere. Shop the clothing collections online.", sector: /fashion/i, pack: "fashion-retail", audience: /shoppers/i, forbidden: /estate agency|fill tables|homeowners/i },
  { name: "S Test", title: "Elena Example", excerpt: "Hair and beauty salon in Sliema: hair styling, blowdry, facials, manicure, pedicure and waxing. Clients book appointments with our stylists.", sector: /salons/i, pack: "salons-spas", audience: /clients/i, forbidden: /estate agency|fill tables|shoppers/i },
  { name: "Fit Test", title: "Move Example", excerpt: "Personal training studio in Sliema: personal training, Pilates, boxing and nutrition coaching for clients and members. Book sessions with a coach.", sector: /fitness/i, pack: "fitness-coaching", audience: /clients|members/i, forbidden: /estate agency|sell products online|fill tables/i },
  { name: "H Test", title: "Casa Example", excerpt: "Small luxury boutique hotel with nine suites in Valletta, Malta. Guests, travellers and couples book direct stays; check-in from 3pm, breakfast served daily for guests.", sector: /hotels/i, pack: "hotels-experiences", audience: /guests|travellers/i, forbidden: /estate agency|shoppers|homeowners/i },
  { name: "RE Test", title: "Perry Example", excerpt: "Family-run Malta estate agency since 1981 in Sliema. Residential sales, commercial sales and lettings for buyers, sellers, landlords and tenants. Search properties for sale and book a viewing.", sector: /real estate/i, pack: "real-estate", audience: /buyers/i, forbidden: /boutique hotel stay|homeowners and households|fill tables/i },
  { name: "C Test", title: "Tidy Example", excerpt: EXCERPT, sector: /home services/i, pack: "home-services", audience: /homeowners/i, forbidden: /estate agency|listings|fill tables/i },
  { name: "E Test", title: "ESE Example", excerpt: "European School of English in St Julian's, Malta. Learn English with General English, Intensive English and private lessons for students and learners. Student accommodation includes host families and hotel options; couples can stay together while studying.", sector: /education/i, pack: "education", audience: /students|learners/i, forbidden: /boutique hotel stay|hospitality-led|guest stays|coupled/i },
  { name: "GT Test", title: "Grant Thornton Example", excerpt: "Professional services firm in Malta providing audit, tax and advisory services to businesses. Our audit, tax compliance and business advisory teams support finance leaders and companies; global mobility tax services help employers relocating staff. Contact us to talk to our team.", sector: /professional services/i, pack: "professional-services", audience: /businesses|finance leaders/i, forbidden: /drivers|riders|estate agency|fill tables|sell products online/i },
];

describe("sector template matrix (cross-leakage)", () => {
  for (const row of MATRIX) {
    it(`${row.pack}: own sector/audience only`, async () => {
      const { fields, service } = harness(row.name, row.title, row.excerpt, "https://example.com.mt");
      await service.build("account-1", "brand-1", {});
      const byKey = (k: string) => fields.find((f) => f.fieldKey === k)?.value ?? "";
      expect(byKey("identity.sector"), row.pack).toMatch(row.sector);
      expect(resolveBrandSectorClassification(fields).sectorPackId, row.pack).toBe(row.pack);
      expect(byKey("audience.primary"), row.pack).toMatch(row.audience);
      const core = [byKey("audience.primary"), byKey("identity.category"), byKey("goals.objectives"), byKey("positioning.value-proposition")].join(" | ");
      expect(core, row.pack).not.toMatch(row.forbidden);
    });
  }

  it("unknown generic business: honest gaps, no invented sector template", async () => {
    const excerpt = "Example Holdings is a company based in Malta. Contact us for more information about what we do and how we can help. Our team works with partners across the island.";
    const { fields, service } = harness("Example Holdings Test", "Example Holdings", excerpt, "https://exampleholdings.com.mt");
    await service.build("account-1", "brand-1", {});
    const byKey = (k: string) => fields.find((f) => f.fieldKey === k)?.value ?? "";
    const classification = resolveBrandSectorClassification(fields);
    expect(classification.status).not.toBe("ready");
    expect(byKey("identity.sector")).not.toMatch(/real estate|home services|hotels|fitness|salons|fashion|hospitality/i);
    expect(byKey("audience.primary")).not.toMatch(/buyers|homeowners|guests|shoppers|diners|clients and members/i);
    expect(byKey("goals.objectives")).not.toMatch(/fill tables|sell products online|book cleaning|book direct stays|enquiries and viewings/i);
    expect(hasCleaningEvidence(excerpt)).toBe(false);
    expect(hasRealEstateEvidence(excerpt)).toBe(false);
    // Property-adjacent people alone never create an agency.
    expect(hasRealEstateEvidence("Cleaning for landlords and tenants, trusted by property management companies")).toBe(false);
    expect(hasCleaningEvidence("Boutique hotel suites, daily housekeeping and cleaning for guests")).toBe(false);
  });
});
