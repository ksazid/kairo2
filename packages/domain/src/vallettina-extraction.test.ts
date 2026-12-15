import { describe, expect, it } from "vitest";
import type { BrandBrainFieldDto } from "@kairo/contracts";
import type { KairoRepository } from "./index";
import { BrandBrainBootstrapService, type BrandBrainProposal, type PublicBrandReferenceReader } from "./brand-brain-bootstrap";
import { cleanBrandFieldProposals, hasFragmentTail } from "./brand-field-cleanup";
import { looksTruncatedBrandValue } from "./brand-grounding";

const NOW = "2026-12-15T00:00:00.000Z";
/** Vallettina Atelier re-proof regression (2026-12-15): women's boutique
 *  Valletta, silk/linen/cashmere, resort wear, jewellery/scarves/leather.
 *  Proof leaked food-led/Fill tables/Menu, cart UI, online-stone location,
 *  light-size pain and mid-word fragments. Prices are fixture values. */
const EXCERPT = [
  "Vallettina Atelier is a women's boutique at 175 Strait Street, Valletta.",
  "Timeless women's clothing and accessories in silk, linen and cashmere, including resort wear, kaftans, dresses, jewellery, scarves and leather pieces.",
  "Thoughtfully Made. Carefully selected fabrics, refined details, and timeless designs chosen for the woman who values quality.",
  "Menu Cart drawer Cart item count 0 Search Account.",
  "Collections include The Resort Wear, Timeless Elegant Neutrals, The Tuscan Leather Edit, Scarves and Jewelry.",
  "Worldwide shipping from Valletta, Malta. Shop online for dresses and resort wear.",
  "Choosing the right size and fit matters for linen dresses; see the size guide.",
].join(" ");

function service() {
  const fields: BrandBrainFieldDto[] = [];
  const repository = {
    getBrandForAccount: async () => ({ id: "brand-1", workspaceId: "workspace-1", name: "Vallettina Atelier Test", publicSourceUrl: "https://vallettinaatelier.com/" }),
    listBrandBrainFields: async () => fields.map((f) => ({ ...f, sourceIds: [...f.sourceIds] })),
    listKnowledgeSources: async () => [{ id: "source-1", workspaceId: "workspace-1", brandId: "brand-1", type: "url", status: "active", sourceUrl: "https://vallettinaatelier.com/", createdAt: NOW, updatedAt: NOW }],
    createKnowledgeSource: async () => { throw new Error("exists"); },
    recordInferredBrandBrainField: async (_a: string, _b: string, input: { section: BrandBrainFieldDto["section"]; fieldKey: string; value: string; sourceIds: string[] }) => {
      const field: BrandBrainFieldDto = { id: `field-${input.fieldKey}`, workspaceId: "workspace-1", brandId: "brand-1", section: input.section, fieldKey: input.fieldKey, value: input.value, state: "inferred", sourceIds: [...input.sourceIds], version: 1, updatedAt: NOW };
      fields.splice(0, fields.length, ...fields.filter((i) => i.fieldKey !== input.fieldKey), field);
      return field;
    },
  } as unknown as KairoRepository;
  const reader: PublicBrandReferenceReader = {
    read: async (url) => ({
      url, title: "Vallettina Atelier", excerpt: EXCERPT, retrievedAt: NOW,
      extraction: {
        language: "en-MT", location: "Valletta, Malta — online stone",
        categories: ["Cart drawer", "Cart item count", "0", "The Resort Wear", "Scarves", "Jewelry", "The Art of Gi"],
        products: [{ name: "Cart drawer" }, { name: "White Linen Top With Lace Details" }, { name: "Linen Striped Midi Dress" }],
        offers: [
          { name: "White Linen Top With Lace Details", amount: 80, currency: "EUR", channel: "website", observedAt: NOW, url },
          { name: "Linen Striped Midi Dress", amount: 120, currency: "EUR", channel: "website", observedAt: NOW, url },
        ],
      },
    }),
  };
  return { fields, service: new BrandBrainBootstrapService(repository, undefined, reader) };
}

describe("Vallettina Atelier fashion boutique extraction", () => {
  it("no restaurant leakage, cart UI, suffix junk or fragments", async () => {
    const { fields, service: svc } = service();
    await svc.build("account-1", "brand-1", {});
    const byKey = (k: string) => fields.find((f) => f.fieldKey === k)?.value ?? "";
    const all = fields.map((f) => f.value).join(" | ");
    expect(byKey("identity.category")).toMatch(/fashion|retail/i);
    expect(byKey("identity.sector")).toMatch(/fashion|retail/i);
    expect(all).not.toMatch(/food-led|fill tables|cart drawer|cart item count|online stone|light size|The Art of Gi/i);
    expect(byKey("identity.products-services")).not.toMatch(/\b0\b/);
    expect(byKey("identity.geography")).toContain("Valletta");
    expect(byKey("goals.objectives")).not.toMatch(/fill tables/i);
    expect(byKey("voice.tone")).not.toMatch(/food-led/i);
    expect(byKey("audience.pains")).not.toMatch(/light size/i);
    for (const f of fields) expect(hasFragmentTail(f.value), f.fieldKey).toBe(false);
  });

  it("cleanup rewrites sector leakage and drops fragments", () => {
    const proposal = (fieldKey: string, value: string, section: BrandBrainProposal["section"]): BrandBrainProposal =>
      ({ section, fieldKey, value, sourceIds: ["s"], evidence: "quote-derived", evidenceQuote: value });
    const cleaned = cleanBrandFieldProposals([
      proposal("voice.tone", "Warm, welcoming and food-led, centred on dresses", "voice"),
      proposal("goals.objectives", "Fill tables", "goals"),
      proposal("identity.products-services", "The Resort Wear, Scarves, Jewelry, The Art of Gi, Cart drawer, 0", "identity"),
      proposal("identity.geography", "Valletta, Malta — online stone", "identity"),
      proposal("audience.pains", "Choosing the light size and fit", "audience"),
      proposal("boundaries.claims-to-avoid", "Verify before repeating: only to the boutique's location in v", "boundaries"),
      proposal("audience.motivations", "Thoughtfully Made Carefully selected fabrics, refined details, and timeless designs — chosen for the", "audience"),
    ], { brandName: "Vallettina Atelier Test", pageTitle: "Vallettina Atelier", vocabulary: [EXCERPT] });
    const byKey = (k: string) => cleaned.find((i) => i.fieldKey === k)?.value;
    expect(byKey("voice.tone")).toMatch(/style-led/);
    expect(byKey("goals.objectives")).toBe("Sell products online");
    expect(byKey("identity.products-services")).not.toMatch(/Art of Gi|Cart drawer|\b0\b/);
    expect(byKey("identity.geography")).toBe("Valletta, Malta");
    expect(byKey("audience.pains")).toMatch(/right size/);
    expect(byKey("boundaries.claims-to-avoid")).toBeUndefined();
    expect(byKey("audience.motivations")).toBeUndefined();
  });

  it("fragment tails look truncated", () => {
    expect(looksTruncatedBrandValue("The Resort Wear, Scarves, The Art of Gi")).toBe(true);
    expect(looksTruncatedBrandValue("only to the boutique's location in v")).toBe(true);
    expect(looksTruncatedBrandValue("Scarves, Jewelry, Resort Wear")).toBe(false);
  });
});
