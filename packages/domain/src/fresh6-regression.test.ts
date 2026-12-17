import { describe, expect, it } from "vitest";
import { deepExtractionProposals, type BrandBrainProposal, type PublicBrandReference } from "./brand-brain-bootstrap";
import {
  cleanBrandFieldProposals, hasEducationEvidence, isNavLabelList,
} from "./brand-field-cleanup";
import { validateCanonicalValue } from "./evidence-ladder";

/** Fresh-6 production regressions (2026-12-17 root-cause brief).
 *  Evidence text is synthetic, built only from the facts in the brief. */
const ref = (title: string, excerpt: string, url = "https://example.mt/"):
  PublicBrandReference & { sourceId: string } =>
  ({ title, excerpt, url, retrievedAt: "2026-12-17T00:00:00.000Z", sourceId: "s1" });

const proposal = (fieldKey: string, value: string, section: BrandBrainProposal["section"] = "identity"): BrandBrainProposal =>
  ({ section, fieldKey, value, sourceIds: ["s1"], evidence: "quote-derived", evidenceQuote: value });

function pipeline(title: string, excerpt: string) {
  const cleaned = cleanBrandFieldProposals(
    deepExtractionProposals([ref(title, excerpt)]),
    { pageTitle: title, vocabulary: [title, excerpt] },
  );
  const byKey = (k: string) => cleaned.find((i) => i.fieldKey === k)?.value ?? "";
  return { cleaned, byKey, all: cleaned.map((i) => `${i.fieldKey}: ${i.value}`).join(" | ") };
}

const GALEA_TITLE = "Galea's Kitchen | Maltese Restaurant in Valletta";
const GALEA = [
  "Galea's Kitchen is a family-run Maltese restaurant in Valletta serving traditional Maltese dishes.",
  "Our menu includes rabbit, ftira and seasonal dishes for diners, guests, locals and tourists. Book a table for lunch or dinner.",
  "Cooking classes and a school programme for students are available on request for school groups.",
  "Find us at 214 Merchant Street, Valletta, Malta. Contact us to reserve a table.",
].join(" ");

const AQUARIUM_TITLE = "Malta National Aquarium | Visitor Attraction in Qawra";
const AQUARIUM = [
  "Malta National Aquarium is a visitor attraction in Qawra with animal exhibits for visitors and families.",
  "Plan your visit, buy tickets and see opening hours. The Winter School Programme welcomes students and school groups for courses about marine life.",
  "Visit us at Triq it-Trunciera, Qawra, Malta.",
].join(" ");

const ZERAFA_TITLE = "Zerafa Dental Studio | Dental Clinic in Valletta";
const ZERAFA = [
  "Zerafa Dental Studio is a dental clinic in Valletta offering dental implants, crowns, orthodontics, teeth whitening, hygiene treatments and check-ups for patients.",
  "Book an appointment with our dentists for treatments and patient care. Read our Patient Education section for students of dentistry.",
  "Visit us at 24 South Street, Valletta, Malta.",
].join(" ");

const UNILANG_TITLE = "UniLang International School of English in Malta";
const UNILANG = [
  "UniLang is a language school in Malta. Learn English with General English, Intensive English and private lessons.",
  "English courses and exam preparation for students and adult learners, taught by our teachers. Enrol on a course today.",
  "Student accommodation and hotel options are available for learners staying in Malta.",
].join(" ");

