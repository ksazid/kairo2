import { describe, expect, it } from "vitest";
import type { BrandBrainFieldDto } from "@kairo/contracts";
import type { KairoRepository } from "./index";
import { BrandBrainBootstrapService, type BrandBrainProposal, type PublicBrandReferenceReader } from "./brand-brain-bootstrap";
import { boundaryClaimPhrases, cleanBrandFieldProposals, hasFitnessEvidence, isJunkClaimPhrase, isNavActionItem } from "./brand-field-cleanup";
import { resolveBrandSectorClassification } from "./brand-sector";

const NOW = "2026-12-15T00:00:00.000Z";
/** Move Better Studio (movebetterstudio.com) re-proof regression,
 *  2026-12-15: private personal-training studio in Sliema since 2013.
 *  Sector/category/location/services/prices were correct, but audience
 *  was a placeholder, objective "Sell products online", pains retail
 *  material/marks, offer nav junk + "Boxing, Nu" truncation, claims
 *  form-field junk. Evidence synthetic; prices fixture values. */
const EXCERPT = [
  "Move Better Studio is a private personal training studio in Sliema since 2013, offering personal training, partner and small group training, Pilates, boxing and nutrition coaching for clients and members.",
  "Book a session with a personal trainer, join a small group programme, or start Pilates and boxing coaching at your own pace.",
  "Clients and members train for strength, mobility and consistency, with nutrition coaching alongside their sessions.",
  "Gift vouchers are available, and partner training lets two clients share a session.",
  "Visit us at 57 Triq Tal-Katidral, Sliema, Malta.",
  "Tell us your best days or times (optional). Anything else? The programme depends only on you.",
  "Caring for the material and avoiding marks keeps leather goods looking new.",
].join(" ");

function service() {
  const fields: BrandBrainFieldDto[] = [];
  const repository = {
    getBrandForAccount: async () => ({ id: "brand-1", workspaceId: "workspace-1", name: "Move Better Studio Test", publicSourceUrl: "https://movebetterstudio.com/" }),
    listBrandBrainFields: async () => fields.map((f) => ({ ...f, sourceIds: [...f.sourceIds] })),
    listKnowledgeSources: async () => [{ id: "source-1", workspaceId: "workspace-1", brandId: "brand-1", type: "url", status: "active", sourceUrl: "https://movebetterstudio.com/", createdAt: NOW, updatedAt: NOW }],
    createKnowledgeSource: async () => { throw new Error("exists"); },
    recordInferredBrandBrainField: async (_a: string, _b: string, input: { section: BrandBrainFieldDto["section"]; fieldKey: string; value: string; sourceIds: string[] }) => {
      const field: BrandBrainFieldDto = { id: `field-${input.fieldKey}`, workspaceId: "workspace-1", brandId: "brand-1", section: input.section, fieldKey: input.fieldKey, value: input.value, state: "inferred", sourceIds: [...input.sourceIds], version: 1, updatedAt: NOW };
      fields.splice(0, fields.length, ...fields.filter((i) => i.fieldKey !== input.fieldKey), field);
      return field;
    },
  } as unknown as KairoRepository;
  const reader: PublicBrandReferenceReader = {
    read: async (url) => ({
      url, title: "Move Better Studio", excerpt: EXCERPT, retrievedAt: NOW,
      extraction: {
        language: "en-MT", location: "57 Triq Tal-Katidral, Sliema, MT",
        categories: ["Move Better Studio home", "All services", "Personal Training", "Pilates", "Boxing", "Nu", "sport"],
        products: [{ name: "Move Better Studio home" }, { name: "All services" }, { name: "Personal Training" }, { name: "Partner & Small Group" }, { name: "Pilates" }, { name: "Boxing" }, { name: "Nu" }],
        offers: [
          { name: "Personal Training", amount: 42, currency: "EUR", channel: "website", observedAt: NOW, url },
          { name: "Partner Training", amount: 26, currency: "EUR", channel: "website", observedAt: NOW, url },
        ],
      },
    }),
  };
  return { fields, service: new BrandBrainBootstrapService(repository, undefined, reader) };
}

