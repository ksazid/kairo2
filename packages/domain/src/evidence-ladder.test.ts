import { describe, expect, it } from "vitest";
import {
  buildCanonicalEvidence, classifyLadderLink, ladderLinksFromSitemap, validateCanonicalValue,
  rankEvidenceLadderLinks, validateEvidenceCandidate, type EvidenceCandidate,
} from "./evidence-ladder";

const brandUrl = "https://brand.example/";
const base = (over: Partial<EvidenceCandidate>): EvidenceCandidate => ({
  field: "audience", value: "Divers and snorkellers", tier: "homepage",
  evidenceQuote: "Courses for divers and snorkellers of all levels",
  sourceUrl: "https://brand.example/", confidence: 0.9, ...over,
});

describe("canonical validator — clean accepts", () => {
  it.each([
    base({}),
    base({ field: "audience", value: "Business professionals and families", evidenceQuote: "Trusted by business professionals and families across Malta" }),
    base({ field: "audience", value: "Adult students and teens", evidenceQuote: "English courses for adult students and teens" }),
    base({ field: "offer", value: "Chicken Biryani — EUR 10.00 (source channel: website; observed 2026-12-01; https://brand.example/menu)", evidenceQuote: "Chicken Biryani EUR 10.00 on our menu today" }),
    base({ field: "objective", value: "Book dive courses and guided dives", evidenceQuote: "Book dive courses and guided dives with our instructors" }),
    base({ field: "location", value: "Valletta, Malta", evidenceQuote: "Our restaurant is in Valletta, Malta near the harbour" }),
  ])("accepts $field: $value", (candidate) => {
    expect(validateEvidenceCandidate(candidate, { brandUrl })).toEqual([]);
  });
});

describe("canonical validator — adversarial rejects to unknown", () => {
  it.each([
    ["generic audience with modifier", base({ value: "local customers" }), "generic-audience"],
    ["generic audience with location", base({ value: "all clients in Malta" }), "generic-audience"],
    ["service as audience", base({ value: "dental implants and cleaning" }), "service-as-audience"],
    ["borderline adjective audience", base({ value: "discerning travellers" }), "borderline-audience"],
    ["hotel leak for dive brand", base({ value: "boutique hotel guests", sectorHint: "dive" }), "hotel-location-leak"],
    ["filter junk offer", base({ field: "offer", value: "1-4 Dive Specialties" }), "junk-or-filter"],
    ["nav chrome offer", base({ field: "offer", value: "Order Online" }), "nav-chrome"],
    ["truncated audience", base({ value: "families and" }), "truncated"],
    ["pound price no provenance", base({ field: "offer", value: "Haircut £25" }), "price-without-channel-date"],
    ["discount no provenance", base({ field: "offer", value: "20% off everything" }), "discount-without-channel-date"],
    ["star claim no provenance", base({ field: "offer", value: "5-star rated salon" }), "claim-without-provenance"],
    ["weak objective", base({ field: "objective", value: "Learn more" }), "weak-objective"],
    ["newsletter objective", base({ field: "objective", value: "Subscribe to our newsletter" }), "weak-objective"],
    ["trivial quote", base({ evidenceQuote: "Divers" }), "trivial-evidence-quote"],
    ["missing quote", base({ evidenceQuote: undefined }), "missing-evidence-quote"],
    ["missing url", base({ sourceUrl: undefined }), "missing-source-url"],
    ["off-domain url", base({ sourceUrl: "https://other.example/about" }), "source-url-not-allowed"],
    ["low confidence", base({ confidence: 0.5 }), "low-confidence"],
    ["unauthorised instagram", base({ tier: "authorised-instagram", sourceUrl: "https://instagram.com/brand" }), "unauthorised-instagram"],
    ["sector-default tone", base({ field: "tone", value: "Clear, useful and audience-focused", sourceText: "We sell shoes in Valletta." }), "sector-default-tone"],
  ])("rejects %s", (_name, candidate, reason) => {
    expect(validateEvidenceCandidate(candidate, { brandUrl })).toContain(reason);
  });

  it("rejects stale price and invented quote", () => {
    expect(validateEvidenceCandidate(base({
      field: "offer", value: "Dive course EUR 300 (source channel: website; observed 2014-01-01)",
      channel: "website", observedDate: "2014-01-01",
    }), { brandUrl, now: new Date("2026-12-16") })).toContain("stale-price");
    expect(validateEvidenceCandidate(base({
      evidenceQuote: "Award winning divers and snorkellers paradise",
      sourceText: "We are a bakery in Valletta serving ftira.",
    }), { brandUrl })).toEqual(expect.arrayContaining(["quote-not-verbatim", "invented"]));
  });
});

