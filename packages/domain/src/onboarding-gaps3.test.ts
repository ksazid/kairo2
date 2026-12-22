import { describe, expect, it } from "vitest";
import {
  categoryExpertiseLabel, identityFirstOfferOptions, primaryOfferCluster,
  straightOfferSuggestion,
} from "./straight-path";
import { evidenceExcludingOfferSuggestion, isJunkSuggestion } from "./brand-brain-wiring";
import { blockedFallbackSuggestion, straightCategorySuggestion } from "./shadow-layers";
import { blockedAlternatePaths } from "./blocked-crawler";
import { inferSuggestions, pickOnboardingMedia, scrapeStandard, straightPathProposals } from "./onboarding-rebuild";
import { confirmedOfferCopy } from "./brand-brain-wiring";

/** gaps3 shadow 12/12 spec mapped onto the live functions. */
describe("gaps3 offer-first identity/sector evidence gate", () => {
  it("physio clinic never Dental first; physiotherapy first", () => {
    const evidence = "Physio Clinic Malta physiotherapy Pilates";
    const options = identityFirstOfferOptions("clinics", evidence,
      ["Clinic appointments and health checks", "Physiotherapy and rehabilitation", "Dental treatments", "Aesthetic treatments"]);
    expect(options[0]).toBe("Physiotherapy and rehabilitation");
    expect(options).not.toContain("Dental treatments");
    expect(isJunkSuggestion("Dental treatments", { pack: "clinics", evidence })).toBe(true);
    expect(straightCategorySuggestion("Physio Clinic Malta", "physiotherapy rehabilitation")).toBe("Physiotherapy clinic");
    expect(blockedFallbackSuggestion("Physio Clinic Malta", "https://physioclinic.example.mt").offerSuggestion)
      .toBe("Physiotherapy and rehabilitation");
  });
  it("restaurant never Café/brunch unless café-primary evidence", () => {
    const restaurant = "one80 restaurant dining Mellieha brunch menu coffee";
    expect(primaryOfferCluster("hospitality", restaurant)?.label).toBe("Restaurant dining and menus");
    expect(isJunkSuggestion("Café, brunch and bakery", { pack: "hospitality", evidence: restaurant })).toBe(true);
    const cafe = "Sunny Cafe coffee brunch";
    expect(primaryOfferCluster("hospitality", cafe)?.label).toMatch(/caf/i);
    expect(isJunkSuggestion("Café, brunch and bakery", { pack: "hospitality", evidence: cafe })).toBe(false);
    expect(straightCategorySuggestion("Sunny Cafe", "coffee brunch")).toBe("Café");
  });
  it("barber never Nails first; Barbering and grooming standalone", () => {
    const evidence = "D'Joker Barber barbershop grooming";
    const options = identityFirstOfferOptions("salons-spas", evidence,
      ["Hair and beauty treatments", "Barbering and grooming", "Spa and massage treatments", "Nails and manicures"]);
    expect(options[0]).toBe("Barbering and grooming");
    expect(options).not.toContain("Nails and manicures");
    expect(straightCategorySuggestion("D'Joker Barber", "barbershop grooming")).toBe("Barbershop");
  });
  it("category expertise mapping whole, not first word", () => {
    expect(categoryExpertiseLabel("Nails, barbering and grooming", "D'Joker Barber"))
      .toBe("Barbering and grooming");
    expect(straightOfferSuggestion("Nails, barbering and grooming", "salons-spas", "D'Joker Barber"))
      .toBe("Barbering and grooming");
    // Specific services keep their name.
    expect(categoryExpertiseLabel("Balayage, hair styling", "Hair Haven")).toBeUndefined();
  });
  it("evidence excludes the offer/products-services suggestion itself everywhere", () => {
    const fields = [
      { fieldKey: "identity.category", value: "Physiotherapy clinic", state: "inferred" },
      { fieldKey: "identity.products-services", value: "Dental treatments", state: "inferred" },
      { fieldKey: "identity.offers", value: "Café, brunch and bakery", state: "inferred" },
      { fieldKey: "identity.sector-pack-id", value: "clinics", state: "confirmed" },
    ];
    const evidence = evidenceExcludingOfferSuggestion(fields, "Physio Clinic Malta");
    expect(evidence).not.toContain("Dental");
    expect(evidence).not.toContain("Café");
    expect(primaryOfferCluster("clinics", evidence)?.key).toBe("physio");
    // Owner-confirmed offer is a fact and stays as evidence.
    const confirmed = evidenceExcludingOfferSuggestion(
      fields.map((f) => f.fieldKey === "identity.products-services" ? { ...f, state: "confirmed" } : f));
    expect(confirmed).toContain("Dental treatments");
  });
  it("inferSuggestions services identity-first (physio/barber)", () => {
    const physio = inferSuggestions(scrapeStandard(
      "<html><head><title>Physio Clinic Malta</title></head><body><h1>Physio Clinic</h1><p>Physiotherapy and rehabilitation in Mosta, Malta. We help patients recover from sports injuries, back pain and post-operative rehabilitation with personalised treatment plans. Dental referrals welcome from partner clinics nearby.</p></body></html>",
      "https://physioclinic.example.mt", "2026-12-21"), "Physio Clinic Malta");
    expect(physio.services[0]).toMatch(/physio/i);
    const barber = inferSuggestions(scrapeStandard(
      "<html><head><title>D'Joker Barber</title></head><body><h1>Barber</h1><p>Barbering and grooming in Malta. Classic haircuts, beard trims and hot towel shaves for regular clients who book ahead every week. Nails by appointment through our partner studio next door.</p></body></html>",
      "https://djokerbarber.example.mt", "2026-12-21"), "D'Joker Barber");
    expect(barber.services[0]).toMatch(/barber/i);
  });
});

