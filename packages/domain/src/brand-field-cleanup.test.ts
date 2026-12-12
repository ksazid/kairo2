import { describe, expect, it } from "vitest";
import { cleanBrandFieldProposals, dedupeTopics, isNoiseText, normaliseBrandName, scoreBrandFields } from "./brand-field-cleanup";
import { deepExtractionProposals, type BrandBrainProposal, type PublicBrandReference } from "./brand-brain-bootstrap";

const ref = (title: string, excerpt: string, url = "https://example.com/"): PublicBrandReference & { sourceId: string } =>
  ({ title, excerpt, url, retrievedAt: "2026-12-12T00:00:00.000Z", sourceId: "s1" });

const proposal = (fieldKey: string, value: string, section: BrandBrainProposal["section"] = "identity"): BrandBrainProposal =>
  ({ section, fieldKey, value, sourceIds: ["s1"], evidence: "quote-derived", evidenceQuote: value });

describe("field clean-up layer", () => {
  it("rejects ListItem/social/delivery/AST noise, unknown stays unknown", () => {
    expect(isNoiseText("ListItem: Bestsellers Social: https://www.facebook.com/CamSatchelCo")).toBe(true);
    expect(isNoiseText("leave in a safe place")).toBe(true);
    expect(isNoiseText("type; root; children; paragraph")).toBe(true);
    const cleaned = cleanBrandFieldProposals([
      proposal("boundaries.claims-to-avoid", "Verify before repeating: ListItem: Bestsellers Social: https://www.facebook.com/CamSatchelCo, https://www.instagram.com/camsatchel", "boundaries"),
      proposal("voice.vocabulary", "leave in a safe place", "voice"),
      proposal("content.visual-direction", "Shop leather satchels and handbags at Cambridge Satchel.", "content-strategy"),
    ], { brandName: "Cambridge Satchel Test 2" });
    expect(cleaned).toEqual([]);
  });

  it("rewrites audience snippet clean, keeps quote separate, medium inferred", () => {
    const [audience] = cleanBrandFieldProposals([
      proposal("audience.primary", "Read more New arrivals for women's leather bags in limited edition colours - you know what that means", "audience"),
    ], { brandName: "Cambridge Satchel" });
    expect(audience?.value).toBe("Shoppers looking for leather bags, especially women");
    expect(audience?.evidenceQuote).toContain("Read more");
    expect(audience?.confidence).toBe("medium");
    expect(audience?.evidence).toBe("inferred");
  });

  it("normalises brand name and positioning subject, fixes Satchell", () => {
    expect(normaliseBrandName("Cambridge Satchel Test 2", "Leather Satchels & Handbags Handcrafted in the UK")).toBe("Cambridge Satchel");
    const cleaned = cleanBrandFieldProposals([
      proposal("positioning.value-proposition", "Leather Satchels & Handbags Handcrafted in the UK makes satchels, handbags, crossbody, tote bags.", "positioning"),
      proposal("identity.products-services", "Cambridge Satchell, New In, The Meadow Collection, satchels"),
    ], { brandName: "Cambridge Satchel Test 2", pageTitle: "Leather Satchels & Handbags Handcrafted in the UK", vocabulary: ["satchels handbags crossbody tote bags"] });
    expect(cleaned[0]?.value).toContain("Cambridge Satchel makes");
    expect(cleaned[1]?.value).toContain("The Meadow Collection");
    expect(cleaned[1]?.value).not.toContain("Satchell");
  });

  it("dedupes topics within and across fields", () => {
    expect(dedupeTopics("Collections, New collections, styling, styling guidance, materials and care"))
      .toBe("New collections, styling guidance, materials and care");
    const cleaned = cleanBrandFieldProposals([
      proposal("content.pillars", "Collections, styling, materials and care guidance", "content-strategy"),
      proposal("content.preferred-topics", "New collections, styling guidance, materials and care", "content-strategy"),
    ]);
    const all = cleaned.map((item) => item.value).join(" | ").toLowerCase();
    expect(all.match(/collections/g)).toHaveLength(1);
    expect(all.match(/styling/g)).toHaveLength(1);
  });

  it("voice and objective are medium, concrete facts stay high", () => {
    const cleaned = cleanBrandFieldProposals([
      proposal("voice.tone", "Warm, plain-spoken and craft-led", "voice"),
      proposal("goals.objectives", "Generate leads", "goals"),
      proposal("identity.geography", "London, UK"),
    ]);
    expect(cleaned.map((item) => item.confidence)).toEqual(["medium", "medium", "high"]);
  });
});