describe("Move Better Studio fitness extraction", () => {
  it("fitness audience/objective/positioning, no retail leakage or nav/form junk", async () => {
    const { fields, service: svc } = service();
    await svc.build("account-1", "brand-1", {});
    const byKey = (k: string) => fields.find((f) => f.fieldKey === k)?.value ?? "";
    const all = fields.map((f) => f.value).join(" | ");

    expect(hasFitnessEvidence(EXCERPT)).toBe(true);
    expect(byKey("identity.sector")).toMatch(/fitness/i);
    expect(resolveBrandSectorClassification(fields)).toMatchObject({ status: "ready", sectorPackId: "fitness-coaching" });
    expect(byKey("audience.primary")).toMatch(/clients/i);
    expect(byKey("audience.primary")).toMatch(/members/i);
    expect(byKey("audience.primary")).not.toMatch(/to be confirmed|shoppers|diners/i);
    expect(byKey("goals.objectives")).toMatch(/book sessions|join/i);
    expect(all).not.toMatch(/sell products online|fill tables/i);
    expect(byKey("positioning.value-proposition")).toMatch(/personal training|pilates|boxing/i);
    expect(byKey("positioning.value-proposition")).not.toMatch(/products and services on its website/i);
    expect(byKey("content.pillars")).toMatch(/training|coaching/i);
    expect(byKey("content.pillars")).not.toMatch(/collections|materials|care guidance|gifting/i);
    expect(byKey("audience.pains")).not.toMatch(/material|marks|size and fit/i);
    expect(byKey("identity.products-services")).toMatch(/personal training/i);
    expect(byKey("identity.products-services")).toMatch(/pilates/i);
    expect(all).not.toMatch(/all services|studio home|\bNu\b|best days|anything else|only on you/i);
    expect(byKey("boundaries.claims-to-avoid")).not.toMatch(/best days|anything else|only on you|optional/i);
  });

  it("cleanup rewrites placeholder audience, retail objective/pains and drops nav/form junk", () => {
    const proposal = (fieldKey: string, value: string, section: BrandBrainProposal["section"]): BrandBrainProposal =>
      ({ section, fieldKey, value, sourceIds: ["s"], evidence: "quote-derived", evidenceQuote: value });
    const cleaned = cleanBrandFieldProposals([
      proposal("audience.primary", "Primary audience to be confirmed from public source evidence", "audience"),
      proposal("goals.objectives", "Sell products online", "goals"),
      proposal("audience.pains", "Caring for the material and avoiding marks", "audience"),
      proposal("positioning.value-proposition", "Move Better Studio provides the products and services on its website.", "positioning"),
      proposal("identity.products-services", "Move Better Studio home, All services, Personal Training, Partner & Small Group, Pilates, Boxing, Nu, sport", "identity"),
      proposal("boundaries.claims-to-avoid", "Verify before repeating: best days or times (optional) anything else?; only on you; only", "boundaries"),
      proposal("content.pillars", "Collections, styling, materials and care guidance", "content-strategy"),
    ], { brandName: "Move Better Studio Test", pageTitle: "Move Better Studio", vocabulary: [EXCERPT] });
    const byKey = (k: string) => cleaned.find((i) => i.fieldKey === k)?.value;
    expect(byKey("audience.primary")).toMatch(/clients/i);
    expect(byKey("audience.primary")).toMatch(/members/i);
    expect(byKey("goals.objectives")).toMatch(/book sessions|join/i);
    expect(byKey("audience.pains") ?? "").not.toMatch(/material|marks/i);
    expect(byKey("positioning.value-proposition")).toMatch(/personal training|pilates|boxing/i);
    expect(byKey("identity.products-services")).toMatch(/Personal Training/);
    expect(byKey("identity.products-services")).not.toMatch(/home|all services|\bNu\b|\bsport\b/i);
    expect(byKey("boundaries.claims-to-avoid") ?? "").not.toMatch(/best days|anything else|only/i);
    expect(byKey("content.pillars")).toMatch(/training|coaching/i);
  });

  it("nav labels and form-field claims are junk; fitness evidence is specific", () => {
    for (const junk of ["All services", "Services", "Home", "Move Better Studio home"]) {
      expect(isNavActionItem(junk), junk).toBe(true);
    }
    for (const junk of ["best days or times (optional) anything else?", "only on you", "only", "best time to contact you (optional)"]) {
      expect(isJunkClaimPhrase(junk, EXCERPT), junk).toBe(true);
    }
    expect(boundaryClaimPhrases(EXCERPT).join("; ")).not.toMatch(/best days|anything else|only on you/i);
    expect(hasFitnessEvidence("Personal training, Pilates, boxing and nutrition coaching")).toBe(true);
    expect(hasFitnessEvidence("Women's boutique selling dresses and scarves")).toBe(false);
    expect(hasFitnessEvidence("Hair salon offering blowdry, facials and manicure")).toBe(false);
    expect(hasFitnessEvidence("Restaurant with seasonal menu and dining")).toBe(false);
  });
});
