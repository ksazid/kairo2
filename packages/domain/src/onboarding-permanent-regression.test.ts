import { describe, expect, it } from "vitest";
import { straightPathProposals } from "./onboarding-rebuild";
import { confirmedOfferCopy, residualQuestionsFromFields, stampOwnerProvenance } from "./brand-brain-wiring";
import { hasProvenancedPrice, normalizePriceProvenance, parsePriceProvenance } from "./price-provenance";
import { validateAndDeduplicateBrandBrainProposals } from "./brand-brain-write-gate";
import { cleanServiceList } from "./extraction-quality-gate";
import { sanitizeBrandEvidenceReference } from "./brand-brain-evidence-sanitizer";
import { BrandBrainBootstrapService } from "./brand-brain-bootstrap";
import { evaluateSectorBrandBrain } from "./sector-brand-brain";

/** Golden corpus: prior proof brands as fixtures (labelled, not live).
 *  Apex/Century 21 = identity-tokenless; ForteDent/Hotel Juliani/
 *  Caviar & Bull/Dhalia/Bernards/Monada = unstable run4 set. */
const GOLDEN = [
  { brand: "Apex", url: "https://apex.example.mt/", excerpt: "Apex dental implants teeth whitening orthodontics in Sliema. Initial consultation EUR 50.00.",
    extraction: { offers: [{ name: "Initial consultation", amount: 50, currency: "EUR", channel: "website", observedAt: "2026-12-21T00:00:00.000Z", url: "https://apex.example.mt/pricing" }],
      images: [{ url: "https://apex.example.mt/gallery/clinic.jpg", alt: "Clinic" }] } },
  { brand: "Century 21", url: "https://century21.example.mt/", excerpt: "Century 21 property sales lettings valuations in Malta. Valuation EUR 150.00.",
    extraction: { offers: [{ name: "Valuation", amount: 150, currency: "EUR", channel: "website", observedAt: "2026-12-21T00:00:00.000Z" }],
      images: [{ url: "https://century21.example.mt/hero/office.jpg", alt: "Office" }] } },
  { brand: "ForteDent", url: "https://fortedent.example.mt/", excerpt: "ForteDent dental clinic implants in Malta." },
  { brand: "Hotel Juliani", url: "https://hoteljuliani.example.mt/", excerpt: "Hotel Juliani rooms suites spa in St Julians." },
  { brand: "Caviar & Bull", url: "https://caviarbull.example.mt/", excerpt: "Caviar and Bull restaurant fine dining tasting menu in St Julians." },
  { brand: "Dhalia Real Estate", url: "https://dhaliarealestate.example.mt/", excerpt: "Dhalia real estate property sales lettings in Malta." },
  { brand: "Bernards", url: "https://bernards.example.mt/", excerpt: "Bernards property sales lettings valuations in Malta." },
  { brand: "Monada", url: "https://monada.example.mt/", excerpt: "Monada salon hair styling manicures in Malta." },
];

describe("permanent regression: identity-tokenless straight path", () => {
  it("Apex/Century 21 keep priced offer + brand photos (never [])", () => {
    for (const fixture of GOLDEN.slice(0, 2)) {
      const proposals = straightPathProposals(
        [{ url: fixture.url, title: fixture.brand, excerpt: fixture.excerpt, sourceId: "s1",
           extraction: fixture.extraction as never }], fixture.brand, "2026-12-21");
      const offers = proposals.find((p) => p.fieldKey === "identity.offers");
      const photos = proposals.find((p) => p.fieldKey === "content.brand-photos");
      expect(offers?.value, fixture.brand).toMatch(/EUR (50|150)\.00 \(website · 2026-12-21\)/);
      expect(photos?.value, fixture.brand).toContain(".jpg");
    }
  });
  it("golden corpus never returns empty for readable evidence", () => {
    for (const fixture of GOLDEN) {
      const proposals = straightPathProposals(
        [{ url: fixture.url, title: fixture.brand,
           excerpt: `${fixture.excerpt} ${"Real brand content for customers in Malta with services, opening details and contact information. ".repeat(4)}`,
           sourceId: "s1",
           ...("extraction" in fixture ? { extraction: fixture.extraction as never } : {}) }],
        fixture.brand, "2026-12-21");
      expect(proposals.length, fixture.brand).toBeGreaterThan(0);
    }
  });
  it("identity naming a different sector still blocks sector inference but keeps price/photo", () => {
    const proposals = straightPathProposals([{
      url: "https://fashion.example.mt/", title: "Fashion House", sourceId: "s1",
      excerpt: "Fashion House beauty dental implants salon hair styling.",
      extraction: { offers: [{ name: "Styling session", amount: 40, currency: "EUR", channel: "website", observedAt: "2026-12-21T00:00:00.000Z" }],
        images: [{ url: "https://fashion.example.mt/gallery/shop.jpg" }] },
    }], "Fashion House", "2026-12-21");
    expect(proposals.some((p) => p.fieldKey === "identity.sector")).toBe(false);
    expect(proposals.find((p) => p.fieldKey === "identity.offers")?.value).toContain("EUR 40.00");
    expect(proposals.find((p) => p.fieldKey === "content.brand-photos")?.value).toContain("shop.jpg");
  });
});