describe("golden brands", () => {
  const golden = (brandName: string, reference: PublicBrandReference & { sourceId: string },
    expected: { present: string[]; absent: string[] }, minimum: number) => {
    const cleaned = cleanBrandFieldProposals(deepExtractionProposals([reference]),
      { brandName, pageTitle: reference.title, vocabulary: [reference.title ?? "", reference.excerpt] });
    const result = scoreBrandFields(cleaned, expected);
    expect(result.noise, `${brandName} noise`).toEqual([]);
    expect(result.score, `${brandName} misses: ${result.misses.join(", ")}`).toBeGreaterThanOrEqual(minimum);
    return cleaned;
  };

  it("Cambridge Satchel: fashion facts, no delivery/ListItem noise", () => {
    golden("Cambridge Satchel Test 2", ref(
      "Leather Satchels & Handbags Handcrafted in the UK",
      "Shop leather satchels and handbags at Cambridge Satchel. New arrivals for women's leather bags in limited edition colours. " +
      "Our leather bags are handcrafted in England from full-grain leather. The Cambridge Satchel Company, 1A Avery Row, London, UK. " +
      "Leave in a safe place delivery instructions. ListItem: Bestsellers Social: https://www.facebook.com/CamSatchelCo. " +
      "GBP 250.00 for the classic satchel. Designed with the discerning carrier in mind, versatile and unique in quality.",
      "https://www.cambridgesatchel.com/"),
      { present: ["satchels", "handbags", "leather", "London", "GBP 250.00"], absent: ["ListItem", "safe place", "facebook.com", "Satchell", "type; root"] }, 80);
  });

  it("Mdina Glass: craft facts, no generic noise", () => {
    golden("Mdina Glass Test", ref(
      "Mdina Glass Malta | Blown Glass",
      "Mdina Glass is Malta's original glassmaking studio, established in 1968. Hand-blown glassware, vases, candleholders and glassware sets, " +
      "each piece unique. Made in Malta by lampwork and glassblowing. Gift buyers and homeware shoppers choose handmade pieces. " +
      "Vases from EUR 25.50 in our online shop.",
      "https://www.mdinaglass.com/"),
      { present: ["glassware", "vases", "Malta", "handmade"], absent: ["ListItem", "safe place", "car rental"] }, 80);
  });

  it("Charles & Ron blocked: no invented fashion facts from nothing", () => {
    const cleaned = golden("Charles & Ron Test", ref(
      "Charles & Ron",
      "Public reference for Charles & Ron. Detailed source evidence is unavailable until the source is connected or refreshed.",
      "https://www.charlesandron.com/"),
      { present: [], absent: ["womenswear", "prints", "ListItem", "high confidence"] }, 100);
    expect(cleaned.every((item) => item.confidence !== "high" || item.sourceIds.length > 0)).toBe(true);
  });

  it("Spicee Hutt: menu terms and channel-priced offer", () => {
    golden("Spicee Hutt", ref(
      "Spicee Hutt Birkirkara",
      "Pakistani and Indian restaurant in Birkirkara, Malta. Chicken Biryani EUR 10.00, Nihari, White Chicken Karahi, halwa puri and naan from the tandoor. " +
      "Customers love the authentic flavour; some reviews say dishes can be too spicy. Halal kitchen, open daily.",
      "https://example.com/spicee"),
      { present: ["biryani", "nihari", "Birkirkara", "EUR 10.00"], absent: ["ListItem", "safe place", "satchels"] }, 80);
  });
});

describe("Test 3 regressions", () => {
  it("Satchell corrected everywhere even when source nav contains it; products clean", () => {
    const vocab = ["Leather Satchels & Handbags Handcrafted in the UK satchel satchels handbags Cambridge Satchel satchel"];
    const cleaned = cleanBrandFieldProposals([
      proposal("identity.products-services", "Cambridge Satchell, New In, Men's, Shop by collection, The Meadow Collection, Autumn | Winter '2…, satchels, handbags"),
      proposal("content.terminology", "leather, cambridge satchell, new in, men's, satchels", "content-strategy"),
      proposal("positioning.value-proposition", "Cambridge Satchel makes satchels, crossbody bags, handbags and backpacks", "positioning"),
      proposal("audience.motivations", "please carefully return your bag in its dust bag for a refund", "audience"),
      proposal("identity.offers", "GBP 250.00 (source channel: website; observed 2026-12-12; https://www.cambridgesatchel.com/)"),
      proposal("identity.geography", "The Cambridge Satchel Company, 1A Avery Row, London, London, W1K 4AJ, UK"),
      proposal("voice.tone", "Warm, clear and helpful, focused on collections, styling, materials and care guidance", "voice"),
    ], { brandName: "Cambridge Satchel Test 3", pageTitle: "Leather Satchels & Handbags Handcrafted in the UK", vocabulary: vocab });
    const all = cleaned.map((x) => `${x.value} ${x.evidenceQuote ?? ""}`).join("\n");
    expect(all).not.toContain("Satchell");
    expect(all).not.toContain("New In");
    expect(cleaned.find((x) => x.fieldKey === "positioning.value-proposition")?.value).toContain("handcrafted in the UK");
    expect(cleaned.find((x) => x.fieldKey === "audience.motivations")).toBeUndefined();
    expect(cleaned.find((x) => x.fieldKey === "identity.offers")?.value).toMatch(/— GBP 250/);
    expect(cleaned.find((x) => x.fieldKey === "identity.geography")?.value).toBe("London, UK");
    expect(cleaned.find((x) => x.fieldKey === "voice.tone")?.value).toContain("craft-led");
  });

  it("deep extraction captures visual/objective/boundaries/signature, competitors only if named", () => {
    const cleaned = cleanBrandFieldProposals(deepExtractionProposals([ref(
      "Leather Satchels & Handbags Handcrafted in the UK",
      "Crafted to last, designed to stand out. Shop leather satchels and handbags. Our bags are handcrafted in England from full-grain leather, versatile and unique in quality. " +
      "GBP 250.00 for the classic satchel. Designed with the discerning carrier in mind. Please return your bag in its dust bag.",
      "https://www.cambridgesatchel.com/")]),
      { brandName: "Cambridge Satchel Test 3", pageTitle: "Leather Satchels & Handbags Handcrafted in the UK" });
    const byKey = (k: string) => cleaned.find((x) => x.fieldKey === k);
    expect(byKey("content.visual-direction")?.value).toContain("Close-ups");
    expect(byKey("goals.objectives")?.confidence).toBe("medium");
    expect(byKey("boundaries.claims-to-avoid")?.value).toContain("Verify before repeating");
    expect(byKey("voice.vocabulary")?.value).toContain("Crafted to last");
    expect(byKey("content.competitors-watchlist")).toBeUndefined();
    expect(byKey("audience.motivations")?.value ?? "").not.toContain("dust bag");
    expect(byKey("identity.offers")?.value).toMatch(/Satchel.*GBP 250/);
  });
});
