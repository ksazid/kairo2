import { describe, expect, it } from "vitest";
import type { BrandBrainFieldDto } from "@kairo/contracts";
import type { KairoRepository } from "./index";
import { BrandBrainBootstrapService, type BrandBrainProposal, type PublicBrandReferenceReader } from "./brand-brain-bootstrap";
import { boundaryClaimPhrases, cleanBrandFieldProposals, hasSalonEvidence, isJunkOfferItem } from "./brand-field-cleanup";
import { resolveBrandSectorClassification } from "./brand-sector";

const NOW = "2026-12-15T00:00:00.000Z";
/** Elena Salon (elenasalons.com) re-proof regression, 2026-12-15:
 *  hair/aesthetic salon in Sliema/St Julian's. Proof produced sector
 *  unknown, fashion category/audience/positioning/pillars, "Fill
 *  tables", Gozo geography, MINUTES / "from from" offers and
 *  "only 15" / Soho claims. Evidence is synthetic text reflecting the
 *  ground truth plus those junk signals; prices are fixture values. */
const EXCERPT = [
  "Elena Salon is a hair and aesthetic salon offering hair styling, blowdry, facials, manicure, waxing and aesthetic treatments for clients and guests.",
  "Book an appointment for a blowdry, facial treatment or manicure with our stylists and beauty therapists.",
  "Occasion styling collections and dresses appear in a partner boutique listing beside the salon.",
  "The craft of hairdressing and crafted styles are central to the salon services menu.",
  "Visit us at 12 Triq il-Kbira, Sliema, Malta, or at 4 Triq San Gorg, St Julian's, Malta.",
  "Clients travel from Gozo for appointments, and the salon is only 15 minutes from the ferry terminal.",
  "A copied review line calls it the best hair salon in Soho.",
  "Elena Salon is the first hair and aesthetic salon in Sliema to offer combined blowdry and facial appointments.",
  "Blowdry 45 MINUTES from €35.",
  "Facial treatment 60 minutes from from €60.",
].join(" ");

function service() {
  const fields: BrandBrainFieldDto[] = [];
  const repository = {
    getBrandForAccount: async () => ({ id: "brand-1", workspaceId: "workspace-1", name: "Elena Salon Test", publicSourceUrl: "https://elenasalons.com/" }),
    listBrandBrainFields: async () => fields.map((f) => ({ ...f, sourceIds: [...f.sourceIds] })),
    listKnowledgeSources: async () => [{ id: "source-1", workspaceId: "workspace-1", brandId: "brand-1", type: "url", status: "active", sourceUrl: "https://elenasalons.com/", createdAt: NOW, updatedAt: NOW }],
    createKnowledgeSource: async () => { throw new Error("exists"); },
    recordInferredBrandBrainField: async (_a: string, _b: string, input: { section: BrandBrainFieldDto["section"]; fieldKey: string; value: string; sourceIds: string[] }) => {
      const field: BrandBrainFieldDto = { id: `field-${input.fieldKey}`, workspaceId: "workspace-1", brandId: "brand-1", section: input.section, fieldKey: input.fieldKey, value: input.value, state: "inferred", sourceIds: [...input.sourceIds], version: 1, updatedAt: NOW };
      fields.splice(0, fields.length, ...fields.filter((i) => i.fieldKey !== input.fieldKey), field);
      return field;
    },
  } as unknown as KairoRepository;
  const reader: PublicBrandReferenceReader = {
    read: async (url) => ({
      url, title: "Elena Salon", excerpt: EXCERPT, retrievedAt: NOW,
      extraction: {
        language: "en-MT", location: "Gozo, Malta",
        categories: ["MINUTES", "from from", "Hair", "Facials", "Manicure", "Waxing", "Aesthetic Treatments"],
        products: [{ name: "MINUTES" }, { name: "from from" }, { name: "Blowdry" }, { name: "Facial Treatment" }, { name: "Manicure" }],
        offers: [
          { name: "MINUTES", amount: 45, currency: "EUR", channel: "website", observedAt: NOW, url },
          { name: "from from", amount: 35, currency: "EUR", channel: "website", observedAt: NOW, url },
          { name: "Blowdry", amount: 35, currency: "EUR", channel: "website", observedAt: NOW, url },
          { name: "Facial Treatment", amount: 60, currency: "EUR", channel: "website", observedAt: NOW, url },
        ],
      },
    }),
  };
  return { fields, service: new BrandBrainBootstrapService(repository, undefined, reader) };
}

