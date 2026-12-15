import { describe, expect, it } from "vitest";
import { dnaFromBrandFields, fillTemplateWithDna, sectorFromText, selectTemplatesForBrand, type BrandDna } from "./brand-template-dna";

const duke: BrandDna = {
  brandName: "TheDukeMan", sector: "bike-auto", audience: "KTM 390 Duke riders",
  products: ["KTM 390 Duke stories"], offers: [], location: "Malta",
  voicePhrases: ["explained simply"], pillars: ["pre-ride checks"], proof: [],
  competitors: [], approvedExamples: [], language: "en-MT", objective: "saves",
  kit: { colours: ["#1c1a17", "#faf7f2", "#ea580c"], hasPhoto: true },
};
const naan: BrandDna = {
  brandName: "Naan Bar Malta", sector: "restaurant", audience: "Valletta diners",
  products: ["biryani", "naan", "curry"],
  offers: [{ name: "Chicken Biryani", price: "€10", channel: "instagram", observedDate: "2026-12-03" }],
  location: "Valletta, Malta", voicePhrases: ["warm naan, bold flavour"], pillars: ["first visit"],
  proof: ["Review quote: best naan in Valletta"], competitors: [], approvedExamples: [],
  language: "en-MT", objective: "footfall",
  kit: { colours: ["#fef3c7", "#451a03", "#b45309"], hasPhoto: false },
};
describe("brand DNA template mapping", () => {
  it("same goal, contrasting brands: different copy, palette, CTA", () => {
    const d = fillTemplateWithDna("checklist-post", duke)[0]!;
    const n = fillTemplateWithDna("checklist-post", naan)[0]!;
    expect(d.slots.headline).not.toBe(n.slots.headline);
    expect(d.palette).not.toEqual(n.palette);
    expect(d.slots.cta).toBe("Save this"); expect(n.slots.cta).toBe("Visit us");
    expect(d.slots.body).toContain("explained simply");
    expect(n.slots.body).toContain("warm naan, bold flavour");
    expect(d.truth.pass && n.truth.pass).toBe(true);
  });
  it("selection: proof/price templates deprioritised without evidence, boosted with it", () => {
    const dukeTop = selectTemplatesForBrand(duke, { goal: "proof", format: "post", count: 16 });
    expect(dukeTop.find((x) => x.template.id === "testimonial-proof")!.score).toBeLessThan(0);
    const naanTop = selectTemplatesForBrand(naan, { goal: "offer", format: "post", count: 3 });
    expect(naanTop[0]!.template.id).toBe("price-anchor");
    expect(fillTemplateWithDna("price-anchor", naan)[0]!.slots.price).toBe("€10");
    expect(fillTemplateWithDna("price-anchor", duke)[0]!.truth.pass).toBe(false);
  });
  it("unconfirmed fields never enter DNA", () => {
    const dna = dnaFromBrandFields("X", [
      { fieldKey: "identity.products-services", value: "secret product", state: "suggested" },
      { fieldKey: "identity.offers", value: "Thing €5 instagram 2026-12-01", state: "inferred" },
      { fieldKey: "voice.phrases", value: "confirmed voice", state: "confirmed" },
    ]);
    expect(dna.products).toEqual([]); expect(dna.offers).toEqual([]);
    expect(dna.voicePhrases).toEqual(["confirmed voice"]);
  });
  it("professional services: insight/guide goals win, visit goals and CTA do not", () => {
    expect(sectorFromText("Professional Services Audit, tax and advisory firm")).toBe("professional-services");
    expect(sectorFromText("Education English language school")).toBe("education");
    const firm: BrandDna = {
      brandName: "Grant Thornton Malta", sector: "professional-services",
      audience: "Businesses and finance leaders in Malta",
      products: ["Audit services", "Tax services", "Advisory services"], offers: [],
      voicePhrases: ["expert, trusted and clear"], pillars: ["Expert insight"],
      proof: [], competitors: [], approvedExamples: [], objective: "enquiries",
      kit: { colours: [], hasPhoto: false },
    };
    const top = selectTemplatesForBrand(firm, { format: "post", count: 16 });
    expect(["tip", "checklist", "lead-magnet", "myth-fact", "question", "announcement"]).toContain(top[0]!.template.goal);
    for (const id of ["hero-dish", "first-time", "location-pin", "weekend-plan"]) {
      expect(top.find((x) => x.template.id === id)!.score).toBeLessThan(0);
    }
    expect(fillTemplateWithDna("tip-of-day", firm)[0]!.slots.cta).toBe("Talk to our team");
  });
});