describe("permanent regression: one provenance format, both accepted", () => {
  const canonical = "Initial consultation — EUR 50.00 (website · 2026-12-21)";
  const deep = "Initial consultation — EUR 50.00 (source channel: website; observed 2026-12-21; https://apex.example.mt/pricing)";
  it("parses and normalizes both", () => {
    expect(parsePriceProvenance(canonical)).toMatchObject({ channel: "website", date: "2026-12-21" });
    expect(parsePriceProvenance(deep)).toMatchObject({ channel: "website", date: "2026-12-21" });
    expect(normalizePriceProvenance(deep)).toBe(canonical);
    expect(hasProvenancedPrice(deep)).toBe(true);
    expect(stampOwnerProvenance(deep, "2026-12-22")).toBe(canonical);
  });
  it("confirmedOfferCopy keeps price for both formats", () => {
    for (const value of [canonical, deep]) {
      const copy = confirmedOfferCopy(value);
      expect(copy.price).toContain("50");
      expect(copy.receipt).toBe("website · 2026-12-21");
      expect(copy.blocked).toBeUndefined();
    }
  });
  it("residual options are non-empty for deep-format suggested price", () => {
    const fields = [
      { fieldKey: "identity.sector-pack-id", value: "clinics", state: "confirmed" },
      { fieldKey: "identity.geography", value: "Sliema, Malta", state: "confirmed" },
      { fieldKey: "identity.products-services", value: "Dental implants, Teeth whitening", state: "confirmed" },
      { fieldKey: "identity.offers", value: deep, state: "inferred", version: 3 },
    ];
    const questions = residualQuestionsFromFields(fields, "clinics", "2026-12-21");
    const price = questions.find((q) => q.fieldKey === "identity.offers");
    expect(price?.options).toEqual([deep]);
  });
  it("sector Brand Brain price slot Suggested (not Blocked) for deep format", () => {
    const brain = evaluateSectorBrandBrain({ sector: "clinics", suggested: {
      consultation: { value: deep, receipt: { source: "suggested-field:identity.offers", evidence: deep, date: "2026-12-21" } },
    } });
    expect(brain.slots.find((s) => s.key === "consultation")?.status).toBe("Suggested");
  });
});

describe("permanent regression: write gate priced offer survives", () => {
  it("cleanServiceList and write gate keep canonical + deep priced offers", () => {
    for (const value of [
      "Initial consultation — EUR 50.00 (website · 2026-12-21)",
      "Initial consultation — EUR 50.00 (source channel: website; observed 2026-12-21; https://apex.example.mt/pricing)",
    ]) {
      expect(cleanServiceList(value).services[0]).toContain("EUR 50.00 (website · 2026-12-21)");
      const gated = validateAndDeduplicateBrandBrainProposals([{
        section: "identity", fieldKey: "identity.offers", value, sourceIds: ["s1"],
        evidence: "inferred", evidenceQuote: "Explicit price in evidence (website · 2026-12-21)",
      } as never], {
        inspectedSourceIds: new Set(["s1"]), syntheticFallback: false,
        sourceRequiredFields: new Set(["identity.offers"]), valueLimit: () => 2000,
      });
      expect(gated.find((p) => p.fieldKey === "identity.offers")?.value)
        .toBe("Initial consultation — EUR 50.00 (website · 2026-12-21)");
    }
  });
  it("unprovenanced price still cleans (no regression to junk)", () => {
    expect(cleanServiceList("Keratherapy moisture shampoo 300ml, € 23.52").unknown).toBe(true);
  });
});

