import { describe, expect, it } from "vitest";
import type { BrandBrainFieldDto } from "@kairo/contracts";
import { suggestSectorPackFromText, tokenizeSectorRoutingText } from "./sector-routing";
import { resolveBrandSectorClassification } from "./brand-sector";

function field(fieldKey: string, value: string): BrandBrainFieldDto {
  return { id: fieldKey, workspaceId: "w", brandId: "b", fieldKey, section: "identity", value, state: "inferred", sourceIds: ["source-1"], version: 1, updatedAt: "2026-11-24T00:00:00Z" };
}

// Held-out paraphrases: none of these phrases appear in the prototype
// texts the bundle was generated from. Calibration on this set:
// argmax 55/56; at threshold 0.30 / margin 0.03, 54 suggested correctly,
// 0 suggested wrongly, 2 abstained (weak AI paraphrase, physio overlap).
const PARAPHRASES: ReadonlyArray<readonly [string, string]> = [
    ["Conversational assistants that answer support tickets and summarise documents for software teams", "ai-technology"],
    ["Cloud platform with APIs and analytics dashboards for product developers", "ai-technology"],
    ["Machine learning models that automate document processing and data extraction", "ai-technology"],
    ["Cybersecurity monitoring and devops tooling for engineering teams", "ai-technology"],
    ["Guided pilgrim groups travelling to Makkah and Madinah with visa support", "umrah-religious-travel"],
    ["Religious travel packages for Hajj and Umrah with accommodation near the mosque", "umrah-religious-travel"],
    ["Spiritual journeys to the holy cities with ziyarat tours and prayer guidance", "umrah-religious-travel"],
    ["Pilgrimage travel agency arranging Ramadan trips to Saudi Arabia", "umrah-religious-travel"],
    ["Sports motorbikes, helmets and protective riding gear with a service workshop", "motorcycles"],
    ["Adventure touring bikes and cruisers, test rides and spare parts", "motorcycles"],
    ["Motorcycle dealership selling naked bikes, exhausts and tyres", "motorcycles"],
    ["Two-wheeled machines for riders who love torque and open roads", "motorcycles"],
    ["Coaching for civil services aspirants covering prelims, mains and interview", "ias-upsc-education"],
    ["Test series and answer writing practice for IAS candidates", "ias-upsc-education"],
    ["Current affairs, polity and ethics classes for UPSC preparation", "ias-upsc-education"],
    ["Mentorship programme for Indian bureaucracy examination students", "ias-upsc-education"],
    ["Family-run trattoria serving fresh pasta, seasonal dishes and local wine", "hospitality"],
    ["Bakery and cafe with pastries, cakes, coffee and brunch", "hospitality"],
    ["Vineyard estate producing vintage wines with cellar tastings and harvest tours", "hospitality"],
    ["Seafood restaurant with a chef-led menu, oysters and harbour views", "hospitality"],
    ["Fine jewellery boutique with diamond rings, sapphires and gold necklaces", "fashion-retail"],
    ["Womenswear collections, dresses and resort clothing by local designers", "fashion-retail"],
    ["Handmade pottery, ceramics and blown glassware gifts", "fashion-retail"],
    ["Leather handbags, satchels and footwear in a fashion boutique", "fashion-retail"],
    ["Veterinary practice caring for dogs, cats and small pets with surgery and vaccinations", "clinics"],
    ["Dental practice offering orthodontics, implants and teeth whitening", "clinics"],
    ["Physiotherapy and rehabilitation for sports injuries and back pain", "clinics"],
    ["Private medical centre with doctors, screening and specialist appointments", "clinics"],
    ["Estate agency selling apartments, penthouses and villas across Malta", "real-estate"],
    ["Property lettings for landlords and tenants, long lets and rentals", "real-estate"],
    ["Homes for sale with valuations, mortgage advice and neighbourhood guides", "real-estate"],
    ["Residential and commercial property listings for buyers and sellers", "real-estate"],
    ["Hair studio for colour, cuts, blow dries and styling", "salons-spas"],
    ["Day spa with facials, massage, manicures and pedicures", "salons-spas"],
    ["Barbershop grooming, beard trims and hot towel shaves", "salons-spas"],
    ["Beauty treatments, waxing, nails and skincare rituals", "salons-spas"],
    ["Boat trips and catamaran cruises around the island with swimming stops", "hotels-experiences"],
    ["Boutique guesthouse with suites, sea-view rooms and breakfast for guests", "hotels-experiences"],
    ["Guided sightseeing excursions and visitor attractions for tourists", "hotels-experiences"],
    ["Harbour cruises, snorkelling trips and holiday experiences in Malta", "hotels-experiences"],
    ["Personal training studio with strength coaching and nutrition plans", "fitness-coaching"],
    ["Yoga and pilates classes for mobility, recovery and wellbeing", "fitness-coaching"],
    ["Boxing and crossfit workouts, conditioning for athletes", "fitness-coaching"],
    ["Gym memberships, exercise classes and weight loss coaching", "fitness-coaching"],
    ["Plumbers and electricians for repairs, installations and maintenance", "home-services"],
    ["House cleaning, deep cleans and regular domestic cleaning services", "home-services"],
    ["Painting, decorating, tiling and home renovations by local tradesmen", "home-services"],
    ["Gardening, landscaping and pest control for homes and gardens", "home-services"],
    ["Chartered accountants offering audit, tax and advisory for companies", "professional-services"],
    ["Law firm for contracts, conveyancing, wills and litigation", "professional-services"],
    ["Bookkeeping, payroll and VAT compliance for small businesses", "professional-services"],
    ["Corporate finance consulting, governance and regulatory advice", "professional-services"],
    ["Language school teaching English courses to international students", "education"],
    ["Kindergarten and primary school with caring teachers and a creative curriculum", "education"],
    ["Tutoring and exam preparation for college students", "education"],
    ["Online learning academy with certificates and vocational training", "education"],
];