describe("gaps3 price/media + blocked alternate", () => {
  it("pricing subpage typed offer carries channel+date; listing isolated", () => {
    const proposals = straightPathProposals([{
      url: "https://physioclinic.example.mt/pricing", title: "Physio Clinic Malta",
      excerpt: "Physio Clinic Malta physiotherapy clinic in Mosta, Malta. Physiotherapy and rehabilitation for sports injuries, back pain and post-operative recovery with personalised treatment plans for patients across Malta. Physiotherapy €50.",
      sourceId: "s1",
      extraction: { offers: [
        { name: "Penthouse listing", amount: 450000, currency: "EUR", channel: "website", observedAt: "2026-12-21", url: "https://physioclinic.example.mt/listings/penthouse" },
        { name: "Physiotherapy", amount: 50, currency: "EUR", channel: "website", observedAt: "2026-12-21", url: "https://physioclinic.example.mt/pricing" },
      ] },
    }], "Physio Clinic Malta", "2026-12-21");
    const offer = proposals.find((p) => p.fieldKey === "identity.offers");
    expect(offer?.value).toContain("Physiotherapy — EUR 50.00 (website · 2026-12-21)");
    expect(offer?.value).not.toContain("450");
    expect(confirmedOfferCopy("Penthouse €450,000 listing").price).toBe("");
  });
  it("gallery/hero real media before sample/placeholder, logo excluded", () => {
    const media = pickOnboardingMedia("clinics",
      [{ url: "https://x.example/logo.png", alt: "" },
       { url: "https://x.example/gallery/room.jpg", alt: "" },
       { url: "https://x.example/hero.webp", alt: "" }],
      [{ url: "https://stock.example/dental.jpg", alt: "dental clinic", attribution: "stock" }]);
    expect(media.kind).toBe("real");
    expect(media.url).toContain("hero");
  });
  it("alternate paths targeted services/media first, same-host, no pricing/listings crawl", () => {
    const paths = blockedAlternatePaths("https://clinic.example.mt", [
      "https://clinic.example.mt/contact",
      "https://clinic.example.mt/gallery",
      "https://clinic.example.mt/pricing",
      "https://evil.example/pricing",
    ]);
    expect(paths.some((p) => p.endsWith("/pricing"))).toBe(false);
    expect(paths.some((p) => p.endsWith("/gallery"))).toBe(true);
    expect(paths.some((p) => p.endsWith("/listings"))).toBe(false);
    expect(paths.every((p) => p.startsWith("https://clinic.example.mt"))).toBe(true);
  });
});