describe("permanent regression: sanitizer excerpt priority + typed extraction", () => {
  it("typed offer/photo at excerpt tail survive clipping; extraction kept typed", () => {
    const filler = "Welcome to our clinic in Malta with friendly care for families. ".repeat(600);
    const sanitized = sanitizeBrandEvidenceReference({
      url: "https://apex.example.mt/", retrievedAt: "2026-12-21T00:00:00.000Z",
      excerpt: `${filler} Offer: Initial consultation — EUR 50.00 (website · 2026-12-21). Brand photos: https://apex.example.mt/gallery/clinic.jpg`,
      extraction: {
        offers: [{ name: "Initial consultation", amount: 50, currency: "EUR", channel: "website", observedAt: "2026-12-21T00:00:00.000Z" }],
        images: [{ url: "https://apex.example.mt/gallery/clinic.jpg", alt: "Clinic" }],
      },
    });
    expect(sanitized.excerpt).toContain("EUR 50.00");
    expect(sanitized.excerpt).toContain("clinic.jpg");
    expect(sanitized.extraction?.offers?.[0]?.amount).toBe(50);
    expect(sanitized.extraction?.images?.[0]?.url).toContain("clinic.jpg");
  });
});

describe("permanent regression: blocked scoped analyze falls through to Places", () => {
  it("scoped read failure returns Places/identity proposals + unavailable/retry, no silent orphan", async () => {
    const fields: Array<Record<string, unknown>> = [];
    const repo = {
      getBrandForAccount: async () => ({ id: "b1", workspaceId: "w1", name: "ProDent Care", publicSourceUrl: "https://www.prodentcare.com.mt" }),
      listBrandBrainFields: async () => fields.map((f) => ({ ...f })),
      listKnowledgeSources: async () => [{ id: "src1", workspaceId: "w1", brandId: "b1", type: "website", status: "active", sourceUrl: "https://www.prodentcare.com.mt", hasPrivateContent: false, createdAt: "2026-12-21T00:00:00.000Z", updatedAt: "2026-12-21T00:00:00.000Z" }],
      recordInferredBrandBrainField: async (_a: string, _b: string, input: Record<string, unknown>) => {
        const field = { id: `f${fields.length + 1}`, workspaceId: "w1", brandId: "b1", state: "inferred", version: 1, updatedAt: "2026-12-21T00:00:00.000Z", ...input };
        fields.push(field); return field;
      },
      putConfirmedBrandBrainField: async () => { throw new Error("unused"); },
      createKnowledgeSource: async () => { throw new Error("unused"); },
      listActiveKnowledgeExtractsForBrandBrain: async () => [],
    };
    let placesLookups = 0;
    const places = { lookup: async () => { placesLookups += 1; return {
      status: "branch-pick", mode: "mock-shadow", query: "ProDent Care prodentcare.com.mt Malta",
      attribution: "Source: Google Places mock/shadow fixture (not live data) — owner must confirm before use.",
      candidates: [], autoConfirmed: [], manualContinues: true, cacheHit: false,
      branchOptions: [
        { placeId: "a", name: "ProDent Care", address: "San Gwann, Malta", locality: "San Gwann", category: "Dental clinic", score: 90 },
        { placeId: "b", name: "ProDent Care", address: "Siggiewi, Malta", locality: "Siggiewi", category: "Dental clinic", score: 88 },
      ],
      proposals: [],
    }; } };
    const reader = { read: async () => { throw new Error("blocked-site 403"); } };
    const service = new BrandBrainBootstrapService(repo as never, undefined, reader as never, places as never);
    const result = await service.build("a1", "b1", { publicReferenceSourceId: "src1" } as never);
    expect(placesLookups).toBe(1);
    expect(result.analysis).toBe("unavailable");
    expect(result.analysisRetry).toBe(true);
    expect(result.analysisMessage).toMatch(/could not read/i);
    expect(result.placesFallback?.status).toBe("branch-pick");
    expect(fields.some((f) => f.fieldKey === "identity.branch-options")).toBe(true);
  });
});