describe("evidence ladder", () => {
  it("earliest tier wins; structured data never overrides page evidence", () => {
    const result = buildCanonicalEvidence([
      base({ tier: "structured-data", value: "Hotel guests", evidenceQuote: "Hotel guests welcome at our dive centre" }),
      base({ tier: "service-about-faq", value: "Divers and snorkellers", sourceUrl: "https://brand.example/services" }),
      base({ tier: "homepage", value: "Beginners and divers", evidenceQuote: "Try dives for beginners and divers every day" }),
    ], { brandUrl });
    expect(result.confirmed.audience?.value).toBe("Beginners and divers");
    expect(result.confirmed.audience?.tier).toBe("homepage");
  });

  it("residual unknowns become max-3 owner questions, audience first", () => {
    const result = buildCanonicalEvidence([
      base({ field: "sector", value: "Clinics / Healthcare", evidenceQuote: "Our clinic provides healthcare in Malta" }),
      base({ field: "category", value: "Dental clinic", evidenceQuote: "A dental clinic for the whole family" }),
      base({ field: "offer", value: "Dental check-up", evidenceQuote: "Book a dental check-up with our team" }),
      base({ field: "location", value: "Sliema, Malta", evidenceQuote: "Find our clinic in Sliema, Malta today" }),
    ], { brandUrl, alternatives: { audience: ["Families", "Professionals"] } });
    expect(result.unknown).toEqual(["audience", "tone", "objective"]);
    expect(result.questions.map((q) => q.field)).toEqual(["audience", "objective", "tone"]);
    expect(result.questions[0]).toMatchObject({ allowNoneOfThese: true, allowSkip: true, alternatives: ["Families", "Professionals"] });
  });

  it("unreadable site or >3 unknowns falls back, never interrogates or guesses", () => {
    const result = buildCanonicalEvidence([], { brandUrl, siteUnreadable: true });
    expect(result.confirmed).toEqual({});
    expect(result.questions).toEqual([]);
    expect(result.fallback).toBe("voice-or-upload");
    expect(result.unknown).toHaveLength(7);
  });

  it("authorised Instagram can confirm; owner answer confirms with provenance", () => {
    const result = buildCanonicalEvidence([
      base({ tier: "authorised-instagram", instagramAuthorised: true, sourceUrl: "https://instagram.com/brand" }),
      base({ field: "objective", tier: "owner", value: "Generate enquiries", evidenceQuote: undefined, sourceUrl: undefined }),
    ], { brandUrl });
    expect(result.confirmed.audience?.tier).toBe("authorised-instagram");
    expect(result.confirmed.objective?.sourceUrl).toBe("owner-confirmed");
  });
});

describe("ladder link ranking", () => {
  it("service > about > FAQ > pricing, junk and off-domain excluded, capped", () => {
    const links = [
      "https://brand.example/blog/post", "https://brand.example/faq",
      "https://brand.example/about-us", "https://brand.example/services",
      "https://brand.example/pricing", "https://other.example/services",
      "https://brand.example/cart", "https://brand.example/services?filter=size",
      "https://brand.example/legal/privacy",
    ];
    expect(rankEvidenceLadderLinks(links, brandUrl)).toEqual([
      "https://brand.example/services",
      "https://brand.example/about-us",
      "https://brand.example/faq",
    ]);
    expect(classifyLadderLink("https://brand.example/", brandUrl)).toBe("homepage");
    expect(classifyLadderLink("https://brand.example/blog/x", brandUrl)).toBeUndefined();
  });

  it("sitemap discovery feeds the same ranking", () => {
    const sitemap = `<urlset><url><loc>https://brand.example/blog/a</loc></url>
      <url><loc>https://brand.example/about</loc></url>
      <url><loc>https://brand.example/services/dental</loc></url></urlset>`;
    expect(ladderLinksFromSitemap(sitemap, brandUrl)).toEqual([
      "https://brand.example/services/dental",
      "https://brand.example/about",
    ]);
  });
});