describe("fresh-6 primary-business lock (education leak)", () => {
  it("Galea's Kitchen: restaurant, not school/students; Valletta location", () => {
    expect(hasEducationEvidence(`${GALEA_TITLE} ${GALEA}`)).toBe(false);
    const { byKey, all } = pipeline(GALEA_TITLE, GALEA);
    expect(byKey("identity.category")).toMatch(/restaurant/i);
    expect(byKey("identity.sector")).toMatch(/restaurants|hospitality/i);
    expect(byKey("audience.primary")).not.toMatch(/students|learners|courses/i);
    expect(byKey("identity.geography")).toMatch(/Valletta/);
    expect(all).not.toMatch(/identity\.(category|sector):[^|]*\b(school|education)\b/i);
  });

  it("Malta National Aquarium: attraction, not school; Qawra location", () => {
    expect(hasEducationEvidence(`${AQUARIUM_TITLE} ${AQUARIUM}`)).toBe(false);
    const { byKey, all } = pipeline(AQUARIUM_TITLE, AQUARIUM);
    expect(byKey("identity.category")).toMatch(/aquarium/i);
    expect(byKey("identity.sector")).not.toMatch(/education/i);
    expect(byKey("audience.primary")).not.toMatch(/students|courses/i);
    expect(byKey("identity.geography")).toMatch(/Qawra/);
    expect(all).not.toMatch(/identity\.(category|sector):[^|]*\b(school|education)\b/i);
  });

  it("Zerafa Dental: clinic/patients, Patient Education is not a school; Valletta", () => {
    expect(hasEducationEvidence(`${ZERAFA_TITLE} ${ZERAFA}`)).toBe(false);
    const { byKey, all } = pipeline(ZERAFA_TITLE, ZERAFA);
    expect(byKey("identity.category")).toMatch(/clinic|dental|healthcare/i);
    expect(byKey("identity.sector")).not.toMatch(/education/i);
    expect(byKey("audience.primary")).not.toMatch(/students|courses/i);
    expect(byKey("identity.geography")).toMatch(/Valletta/);
    expect(all).not.toMatch(/\bapartments?\b/i);
  });

  it("UniLang still passes as education (explicit school identity)", () => {
    expect(hasEducationEvidence(`${UNILANG_TITLE} ${UNILANG}`)).toBe(true);
    const { byKey } = pipeline(UNILANG_TITLE, UNILANG);
    expect(byKey("identity.sector")).toMatch(/education/i);
    expect(byKey("identity.category")).toMatch(/school/i);
    expect(byKey("audience.primary")).toMatch(/students|learners/i);
  });

  it("cleanup rewrites leaked School/students proposals on primary businesses", () => {
    for (const [title, excerpt, category, audience] of [
      [GALEA_TITLE, GALEA, /restaurant/i, /diners|guests|visitors/i],
      [AQUARIUM_TITLE, AQUARIUM, /aquarium/i, /visitors|families/i],
      [ZERAFA_TITLE, ZERAFA, /dental|clinic/i, /patients/i],
    ] as const) {
      const cleaned = cleanBrandFieldProposals([
        proposal("identity.category", "School"),
        proposal("identity.sector", "Education"),
        proposal("audience.primary", "Students and learners looking for courses and lessons", "audience"),
      ], { pageTitle: title, vocabulary: [title, excerpt] });
      const byKey = (k: string) => cleaned.find((i) => i.fieldKey === k)?.value ?? "";
      expect(byKey("identity.category")).toMatch(category);
      expect(byKey("identity.sector")).not.toMatch(/education/i);
      expect(byKey("audience.primary")).toMatch(audience);
    }
  });
});

describe("fresh-6 offer eligibility (nav/cart/pricing label lists)", () => {
  const ONSEN = "Brands, Book a Treatment, Gift Vouchers, … Cart 0";
  const FREEMYME = "Pricing, New to Freemyme, online booking, gear, packs…";

  it("exact Onsen/FreeMyMe strings are nav-label lists, rejected whole", () => {
    expect(isNavLabelList(ONSEN)).toBe(true);
    expect(isNavLabelList(FREEMYME)).toBe(true);
    expect(validateCanonicalValue("offer", ONSEN)).toContain("nav-chrome");
    expect(validateCanonicalValue("offer", FREEMYME)).toContain("nav-chrome");
    const cleaned = cleanBrandFieldProposals([
      proposal("identity.offers", ONSEN),
      proposal("identity.products-services", FREEMYME),
    ], { vocabulary: ["Onsen Hair Spa treatments and hair styling in Malta. FreeMyMe fitness sessions."] });
    // Offer unknown (owner question), never nav junk or its tail as fact.
    expect(cleaned.find((i) => i.fieldKey === "identity.offers")).toBeUndefined();
    expect(cleaned.find((i) => i.fieldKey === "identity.products-services")).toBeUndefined();
  });

  it("real service lists still pass", () => {
    expect(isNavLabelList("Hair styling, facials, manicure, Gift Vouchers")).toBe(false);
    expect(validateCanonicalValue("offer", "Dental implants, crowns, teeth whitening")).toEqual([]);
    const cleaned = cleanBrandFieldProposals([
      proposal("identity.offers", "Dental implants, crowns, teeth whitening"),
    ], { vocabulary: [ZERAFA] });
    expect(cleaned[0]?.value).toContain("Dental implants");
  });
});

