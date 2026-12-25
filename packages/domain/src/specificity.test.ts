/**
 * Specificity shadow integration (2026-12-21): labelled fixtures from
 * the 534a7b6 fresh proof. Specific services/location/prices cited
 * facts into onboarding proposals + drafts, tone sector lock, wrong
 * offer gate, Places branch options, residual max 3.
 */
import { describe, expect, it } from "vitest";
import { inferSuggestions, mergeStraightPathProposals, scrapeStandard, specificDrafts, straightPathProposals } from "./onboarding-rebuild";
import { placesFallbackFromEnv } from "./places-fallback";

const ref = (url: string, excerpt: string) => [{ url, title: "Brand", excerpt, sourceId: "src-1" }];
const byKey = (ps: Array<{ fieldKey: string; value: string }>, k: string) => ps.find((p) => p.fieldKey === k)?.value;

describe("specificity shadow integration", () => {
  it("ForteDent: Sliema + implants + priced offer channel+date", () => {
    const ps = straightPathProposals(ref("https://www.fortedent.com",
      "ForteDent dental clinic in Sliema. Dental implants, orthodontics and cosmetic dentistry. Dental exam €30, scaling €50. Welcome to our official website, where you can learn more about our team, our opening hours, how to find us, and how to book your next visit with us today."), "ForteDent", "2026-12-21");
    // Fix-loop5 A.2: website free-text town never proposes geography.
    expect(byKey(ps, "identity.geography")).toBeUndefined();
    expect(byKey(ps, "identity.products-services")).toMatch(/implants/i);
    expect(byKey(ps, "identity.offers")).toMatch(/EUR 30.00 \(website · 2026-12-21\)/);
    expect(byKey(ps, "voice.tone")).toMatch(/clinical/);
  });

  it("Rebekah's: fine dining offer, café richer override rejected", () => {
    const straight = straightPathProposals(ref("https://rebekahsrestaurant.com",
      "Rebekah's fine dining restaurant in Mellieha. Fresh pasta, tasting menu, set menu €65 per person, wine cellar. Welcome to our official website, where you can learn more about our team, our opening hours, how to find us, and how to book your next visit with us today."), "Rebekah's", "2026-12-21");
    expect(byKey(straight, "identity.offers")).toMatch(/Fine Dining/i);
    expect(byKey(straight, "identity.geography")).toBeUndefined();
    const merged = mergeStraightPathProposals(
      [{ fieldKey: "identity.offers", value: "Café, brunch and bakery with fresh coffee daily" }],
      straight as Array<{ fieldKey: string; value: string }>);
    expect(merged.filter((p) => p.fieldKey === "identity.offers").map((p) => p.value).join(" "))
      .not.toMatch(/Café, brunch/);
  });

  it("Excelsior tone lock: food-led richer tone never overrides hospitality", () => {
    const straight = straightPathProposals(ref("https://excelsior.com.mt",
      "Grand Hotel Excelsior hotel in Floriana. Rooms and suites, spa, concierge, breakfast. Welcome to our official website, where you can learn more about our team, our opening hours, how to find us, and how to book your next visit with us today."), "Grand Hotel Excelsior", "2026-12-21");
    expect(byKey(straight, "voice.tone")).toMatch(/hospitality-led/);
    const merged = mergeStraightPathProposals(
      [{ fieldKey: "voice.tone", value: "Warm, welcoming and food-led, centred on food and dining experiences" }],
      straight as Array<{ fieldKey: string; value: string }>);
    expect(merged.filter((p) => p.fieldKey === "voice.tone").map((p) => p.value))
      .toEqual([expect.stringMatching(/hospitality-led/)]);
  });

  it("Elena: specific salon services, Sliema", () => {
    const scrape = scrapeStandard("<title>Elena Salons</title><p>Hair styling, facials, nails, waxing and massage in Sliema. Welcome to our official website, where you can learn more about our team, our opening hours, how to find us, and how to book your next visit with us today.</p>",
      "https://elenasalons.com", "2026-12-21");
    const s = inferSuggestions(scrape, "Elena Salons");
    expect(s.services).toEqual(expect.arrayContaining(["hair styling", "facials", "nails", "waxing", "massage"]));
    expect(s.location.value).not.toContain("Sliema");
    expect(s.tone.value).toMatch(/style-led/);
  });

  it("specific drafts carry location + price + sector CTA, receipts attached", () => {
    const facts = [
      { subject: "ForteDent", predicate: "sector", value: "clinics", source: "owner-tap", evidence: "tap", status: "Confirmed" as const, version: 1 },
      { subject: "ForteDent", predicate: "offer", value: "Dental Implants", source: "owner-tap", evidence: "tap", status: "Confirmed" as const, version: 1 },
      { subject: "ForteDent", predicate: "location", value: "Sliema, Malta", source: "owner-tap", evidence: "tap", status: "Confirmed" as const, version: 1 },
      { subject: "ForteDent", predicate: "price", value: "EUR 30 (website · 2026-12-21)", source: "website", evidence: "€30", status: "Confirmed" as const, version: 1 },
      { subject: "ForteDent", predicate: "audience", value: "Local patients", source: "owner-tap", evidence: "tap", status: "Confirmed" as const, version: 1 },
    ];
    const drafts = specificDrafts("ForteDent", facts, "Sample imagery");
    expect(drafts[0]!.headline).toMatch(/Dental Implants in Sliema/);
    expect(drafts[0]!.caption).toMatch(/EUR 30/);
    expect(drafts[0]!.cta).toBe("Book an appointment");
    expect(drafts[0]!.receipts.length).toBeGreaterThan(0);
  });

  it("Places mock branch-pick: ProDent branches, autoConfirmed []", async () => {
    const svc = placesFallbackFromEnv({ PLACES_FALLBACK_ENABLED: "true" });
    const r = await svc.lookup({ brandName: "ProDent Care", websiteUrl: "https://www.prodentcare.com.mt" });
    expect(r.status).toBe("branch-pick");
    expect(r.branchOptions.map((b) => b.locality)).toEqual(expect.arrayContaining(["San Gwann", "Siggiewi"]));
    expect(r.autoConfirmed).toEqual([]);
    expect(r.proposals).toEqual([]);
  });

  it("JK blocked: Places mock Malta suggestion, viewing CTA pack", async () => {
    const svc = placesFallbackFromEnv({ PLACES_FALLBACK_ENABLED: "true" });
    const r = await svc.lookup({ brandName: "D-Square Real Estate Malta", websiteUrl: "https://www.dsquare.com.mt" });
    expect(r.autoConfirmed).toEqual([]);
    expect(JSON.stringify(r.proposals)).toMatch(/Malta/);
  });
});