describe("Phoenicia regression", () => {
  it("borderline FAQ audience is rejected to the owner question, never auto-confirmed", () => {
    expect(validateCanonicalValue("audience", "discerning travellers")).toContain("borderline-audience");
  });
  it("offer list with & fragment item is truncated chrome", () => {
    expect(validateCanonicalValue("offer",
      "Festive Experiences, Rooms & Suites, Pool & Gardens, Restaurants & Bars, & Experience, Spa & Wellness"))
      .toContain("truncated");
    expect(validateCanonicalValue("offer", "Rooms & Suites, Spa & Wellness")).toEqual([]);
  });
  it("hotel service paths classify as ladder evidence", () => {
    for (const path of ["/rooms-suites", "/spa-wellness", "/restaurants-bars", "/experiences", "/pool-gardens"])
      expect(classifyLadderLink(`https://brand.example${path}`, brandUrl)).toBe("service-about-faq");
  });
});

describe("PR337 fresh-brand regressions (validator final gate)", () => {
  it("rejects corporate/nav offer lists (Virtu, Heritage, Farsons, GO)", () => {
    for (const offer of [
      "Travel Made Simple, Onboard Experience, Car Hire & Transfers, Commercials, Pets, Going to Sicily, Going to Malta, Commercial Vehicles, Travel Info, Agent, My Booking, EN",
      "What's On, Become a Patron, Be Part of Us!, Accessibility & Facilities, Annual Reports, Departments Directory, Leaflets and Brochures, Meet the Team, Subsidiaries, Diagnostic Science Laboratories, DigiArc",
      "About Farsons, Our Purpose, Our Heritage, Our Awards, Group of Companies, Simonds Farsons Cisk, Farsons Beverage Imports, EcoPure Beverage Services, The Brewhouse, Corporate, Board of Directors, Leadership Team",
      "Business, Wholesale, Pay Bill, Top Up, GO Energi, GO Insure, GO Trends, Open search dialog, About GO, Best Mobile Network, Certifications, GO Green",
    ]) expect(validateCanonicalValue("offer", offer)).toContain("nav-chrome");
  });
  it("rejects hotel template audience/tone without hotel-stay evidence", () => {
    expect(validateCanonicalValue("audience",
      "Guests, travellers and couples looking for a boutique hotel stay in Valletta",
      { sectorHint: "hotel", evidenceText: "Farsons beverage producer and brewery in Malta supplying hotels and restaurants" }))
      .toContain("hotel-location-leak");
    expect(validateCanonicalValue("tone",
      "Warm, welcoming and hospitality-led, centred on guest stays and local experiences",
      { sectorHint: "hotel", evidenceText: "Heritage Malta museums and historic sites" }))
      .toContain("hotel-location-leak");
  });
  it("rejects SaaS/developer template for a telecom", () => {
    const evidenceText = "GO Malta mobile network broadband fibre pay bill top up telecom";
    expect(validateCanonicalValue("sector", "AI, SaaS & developer technology", { evidenceText })).toContain("invented");
    expect(validateCanonicalValue("audience",
      "Software developers, learners and technical teams using the language, tools or platform", { evidenceText }))
      .toContain("invented");
  });
  it("keeps evidenced hotel and SaaS values", () => {
    expect(validateCanonicalValue("audience", "Guests looking for a boutique hotel stay",
      { sectorHint: "hotel", evidenceText: "A boutique hotel with suites and rooms, book your stay" })).toEqual([]);
    expect(validateCanonicalValue("sector", "AI, SaaS & developer technology",
      { evidenceText: "A SaaS developer tools platform with API documentation" })).toEqual([]);
  });
});