describe("Model2Vec sector routing", () => {
  it.each(PARAPHRASES)("routes held-out paraphrase to %s sector: %s", (text, expected) => {
    const result = suggestSectorPackFromText(text);
    // Suggestion may abstain on the two calibrated weak cases, but must
    // never suggest a wrong sector.
    expect([expected, null]).toContain(result.sectorPackId);
    if (result.sectorPackId) {
      expect(result.score).toBeGreaterThanOrEqual(0.3);
      expect(result.margin).toBeGreaterThanOrEqual(0.03);
      expect(result.runnerUp).not.toBeNull();
    }
  });

  it("suggests the calibrated majority of paraphrases correctly", () => {
    const suggested = PARAPHRASES.filter(([text, expected]) => suggestSectorPackFromText(text).sectorPackId === expected);
    expect(suggested.length).toBeGreaterThanOrEqual(54);
  });

  it.each([
    ["Boat trips and catamaran cruises around the island with swimming stops", "hotels-experiences"],
    ["Vineyard estate producing vintage wines with cellar tastings and harvest tours", "hospitality"],
    ["Fine jewellery boutique with diamond rings, sapphires and gold necklaces", "fashion-retail"],
    ["Veterinary practice caring for dogs, cats and small pets with surgery and vaccinations", "clinics"],
    ["Dental practice offering orthodontics, implants and teeth whitening", "clinics"],
  ])("required case %s -> %s", (text, expected) => {
    expect(suggestSectorPackFromText(text).sectorPackId).toBe(expected);
  });

  it.each([
    "zxqw blorple fnord quuxle wibble snarp",
    "Wholesale industrial machinery and factory conveyor components",
    "Funeral directors and memorial services for families",
    "Supermarket grocery delivery with fresh vegetables and household goods",
    "Wedding photographer and videography for celebrations",
    "",
  ])("no-match text gets no suggestion: %s", (text) => {
    expect(suggestSectorPackFromText(text).sectorPackId).toBeNull();
  });

  it.each(["Property", "Beauty products", "Coaching and training", "Retail shop", "Boutique stays"])(
    "short ambiguous label never guesses: %s",
    (text) => {
      expect(suggestSectorPackFromText(text).sectorPackId).toBeNull();
    },
  );

  it("never suggests generic", () => {
    const result = suggestSectorPackFromText("general local business company services products customers shop store online orders");
    expect(result.sectorPackId).not.toBe("generic");
  });

  it("tokenizes whole words, plural stems and ## subwords from the bounded vocab", () => {
    const tokens = tokenizeSectorRoutingText("Catamarans, vaccinations and jewellery!");
    expect(tokens).toContain("jewellery");
    expect(tokens.some((token) => token.startsWith("##"))).toBe(true);
    expect(tokenizeSectorRoutingText("zxqw blorple")).toEqual([]);
  });
});

describe("embedding fallback in Brand sector classification", () => {
  it("adds a suggestion-only candidate when deterministic classification is missing, never ready", () => {
    const result = resolveBrandSectorClassification([
      field("identity.category", "Sailing excursions around the island"),
      field("identity.description", "Swimming stops and sunset views for holiday guests"),
    ]);
    expect(result.status).toBe("missing");
    expect(result.sectorPackId).toBeUndefined();
    expect(result.candidatePackIds).toEqual(["hotels-experiences"]);
    expect(result.reason).toContain("Embedding suggestion: hotels-experiences");
    // Empty sourceIds: bootstrap persistence must not turn this into an
    // inferred sector that then resolves ready without owner confirmation.
    expect(result.sourceIds).toEqual([]);
  });

  it("suggests clinics for a vet paraphrase with no deterministic signal", () => {
    const result = resolveBrandSectorClassification([
      field("identity.description", "Care for dogs, cats and small pets with vaccinations, surgery and health checks for animals"),
    ]);
    expect(result.status).toBe("missing");
    expect(result.candidatePackIds).toEqual(["clinics"]);
  });

  it("names the embedding suggestion when deterministic candidates conflict, without deciding", () => {
    const result = resolveBrandSectorClassification([
      field("identity.category", "Restaurant dining"),
      field("identity.products-services", "Handmade glassware and pottery"),
    ]);
    expect(result.status).toBe("needs-confirmation");
    expect(result.sectorPackId).toBeUndefined();
    expect(result.candidatePackIds).toEqual(["fashion-retail", "hospitality"]);
    expect(result.reason).toContain("Embedding suggestion: hospitality");
  });

  it("leaves a single deterministic candidate untouched by embeddings", () => {
    const result = resolveBrandSectorClassification([
      field("identity.category", "Restaurant seasonal menus and dining"),
    ]);
    expect(result).toMatchObject({ status: "needs-confirmation", candidatePackIds: ["hospitality"] });
    expect(result.reason).not.toContain("Embedding");
  });

  it("keeps gibberish missing with no candidate", () => {
    const result = resolveBrandSectorClassification([
      field("identity.category", "zxqw blorple fnord quuxle"),
    ]);
    expect(result.status).toBe("missing");
    expect(result.candidatePackIds).toEqual([]);
  });
});