describe("final proof 0c90a25 regression", () => {
  it("TEST/SHA label stripped in every position/separator", async () => {
    const { displayBrandName, stripTestShaLabel } = await import("./brand-brain-wiring");
    expect(displayBrandName("TEST Clinic - 0c90a25 GiltHealth")).toBe("GiltHealth");
    expect(displayBrandName("0c90a25 Clinic - GiltHealth")).toBe("GiltHealth");
    expect(displayBrandName("TEST — 0c90a25 Grand Hotel Gozo")).toBe("Grand Hotel Gozo");
    expect(stripTestShaLabel("Hotel stays at TEST 0c90a25 Grand Hotel Gozo")).not.toMatch(/TEST|0c90a25/);
    expect(displayBrandName("1926 Le Soleil")).toBe("1926 Le Soleil");
  });
  it("set-menu price never pairs with rooms; stay price preferred", async () => {
    const { priceContext, pricedOfferCompatible } = await import("./price-provenance");
    expect(priceContext("Set Menu — EUR 33.00")).toBe("dining");
    expect(pricedOfferCompatible("Set Menu — EUR 33.00 (website · 2026-12-22)", "Hotel stays and rooms", "hotels-experiences")).toBe(false);
    expect(pricedOfferCompatible("Family Suite — EUR 120.00 (website · 2026-12-22)", "Hotel stays and rooms", "hotels-experiences")).toBe(true);
    const proposals = straightPathProposals([{
      url: "https://grandhotelmalta.example/", title: "Grand Hotel Gozo", sourceId: "s1",
      excerpt: "Grand Hotel Gozo hotel rooms suites family suite dining set menu in Gozo Malta. ".repeat(6),
      extraction: { offers: [
        { name: "Set Menu", amount: 33, currency: "EUR", channel: "website", observedAt: "2026-12-22T00:00:00.000Z" },
        { name: "Family Suite", amount: 120, currency: "EUR", channel: "website", observedAt: "2026-12-22T00:00:00.000Z" },
      ], images: [] },
    } as never], "Grand Hotel Gozo", "2026-12-22");
    expect(proposals.find((p) => p.fieldKey === "identity.offers")?.value).toContain("Family Suite");
  });
  it("Pro Lets lettings identity: sales junk, lettings cluster; Barber treatments junk", async () => {
    const { isJunkSuggestion } = await import("./brand-brain-wiring");
    const { primaryOfferCluster } = await import("./straight-path");
    expect(primaryOfferCluster("real-estate", "Pro Lets prolets.com.mt")?.label).toBe("Rentals and lettings");
    expect(isJunkSuggestion("Property sales and lettings", { pack: "real-estate", evidence: "Pro Lets lettings rentals tenants" })).toBe(true);
    expect(isJunkSuggestion("Buyers and sellers", { pack: "real-estate", evidence: "Pro Lets lettings" })).toBe(true);
    expect(isJunkSuggestion("Rentals and lettings", { pack: "real-estate", evidence: "Pro Lets lettings" })).toBe(false);
    expect(isJunkSuggestion("Hair styling and treatments", { pack: "salons-spas", evidence: "The Barber Room thebarberroom.mt" })).toBe(true);
    expect(primaryOfferCluster("salons-spas", "The Barber Room thebarberroom.mt")?.label).toBe("Barbering and grooming");
  });
  it("blocked identity proposes cluster offer Suggested only", async () => {
    const { blockedIdentityProposals } = await import("./blocked-crawler");
    const barber = blockedIdentityProposals("The Barber Room", "https://thebarberroom.mt");
    expect(barber.find((p) => p.fieldKey === "identity.products-services")?.value).toBe("Barbering and grooming");
    const lets = blockedIdentityProposals("Pro Lets", "https://prolets.com.mt");
    expect(lets.find((p) => p.fieldKey === "identity.products-services")?.value).toBe("Rentals and lettings");
    expect(lets.find((p) => p.fieldKey === "audience.primary")?.value).not.toMatch(/sellers/i);
  });
});

