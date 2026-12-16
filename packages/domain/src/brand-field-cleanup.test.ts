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
      { present: ["glassware", "vases", "Malta", "handmade", "Retail / Craft"], absent: ["ListItem", "safe place", "car rental"] }, 80);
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

describe("other-brand golden", () => {
  const golden2 = (brandName: string, reference: PublicBrandReference & { sourceId: string },
    expected: { present: string[]; absent: string[] }) => {
    const cleaned = cleanBrandFieldProposals(deepExtractionProposals([reference]),
      { brandName, pageTitle: reference.title, vocabulary: [reference.title ?? "", reference.excerpt] });
    const result = scoreBrandFields(cleaned, expected);
    expect(result.noise, `${brandName} noise`).toEqual([]);
    expect(result.score, `${brandName} misses: ${result.misses.join(", ")}`).toBeGreaterThanOrEqual(80);
    return cleaned;
  };
  it("Saint James: clinic sector, multi-site, no nav/email junk", () => {
    golden2("Saint James Hospital Test", ref(
      "Saint James Hospital Malta | Private Hospital in Malta",
      "Saint James Hospital provides healthcare and treatments for patients in Malta. Doctors' Login info@stjames.example Book appointment. " +
      "Our hospital in Birkirkara, Malta and clinics in Sliema, Malta and Valletta, Malta offer dental care, physiotherapy and health screening. " +
      "We aim to provide the highest quality of healthcare. Ladies only. Most-Stylish Entrepreneur 2011.",
      "https://stjameshospital.com/"),
      { present: ["Clinics / Healthcare", "multiple locations", "healthcare"], absent: ["Doctors' Login", "info@", "ladies only", "Most-Stylish", "show the store", "Target audience to be confirmed"] });
  });
  it("Frank Salt: real estate sector/audience topics, no generic retail", () => {
    golden2("Frank Salt Test", ref(
      "Frank Salt Real Estate Malta",
      "Frank Salt is a real estate agency in St Julian's, Malta. Residential sales, lettings, commercial property and property management. " +
      "Properties for sale and properties to let: apartments, penthouses, villas, maisonettes and townhouses. Rentals from EUR 375 per month. Buy or rent, with confidence. Explore areas.",
      "https://franksalt.com.mt/"),
      { present: ["Real Estate", "lettings", "penthouses", "EUR 375"], absent: ["show the store", "featured products", "Explore areas", "Target audience to be confirmed"] });
  });
  it("Frank Salt Test8 dirty: JOIN TEAM/cookie/recruitment rejected", () => {
    golden2("Frank Salt Test8", ref(
      "Frank Salt Real Estate Malta",
      "JOIN OUR TEAM, See All Properties, Residential sales, lettings and property management in St Julian's, Malta. " +
      "We use cookies to improve your experience and analyse traffic. Join our team since 1969. " +
      "Apartments, penthouses, villas and maisonettes for sale and to let in Malta. Rentals from EUR 375 per month.",
      "https://franksalt.com.mt/"),
      { present: ["Real Estate", "lettings", "penthouses"], absent: ["JOIN OUR TEAM", "join our team", "cookie", "See All Properties"] });
  });
  it("Spicee listing: address locality beats passing mention, review junk rejected", () => {
    golden2("Spicee Hutt Test", ref(
      "Spicee Hutt Menu",
      "Indian and Goan restaurant. Delivery areas include Valletta. Visit us at Triq il-Kbira, San Gwann, Malta. " +
      "Butter chicken EUR 9.95 served with rice and sauce. Unfortunately I am highly disappointed. Best of tiktok. Set menus from EUR 15.00.",
      "https://dine.mt/spicee-hutt/menu"),
      { present: ["San Gwann, Malta", "butter chicken"], absent: ["highly disappointed", "best of tiktok", "Valletta, Malta"] });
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

describe("Test 4 regressions", () => {
  it("visual rejects review/collab, objective strips unsupported repeat, offers named and source stripped", () => {
    const cleaned = cleanBrandFieldProposals([
      proposal("content.visual-direction", "I love my bag from the Wicked collaboration, the colours are beautiful, customer review", "content-strategy"),
      { ...proposal("goals.objectives", "Sell products online and grow repeat customers", "goals"), evidenceQuote: "Bags — GBP 250.00" },
      { ...proposal("identity.offers", "Bags — GBP 250.00 (source: cambridgesatchel.com); Bags — GBP 295.00 (source channel: website; observed 2026-12-12; https://www.cambridgesatchel.com/)"), evidenceQuote: "The Mini Satchel GBP 250.00" },
      proposal("identity.products-services", "The Meadow Collection, The Flâneur Collection, Satchels, Handbags"),
      proposal("content.terminology", "the meadow collection, the flâneur collection, leather, satchels", "content-strategy"),
      proposal("positioning.value-proposition", "Cambridge Satchel makes satchels, handbags, crossbody, tote bags, handcrafted in the UK", "positioning"),
    ], { brandName: "Cambridge Satchel Test 4", pageTitle: "Leather Satchels & Handbags Handcrafted in the UK" });
    const byKey = (k: string) => cleaned.find((x) => x.fieldKey === k);
    expect(byKey("content.visual-direction")).toBeUndefined();
    expect(byKey("goals.objectives")?.value).toBe("Sell products online");
    // Price without channel+date provenance is dropped by the canonical
    // validator; only the provenanced price survives.
    expect(byKey("identity.offers")?.value).toContain("GBP 295.00");
    expect(byKey("identity.offers")?.value).not.toContain("GBP 250.00");
    expect(byKey("identity.offers")?.value).not.toContain("Bags —");
    expect(byKey("identity.offers")?.value).not.toContain("source:");
    expect(byKey("identity.offers")?.value).not.toContain("cambridgesatchel.com");
    expect(byKey("content.terminology")?.value).toContain("The Meadow Collection");
    expect(byKey("content.terminology")?.value).toContain("The Flâneur Collection");
    expect(byKey("positioning.value-proposition")?.value).toContain("crossbody bags");
    expect(byKey("positioning.value-proposition")?.evidenceQuote ?? "").not.toContain("Leather Satchels & Handbags Handcrafted in the UK makes");
  });

  it("deep extraction: review visual rejected, inferred visual medium, pains/competitors/signature captured", () => {
    const cleaned = cleanBrandFieldProposals(deepExtractionProposals([ref(
      "Leather Satchels & Handbags Handcrafted in the UK",
      "I love my bag from the Wicked collaboration and the colours are beautiful. Our bags are handcrafted in England from full-grain leather. " +
      "Shop The Mini Satchel GBP 250.00. Use our size guide to choose which size fits a laptop. Unlike Acme Bags, every piece is hand-stitched. " +
      "Crafted to last, designed to stand out.",
      "https://www.cambridgesatchel.com/")]),
      { brandName: "Cambridge Satchel Test 4", pageTitle: "Leather Satchels & Handbags Handcrafted in the UK" });
    const byKey = (k: string) => cleaned.find((x) => x.fieldKey === k);
    expect(byKey("content.visual-direction")?.value).toContain("Close-ups");
    expect(byKey("content.visual-direction")?.confidence).toBe("medium");
    expect(byKey("content.visual-direction")?.value).not.toContain("Wicked");
    expect(byKey("goals.objectives")?.value).toBe("Sell products online");
    expect(byKey("audience.pains")?.value).toContain("size");
    expect(byKey("content.competitors-watchlist")?.value).toContain("Acme Bags");
    expect(byKey("voice.vocabulary")?.value).toContain("Crafted to last");
    expect(byKey("boundaries.claims-to-avoid")?.value).toContain("Verify before repeating");
    expect(byKey("identity.offers")?.value).toContain("Mini Satchel");
    expect(byKey("identity.offers")?.value).not.toContain("source channel");
  });
});

describe("Test 5 regressions", () => {
  const title = "Leather Satchels & Handbags Handcrafted in the UK";
  const ctx = { brandName: "Cambridge Satchel Test 5", pageTitle: title };

  it("offers strip Jenny Verified Buyer / New In prefixes", () => {
    const cleaned = cleanBrandFieldProposals([
      proposal("identity.offers",
        "Jenny Verified Buyer The Mini Satchel — GBP 250.00 (website · 2026-12-12); New In The Tote Bag — GBP 295.00 (website · 2026-12-12); Jenny Verified Buyer — GBP 185.00 (website · 2026-12-12)"),
      proposal("identity.products-services", "Satchels, Handbags"),
    ], ctx);
    const offers = cleaned.find((x) => x.fieldKey === "identity.offers");
    expect(offers?.value).toContain("The Mini Satchel — GBP 250.00");
    expect(offers?.value).toContain("The Tote Bag — GBP 295.00");
    expect(offers?.value).not.toMatch(/Jenny|Verified Buyer|New In/);
    expect(offers?.evidenceQuote ?? "").not.toMatch(/Jenny|Verified Buyer/);
  });

  it("description uses evidenced heritage/handmade/since, not SEO tautology; invents none", () => {
    const evidenced = cleanBrandFieldProposals([
      proposal("identity.description", `${title}. Shop leather satchels and handbags at Cambridge Satchel.`),
      proposal("identity.products-services", "Satchels, Handbags, Leather Bags"),
      proposal("positioning.differentiation", "A heritage brand, handcrafted in the UK since 2008", "positioning"),
    ], ctx);
    const description = evidenced.find((x) => x.fieldKey === "identity.description")?.value ?? "";
    expect(description).toContain("Cambridge Satchel");
    expect(description).toContain("heritage");
    expect(description).toContain("handcrafted in the UK");
    expect(description).toContain("since 2008");
    expect(description).not.toContain(title);
    expect(description).not.toMatch(/^Shop|Shop leather/);
    expect(description).not.toContain("leather bags");

    const bare = cleanBrandFieldProposals([
      proposal("identity.description", `${title}. Shop leather satchels and handbags.`),
      proposal("identity.products-services", "Satchels, Handbags"),
    ], { brandName: "Cambridge Satchel Test 5", pageTitle: "Cambridge Satchel" });
    const bareDescription = bare.find((x) => x.fieldKey === "identity.description")?.value ?? "";
    expect(bareDescription).not.toMatch(/heritage|since \d{4}/i);
  });

  it("differentiation/competitors/boundaries captured when evidenced, unknown when not", () => {
    const cleaned = cleanBrandFieldProposals(deepExtractionProposals([ref(title,
      "Our bags are handcrafted in England from full-grain leather since 2008. " +
      "Competitors include Acme Bags and Beta Leather. Crafted to last, designed to stand out. " +
      "Jenny Verified Buyer says this is the best bag ever.",
      "https://www.cambridgesatchel.com/")]), ctx);
    const byKey = (k: string) => cleaned.find((x) => x.fieldKey === k);
    expect(byKey("positioning.differentiation")?.value).toContain("handcrafted in England");
    expect(byKey("content.competitors-watchlist")?.value).toBe("Acme Bags, Beta Leather");
    expect(byKey("boundaries.claims-to-avoid")?.value).toContain("handcrafted in the uk");
    expect(byKey("boundaries.claims-to-avoid")?.value).toContain("since 2008");
    expect(byKey("boundaries.claims-to-avoid")?.value).not.toMatch(/Jenny|best bag ever/);

    const unknown = cleanBrandFieldProposals([
      proposal("positioning.differentiation", "Shop satchels and handbags online", "positioning"),
      proposal("content.competitors-watchlist", "Unlike mass-produced bags, ours are nice", "content-strategy"),
      proposal("boundaries.claims-to-avoid", "Verify before repeating: Shop satchels online", "boundaries"),
    ], ctx);
    expect(unknown).toEqual([]);
  });

  it("products split collections vs categories without duplicate category", () => {
    const cleaned = cleanBrandFieldProposals([
      proposal("identity.products-services",
        "New In The Meadow Collection, The Flâneur Collection, Satchels, Handbags, Leather Bags, satchels, The Mini Satchel"),
      proposal("content.terminology", "the meadow collection, leather, satchels", "content-strategy"),
    ], ctx);
    const products = cleaned.find((x) => x.fieldKey === "identity.products-services")?.value ?? "";
    expect(products).toContain("Collections: The Meadow Collection, The Flâneur Collection");
    expect(products).toContain("Categories: Satchels, Handbags");
    expect(products).toContain("Products: The Mini Satchel");
    expect(products).not.toMatch(/Leather Bags|New In/);
    expect(products.toLowerCase().match(/satchels/g)).toHaveLength(1);
    expect(cleaned.find((x) => x.fieldKey === "content.terminology")?.value).not.toContain("Collections:");
  });

  it("voice/signature are brand-specific, not Shop/generic; unknown without signals", () => {
    const cleaned = cleanBrandFieldProposals([
      proposal("voice.tone", "Clear, useful and audience-focused", "voice"),
      proposal("voice.vocabulary", "Shop leather satchels and handbags at Cambridge Satchel", "voice"),
      proposal("identity.products-services", "Satchels, Handbags"),
      proposal("positioning.differentiation", "Handcrafted in the UK since 2008, crafted to last, designed to stand out", "positioning"),
    ], ctx);
    const byKey = (k: string) => cleaned.find((x) => x.fieldKey === k);
    expect(byKey("voice.tone")?.value).toContain("craft-led");
    expect(byKey("voice.tone")?.value).toContain("satchels");
    expect(byKey("voice.tone")?.value).toContain("since 2008");
    expect(byKey("voice.vocabulary")?.value).toContain("Crafted to last");
    expect(byKey("voice.vocabulary")?.value).not.toMatch(/^Shop/);

    const unknown = cleanBrandFieldProposals([
      proposal("voice.tone", "Clear, useful and audience-focused", "voice"),
      proposal("voice.vocabulary", "Shop products online now", "voice"),
    ], { brandName: "Unknown Test" });
    expect(unknown).toEqual([]);
  });
});

describe("Test9 regressions", () => {
  it("email/SEO/markdown/menu-pain/visual-company junk rejected, Malta language + multi-location", () => {
    const cleaned = cleanBrandFieldProposals([
      proposal("identity.products-services", "email, Saint James Capua Hospital, dental care, physiotherapy"),
      proposal("voice.tone", "Warm and clear, centred on email", "voice"),
      proposal("content.terminology", "Valletta, Malta - Reviews, Ratings, friendly staff, biryani, naan", "content-strategy"),
      proposal("audience.motivations", "## Overview Spicee Hutt serves authentic flavour and friendly service", "audience"),
      proposal("audience.pains", "Butter chicken cooked in a rich sauce, served with rice and garnished with coriander", "audience"),
      proposal("content.visual-direction", "Family-run since 1969, leading estate agency with award-winning heritage", "content-strategy"),
      proposal("identity.language", "English (US)"),
      proposal("identity.geography", "Burmarrad, Malta"),
    ], { brandName: "Saint James Hospital Test9", vocabulary: ["Saint James Hospital Malta Birkirkara Sliema Burmarrad Zejtun healthcare patients"] });
    const byKey = (k: string) => cleaned.find((x) => x.fieldKey === k)?.value;
    expect(byKey("identity.products-services")).not.toContain("email");
    expect(byKey("voice.tone") ?? "").not.toContain("centred on email");
    expect(byKey("content.terminology") ?? "").not.toMatch(/Reviews|Ratings/);
    expect(byKey("audience.motivations") ?? "").not.toContain("##");
    expect(byKey("audience.pains")).toBeUndefined();
    expect(byKey("content.visual-direction")).toBeUndefined();
    expect(byKey("identity.language")).toBe("English (Malta)");
    expect(byKey("identity.geography")).toContain("multiple locations");
  });

  it("evidence quote truncates at a word boundary, never mid-word", () => {
    const long = `Handmade glassware from Malta ${"with unique colour and light ".repeat(20)}first established`;
    const [field] = cleanBrandFieldProposals([
      { ...proposal("positioning.differentiation", "Handmade glassware, each piece unique", "positioning"), evidenceQuote: long },
    ], { brandName: "Mdina Glass" });
    expect(field?.evidenceQuote?.length).toBeLessThanOrEqual(320);
    expect(long.startsWith(field?.evidenceQuote ?? "")).toBe(true);
    expect(field?.evidenceQuote).not.toMatch(/\s\S{1,3}$/);
  });
});

describe("scraper garbage is not clean (DIAR failures)", () => {
  it("rejects (0) count badges and truncated NIET offers, keeps real offers", () => {
    expect(isNoiseText("Reviews (0)")).toBe(true);
    const cleaned = cleanBrandFieldProposals([
      proposal("identity.products-services", "Starters (0), Chicken Biryani, NIET pittig, Naan"),
      proposal("identity.offers", "NIET geschikt voor kinderen — EUR 12.00 (website · 2026-12-12); Chicken Biryani — EUR 14.95 (website · 2026-12-12); Saté met — EUR 9.50 (website · 2026-12-12); Reviews (0) — EUR 1.00 (website · 2026-12-12)"),
      proposal("content.pillars", "Menu (0), Seasonal menus, NIET, Home, Chef stories", "content-strategy"),
    ], { brandName: "Diar Test" });
    const byKey = (k: string) => cleaned.find((x) => x.fieldKey === k)?.value ?? "";
    expect(byKey("identity.products-services")).not.toMatch(/\(0\)|NIET/);
    expect(byKey("identity.products-services")).toContain("Chicken Biryani");
    expect(byKey("identity.offers")).toContain("Chicken Biryani — EUR 14.95");
    expect(byKey("identity.offers")).not.toMatch(/NIET|\(0\)|Saté met/);
    expect(byKey("content.pillars")).toBe("Seasonal menus, Chef stories");
    expect(dedupeTopics("Reviews (0), Seasonal menus, NIET, Home")).toBe("Seasonal menus");
  });

  it("wrong-location guard: another country is never rewritten to Malta multi-site", () => {
    const cleaned = cleanBrandFieldProposals([
      proposal("identity.geography", "Amsterdam, Netherlands"),
    ], { brandName: "Diar Test", vocabulary: ["Malta Valletta Sliema Birkirkara Burmarrad restaurant menu"] });
    expect(cleaned.find((x) => x.fieldKey === "identity.geography")?.value).toBe("Amsterdam, Netherlands");
    const rabat = cleanBrandFieldProposals([
      proposal("identity.geography", "Rabat, Morocco"),
    ], { vocabulary: ["Malta Valletta Sliema Birkirkara"] });
    expect(rabat.find((x) => x.fieldKey === "identity.geography")?.value).toBe("Rabat, Morocco");
  });

  it("restaurant objective is fill tables, never sell products online (handmade signal)", () => {
    const cleaned = cleanBrandFieldProposals([
      proposal("identity.category", "Restaurant and dining"),
      proposal("identity.products-services", "Handmade pasta, seasonal menu"),
      { ...proposal("goals.objectives", "Sell products online", "goals"), evidenceQuote: "Handmade pasta on the seasonal menu, book a table" },
    ], { brandName: "Diar Test" });
    expect(cleaned.find((x) => x.fieldKey === "goals.objectives")?.value).toMatch(/Fill tables/);
    // Deep extraction agrees even when handmade would classify as craft.
    const deep = deepExtractionProposals([ref(
      "Diar Restaurant",
      "Our restaurant serves handmade pasta and a seasonal menu for dining guests. Book a table for dinner in Amsterdam, Netherlands. Chicken Biryani is EUR 14.95 on the menu. Reviews (0) NIET geschikt EUR 12.00.",
      "https://diar.example/",
    )]);
    expect(deep.find((x) => x.fieldKey === "goals.objectives")?.value).toMatch(/Fill tables/);
    expect(deep.find((x) => x.fieldKey === "identity.geography")?.value).toContain("Netherlands");
    expect(deep.map((x) => x.value).join(" ")).not.toMatch(/\(0\)|NIET|Sell products online/);
  });
});

describe("Phoenicia offer fragment regression", () => {
  it("drops & Experience fragment, keeps real hotel offer items", () => {
    const cleaned = cleanBrandFieldProposals([
      proposal("identity.products-services",
        "Festive Experiences, Rooms & Suites, Pool & Gardens, Restaurants & Bars, & Experience, Spa & Wellness"),
      proposal("identity.offers",
        "Festive Experiences, Rooms & Suites, & Experience, Spa & Wellness"),
    ], { brandName: "The Phoenicia Malta" });
    const values = cleaned.map((item) => item.value).join(" | ");
    expect(values).not.toContain("& Experience,");
    expect(values).not.toMatch(/(?:^|[,;]\s*)&\s/);
    expect(values).toContain("Rooms & Suites");
    expect(values).toContain("Spa & Wellness");
  });
});