describe("fresh-6 location + contamination guard", () => {
  it("footer/contact street addresses reduce to locality, Malta", () => {
    for (const [address, place] of [
      ["24 South Street, Valletta", /Valletta, Malta/],
      ["214 Merchant Street, Valletta", /Valletta, Malta/],
      ["Triq it-Trunciera, Qawra", /Qawra, Malta/],
    ] as const) {
      const cleaned = cleanBrandFieldProposals([
        proposal("identity.geography", address),
      ], { vocabulary: [`Visit us at ${address}, Malta.`] });
      expect(cleaned[0]?.value).toMatch(place);
    }
  });

  it("unevidenced apartments/bedroom-kitchen terms are dropped (Zerafa)", () => {
    const cleaned = cleanBrandFieldProposals([
      proposal("identity.offers", "Apartments, Patient Education, Dental implants"),
      proposal("content.visual-direction",
        "Bedroom and kitchen reviews in bright interior light", "content-strategy"),
    ], { pageTitle: ZERAFA_TITLE, vocabulary: [ZERAFA_TITLE, ZERAFA] });
    const offers = cleaned.find((i) => i.fieldKey === "identity.offers")?.value ?? "";
    expect(offers).not.toMatch(/apartments|patient education/i);
    expect(offers).toMatch(/dental implants/i);
    expect(cleaned.find((i) => i.fieldKey === "content.visual-direction")).toBeUndefined();
    expect(validateCanonicalValue("offer", "Apartments and dental implants",
      { evidenceText: ZERAFA })).toContain("invented");
  });
});

describe("re-proof primary-business locks", () => {
  it("Frank Zampa: jewellery boutique, not fashion/glassware", () => {
    const { byKey } = pipeline("Frank Zampa | Fine Jewellery Malta since 1804",
      "Frank Zampa is a fine jewellery boutique in Valletta since 1804. Engagement rings, wedding bands, diamonds, gemstones, designer jewellery and TAG Heuer timepieces. Book a consultation. 273 Republic Street, Valletta, Malta.");
    expect(byKey("identity.category")).toMatch(/jewellery/i);
    expect(byKey("identity.category")).not.toMatch(/fashion|glassware/i);
    expect(byKey("audience.primary")).toMatch(/engagement|jewellery/i);
  });
  it("Spirit of Malta: catamaran tour, not hotel", () => {
    const { byKey } = pipeline("Spirit of Malta | Catamaran Day Trip to Comino",
      "Spirit of Malta runs a full-day catamaran boat trip from Sliema Ferries to Comino and the Blue Lagoon. Swim stops, open bar, buffet lunch and music. Adults 17+. Book tickets. Triq ix-Xatt, Sliema, Malta.");
    expect(byKey("identity.category")).toMatch(/catamaran|boat/i);
    expect(byKey("identity.category")).not.toMatch(/hotel/i);
    expect(byKey("audience.primary")).not.toMatch(/hotel stay/i);
  });
  it("Marsovin: winery, not museum/hotel", () => {
    const { byKey } = pipeline("Marsovin Winery | Premium Estate Wines Malta",
      "Marsovin Winery makes premium estate wines in Malta. Shop wines online, join Club Marsovin wine club, tastings at the winery. The Winery, Wills Street, Marsa, Malta.");
    expect(byKey("identity.category")).toMatch(/winery|wine/i);
    expect(byKey("identity.category")).not.toMatch(/museum|hotel/i);
    expect(byKey("audience.primary")).toMatch(/wine/i);
  });
  it("Animal Kingdom Vets: veterinary, pet owners not patients", () => {
    const { byKey } = pipeline("Animal Kingdom Vets | Veterinary Clinic Paola",
      "Animal Kingdom Vets is an independent veterinary clinic in Paola for cats, dogs and exotic animals. Consultations, vaccinations, surgery and diagnostics. Book by phone. 136 Triq Il-Foss, Paola, Malta.");
    expect(byKey("identity.category")).toMatch(/veterinary/i);
    expect(byKey("audience.primary")).toMatch(/pet owners/i);
  });
});

describe("contamination + negative neighbours", () => {
  it("Marsovin with cellar museum + partner hotels stays winery", () => {
    const { byKey } = pipeline("Marsovin Winery | Premium Estate Wines Malta",
      "Marsovin Winery makes premium estate wines. Visit our cellar museum, tastings and wine club. Partner hotels nearby. Shop wines online. Marsa, Malta.");
    expect(byKey("identity.category")).toMatch(/winery/i);
  });
  it("hotel with boat excursions stays hotel", () => {
    const { byKey } = pipeline("Casa Ellul | Boutique Hotel Valletta",
      "Casa Ellul is a boutique hotel in Valletta with nine suites and guest rooms. Boat excursions and a wine club can be arranged for guests. Book your stay.");
    expect(byKey("identity.category")).not.toMatch(/catamaran|winery/i);
  });
  it("fashion boutique selling jewellery stays fashion", () => {
    const { byKey } = pipeline("Vallettina | Women's Boutique Malta",
      "Vallettina is a women's boutique with dresses, resort wear, clothing collections and jewellery accessories. Shop collections online.");
    expect(byKey("identity.category")).not.toMatch(/fine jewellery boutique/i);
  });
});