describe("targeted field contract (2026-12-22)", () => {
  it("fetch relevant only, owner asked volatile fields, no pricing crawl", async () => {
    const { planTargetedFetch, TARGETED_FIELD_CONTRACT } = await import("./targeted-field-contract");
    const { blockedAlternatePaths } = await import("./blocked-crawler");
    expect(TARGETED_FIELD_CONTRACT.website).toEqual(["identity", "services", "photos", "contact", "socials"]);
    expect(TARGETED_FIELD_CONTRACT.googleLocation).toContain("ratingEvidence");
    const plan = planTargetedFetch({ blocked: true, website: { identity: true },
      googleLocation: { name: true }, ownerConfirmed: { town: false } });
    expect(plan.fetch).toContain("website:services");
    expect(plan.fetch).toContain("google:address");
    expect(plan.skip).toContain("website:pricing-pages");
    expect(plan.ownerQuestions.join(" ")).toMatch(/Confirm the suggested price or update/);
    expect(plan.ownerQuestions).toHaveLength(4);
    const paths = blockedAlternatePaths("https://clinic.example.mt",
      ["https://clinic.example.mt/pricing", "https://clinic.example.mt/services", "https://clinic.example.mt/gallery"]);
    expect(paths.join(" ")).not.toMatch(/pricing/);
    expect(paths[0]).toContain("/services");
  });
  it("residual price question is confirm-or-update, CTA queued (Slice 3 uncapped)", async () => {
    const { residualQuestionsFromFields } = await import("./brand-brain-wiring");
    const qs = residualQuestionsFromFields([
      { fieldKey: "identity.geography", value: "Sliema, Malta", state: "confirmed" },
      { fieldKey: "identity.products-services", value: "Dental implants", state: "confirmed" },
      { fieldKey: "identity.offers", value: "Initial consultation — EUR 50.00 (website · 2026-12-21)", state: "inferred", version: 2 },
    ], "clinics", "2026-12-22");
    expect(qs.find((q) => q.fieldKey === "identity.offers")?.question).toMatch(/Confirm this price\/offer, or update/);
    expect(qs.some((q) => q.slot === "ctaContact")).toBe(true);
    expect(qs.length).toBeGreaterThan(3); // audience/objective/tone named too
  });
});

describe("contract-first sector Brand Brain (2026-12-22)", () => {
  it("per-sector contract: required/optional/blocked, source priority, fetch only", async () => {
    const { sectorContract, planContractFetch, evaluateSectorBrandBrain } = await import("./sector-brand-brain");
    for (const sector of ["clinics", "hotels-experiences", "hospitality", "real-estate", "salons-spas"]) {
      const c = sectorContract(sector)!;
      expect(c.required.length, sector).toBeGreaterThan(4);
      expect(c.optional.length, sector).toBeGreaterThan(0);
      expect(c.blockedClaims.length, sector).toBeGreaterThan(0);
      expect(c.fetchOnly.join(" ")).not.toMatch(/pricing-pages/);
      expect(c.inferencePolicy).toBe("suggested-with-reason-receipt-owner-confirm");
      expect(c.hunterPolicy).toBe("confirmed-only");
      const plan = planContractFetch(sector, ["sector"], true);
      expect(plan.fetch.join(" ")).not.toMatch(/pricing|listings-pages/);
      expect(plan.ownerQuestions.join(" ")).toMatch(/Confirm or update|current price\/offer|book or contact/);
    }
    expect(sectorContract("real-estate")!.required.find((s) => s.key === "focus")?.sourcePriority[0]).toBe("website");
    expect(sectorContract("clinics")!.required.find((s) => s.key === "location")?.sourcePriority[0]).toBe("google");
    // Hunter Confirmed only: Suggested never enters hunterFacts.
    const brain = evaluateSectorBrandBrain({ sector: "clinics",
      confirmed: { sector: "clinics" },
      suggested: { specialties: { value: "Dental implants", receipt: { source: "website", evidence: "implants", date: "2026-12-22" } } } });
    expect(brain.hunterFacts).toEqual({ sector: "clinics" });
    expect(brain.autoConfirmed).toEqual([]);
  });
});

describe("contract v2 budget/autofill (40-brand test)", () => {
  it("question budget <=6, autofill metric, price 90d reconfirm, never-fetch", async () => {
    const { QUESTION_BUDGET, NEVER_FETCH, autofillPct, priceNeedsReconfirm, GOOGLE_CATEGORY_OFFER } =
      await import("./targeted-field-contract");
    expect(QUESTION_BUDGET.typicalTotal).toBe(5);
    expect(QUESTION_BUDGET.maxTotal).toBeLessThanOrEqual(6);
    expect(NEVER_FETCH).toContain("blog");
    expect(autofillPct([
      { requirement: "required", status: "Suggested" },
      { requirement: "required", status: "Confirmed" },
      { requirement: "required", status: "Unknown" },
      { requirement: "required", status: "Suggested" },
    ])).toBe(75);
    expect(priceNeedsReconfirm("2026-09-01", "2026-12-22")).toBe(true);
    expect(priceNeedsReconfirm("2026-12-01", "2026-12-22")).toBe(false);
    expect(GOOGLE_CATEGORY_OFFER["Barber shop"]).toBe("Barbering and grooming");
  });
});