describe("Elena Salon hair & aesthetic salon extraction", () => {
  it("classifies salons-spas with salon audience/objective/voice/pillars, no fashion or Fill tables", async () => {
    const { fields, service: svc } = service();
    await svc.build("account-1", "brand-1", {});
    const byKey = (k: string) => fields.find((f) => f.fieldKey === k)?.value ?? "";
    const all = fields.map((f) => f.value).join(" | ");

    expect(hasSalonEvidence(EXCERPT)).toBe(true);
    expect(byKey("identity.category")).toMatch(/hair & beauty salon/i);
    expect(byKey("identity.sector")).toMatch(/salons|spas|beauty/i);
    expect(byKey("identity.sector-pack-id")).toBe("salons-spas");
    expect(resolveBrandSectorClassification(fields)).toMatchObject({ status: "ready", sectorPackId: "salons-spas" });

    expect(byKey("audience.primary")).toMatch(/clients/i);
    expect(byKey("audience.primary")).toMatch(/guests/i);
    expect(byKey("audience.primary")).not.toMatch(/shoppers|fashion|dresses/i);
    expect(byKey("goals.objectives")).toMatch(/book appointments/i);
    expect(all).not.toMatch(/fill tables|sell products online/i);
    expect(byKey("voice.tone")).toMatch(/style-led|beauty-led/i);
    expect(byKey("voice.tone")).not.toMatch(/craft-led|centred on services\b/i);
    expect(byKey("content.pillars")).toMatch(/services/i);
    expect(byKey("content.pillars")).toMatch(/results/i);
    expect(byKey("content.pillars")).toMatch(/behind the scenes/i);
    expect(byKey("content.pillars")).not.toMatch(/collections|materials|care guidance|maker|gifting/i);
    expect(byKey("positioning.value-proposition")).toMatch(/hair & beauty salon|hair and aesthetic salon/i);
    expect(byKey("positioning.value-proposition")).not.toMatch(/fashion|dresses|collections|makes/i);

    // Address evidence (Sliema / St Julian's) beats structured Gozo and
    // "clients travel from Gozo" passing mentions.
    expect(byKey("identity.geography")).toContain("Sliema");
    expect(byKey("identity.geography")).toContain("St Julian");
    expect(byKey("identity.geography")).not.toMatch(/gozo/i);

    // Services are the offerings; duration/from labels are not offers.
    expect(byKey("identity.products-services")).toMatch(/blowdry|blow-dry/i);
    expect(byKey("identity.products-services")).toMatch(/facial|manicure|waxing|aesthetic/i);
    expect(byKey("identity.offers")).toMatch(/blowdry/i);
    expect(byKey("identity.offers")).toMatch(/facial/i);
    expect(all).not.toMatch(/\bMINUTES\b|from from/i);
    expect(byKey("identity.offers")).not.toMatch(/45\.00/);

    // Fragment / foreign-place claims never survive; a corroborated
    // local claim may.
    expect(byKey("boundaries.claims-to-avoid")).not.toMatch(/only 15|soho/i);
  });

  it("cleanup rewrites fashion/Fill-tables/craft leakage for a salon and drops junk offers/claims", () => {
    const proposal = (fieldKey: string, value: string, section: BrandBrainProposal["section"]): BrandBrainProposal =>
      ({ section, fieldKey, value, sourceIds: ["s"], evidence: "quote-derived", evidenceQuote: value });
    const cleaned = cleanBrandFieldProposals([
      proposal("identity.category", "Fashion / retail — dresses, collections", "identity"),
      proposal("identity.sector", "Fashion / Retail", "identity"),
      proposal("identity.geography", "Gozo, Malta", "identity"),
      proposal("audience.primary", "Shoppers looking for dresses and fashion collections", "audience"),
      proposal("positioning.value-proposition", "Elena Salon makes dresses and fashion collections.", "positioning"),
      proposal("voice.tone", "Warm, clear and craft-led, centred on services", "voice"),
      proposal("content.pillars", "Collections, styling, materials and care guidance", "content-strategy"),
      proposal("goals.objectives", "Fill tables", "goals"),
      proposal("identity.products-services", "MINUTES, from from, Blowdry, Facials, Manicure", "identity"),
      proposal("identity.offers", "MINUTES — EUR 45.00 (website · 2026-12-15); from from — EUR 35.00 (website · 2026-12-15); Blowdry 45 MINUTES from — EUR 35.00 (website · 2026-12-15); Facial treatment from from — EUR 60.00 (website · 2026-12-15)", "identity"),
      proposal("boundaries.claims-to-avoid", "Verify before repeating: only 15; best hair salon in Soho; first hair and aesthetic salon in Sliema", "boundaries"),
    ], { brandName: "Elena Salon Test", pageTitle: "Elena Salon", vocabulary: [EXCERPT] });
    const byKey = (k: string) => cleaned.find((i) => i.fieldKey === k)?.value;
    expect(byKey("identity.category")).toMatch(/hair & beauty salon/i);
    expect(byKey("identity.sector")).toMatch(/salons|spas|beauty/i);
    expect(byKey("identity.geography")).toContain("Sliema");
    expect(byKey("identity.geography")).not.toMatch(/gozo/i);
    expect(byKey("audience.primary")).toMatch(/clients/i);
    expect(byKey("audience.primary")).toMatch(/guests/i);
    expect(byKey("positioning.value-proposition")).toMatch(/salon/i);
    expect(byKey("positioning.value-proposition")).not.toMatch(/dresses|fashion collections/i);
    expect(byKey("voice.tone")).toMatch(/style-led|beauty-led/i);
    expect(byKey("voice.tone")).not.toMatch(/craft-led|centred on services\b/i);
    expect(byKey("content.pillars")).toMatch(/services/i);
    expect(byKey("content.pillars")).toMatch(/results|behind the scenes/i);
    expect(byKey("goals.objectives")).toMatch(/book appointments/i);
    expect(byKey("identity.products-services")).not.toMatch(/MINUTES|from from/i);
    expect(byKey("identity.offers")).toMatch(/Blowdry — EUR 35/);
    expect(byKey("identity.offers")).toMatch(/Facial treatment — EUR 60/);
    expect(byKey("identity.offers")).not.toMatch(/MINUTES|from from|45\.00/);
    expect(byKey("boundaries.claims-to-avoid")).not.toMatch(/only 15|soho/i);
    expect(byKey("boundaries.claims-to-avoid")).toMatch(/first hair and aesthetic salon in Sliema/i);
  });

  it("duration/from labels are junk offer items and fragment/foreign claims are dropped", () => {
    for (const junk of ["MINUTES", "45 minutes", "60 mins", "duration", "from", "from from", "From From"]) {
      expect(isJunkOfferItem(junk, EXCERPT), junk).toBe(true);
    }
    for (const good of ["Blowdry", "Facial Treatment", "Manicure", "Waxing"]) {
      expect(isJunkOfferItem(good, EXCERPT), good).toBe(false);
    }
    expect(hasSalonEvidence("Hair styling, blowdry, facials and manicure appointments")).toBe(true);
    expect(hasSalonEvidence("Aesthetic clinic offering waxing and facials")).toBe(true);
    expect(hasSalonEvidence("Women's boutique selling dresses, scarves and jewellery")).toBe(false);
    expect(hasSalonEvidence("Dental clinic with doctors, patients and treatments")).toBe(false);
    const phrases = boundaryClaimPhrases(EXCERPT);
    expect(phrases.join("; ")).not.toMatch(/only 15|soho/i);
  });
});
