import { describe, expect, it } from "vitest";
import { freePosts, pricedOfferCompanion, withConfirmedStepValues, yesRightSteps } from "./value-first";

/** Permanent regression: price + photos inside the 3 taps.
 *  Sector tap + Audience tap + Offer tap (companion confirms the
 *  priced Suggested offer) => freePosts carry price; brand-photos
 *  field feeds preview/save. Nothing auto-confirms before taps. */
const suggestedFields = [
  { fieldKey: "identity.sector-pack-id", section: "identity", value: "clinics", state: "inferred" },
  { fieldKey: "identity.category", section: "identity", value: "Dental clinic", state: "inferred" },
  { fieldKey: "identity.description", section: "identity", value: "Apex dental clinic in Sliema", state: "inferred" },
  { fieldKey: "audience.primary", section: "audience", value: "Local patients", state: "inferred" },
  { fieldKey: "identity.products-services", section: "identity", value: "Dental implants, Teeth whitening", state: "inferred", version: 2 },
  { fieldKey: "identity.offers", section: "identity", version: 3, state: "inferred",
    value: "Initial consultation — EUR 50.00 (source channel: website; observed 2026-12-21; https://apex.example.mt/pricing)" },
  { fieldKey: "identity.geography", section: "identity", value: "Sliema, Malta", state: "inferred" },
  { fieldKey: "content.brand-photos", section: "content-strategy", state: "inferred",
    value: "https://apex.example.mt/gallery/clinic.jpg" },
];

describe("permanent regression: Offer tap confirms priced Suggested offer", () => {
  it("companion normalizes deep provenance, excludes listing/junk", () => {
    expect(pricedOfferCompanion(suggestedFields)).toMatchObject({
      fieldKey: "identity.offers", version: 3,
      value: "Initial consultation — EUR 50.00 (website · 2026-12-21)",
    });
    expect(pricedOfferCompanion([{ fieldKey: "identity.offers", state: "inferred",
      value: "Penthouse apartment — EUR 450000.00 (website · 2026-12-21)" }])).toBeUndefined();
    expect(pricedOfferCompanion([{ fieldKey: "identity.offers", state: "inferred",
      value: "Initial consultation — EUR 50.00" }])).toBeUndefined();
  });

  it("3 taps (sector/audience/offer+companion) => drafts with price, no residual needed", () => {
    // Before taps: nothing confirmed, no drafts from Suggested alone.
    expect(freePosts("Apex", suggestedFields)).toEqual([]);
    const steps = yesRightSteps(suggestedFields);
    const offerStep = steps.find((s) => s.label === "Offer");
    expect(offerStep?.fieldKey).toBe("identity.products-services");
    const companion = pricedOfferCompanion(suggestedFields)!;
    const confirmed = withConfirmedStepValues(suggestedFields, new Map([
      ["identity.sector-pack-id", "clinics"],
      ["audience.primary", "Local patients"],
      [offerStep!.fieldKey, offerStep!.value],
      [companion.fieldKey, companion.value],
      ["identity.geography", "Sliema"],
    ]));
    const posts = freePosts("Apex", confirmed);
    expect(posts).toHaveLength(3);
    expect(posts.map((p) => p.caption).join(" ")).toContain("EUR 50.00");
    expect(posts.map((p) => p.caption).join(" ")).toContain("Sliema");
    expect(posts[0]?.why).toContain("website · 2026-12-21");
  });

  it("confirmed priced offer alone still yields drafts with price", () => {
    const posts = freePosts("Apex", [
      { fieldKey: "identity.sector-pack-id", value: "clinics", state: "confirmed" },
      { fieldKey: "identity.offers", value: "Initial consultation — EUR 50.00 (website · 2026-12-21)", state: "confirmed" },
    ]);
    expect(posts).toHaveLength(3);
    expect(posts.map((p) => p.caption).join(" ")).toContain("EUR 50.00");
  });
});

describe("final proof 0c90a25 regression (UI)", () => {
  it("set-menu companion does not confirm on rooms tap; caption separates dining", async () => {
    const { placesAttemptStatus } = await import("./value-first");
    const fields = [
      { fieldKey: "identity.sector-pack-id", value: "hotels-experiences", state: "inferred" },
      { fieldKey: "identity.products-services", value: "Hotel stays and rooms", state: "inferred", version: 1 },
      { fieldKey: "identity.offers", value: "Set Menu — EUR 33.00 (website · 2026-12-22)", state: "inferred", version: 2 },
    ];
    expect(pricedOfferCompanion(fields, { brandName: "Grand Hotel Gozo" })).toBeUndefined();
    const posts = freePosts("TEST Hotel - 0c90a25 Grand Hotel Gozo", [
      { fieldKey: "identity.sector-pack-id", value: "hotels-experiences", state: "confirmed" },
      { fieldKey: "identity.products-services", value: "Hotel stays and rooms", state: "confirmed" },
      { fieldKey: "identity.offers", value: "Set Menu — EUR 33.00 (website · 2026-12-22)", state: "confirmed" },
    ]);
    const copy = posts.map((p) => `${p.headline} ${p.caption}`).join(" ");
    expect(copy).not.toMatch(/TEST|0c90a25/);
    expect(copy).toContain("Dining: Set Menu");
    expect(copy).not.toMatch(/rooms[^.]*EUR 33|Family Suite, EUR 33/i);
    expect(placesAttemptStatus([{ fieldKey: "identity.places-fallback", value: "no-match|mock-shadow|attempted", state: "inferred" }])?.label)
      .toMatch(/Places checked \(mock\/shadow/);
  });
  it("Pro Lets audience/offer lettings first; Barber yes-steps barbering with brand context", async () => {
    const { audienceQuestionOptions, offerQuestionOptions } = await import("./value-first");
    const lets = [{ fieldKey: "identity.sector-pack-id", value: "real-estate", state: "inferred" }];
    expect(audienceQuestionOptions(lets, { brandName: "Pro Lets", websiteUrl: "https://prolets.com.mt" })[0]).toBe("Landlords and tenants");
    expect(offerQuestionOptions(lets, { brandName: "Pro Lets", websiteUrl: "https://prolets.com.mt" })[0]).toMatch(/lettings/i);
    const barber = [
      { fieldKey: "identity.sector-pack-id", value: "salons-spas", state: "inferred" },
      { fieldKey: "identity.products-services", value: "Hair styling and treatments", state: "inferred", version: 1 },
    ];
    const steps = yesRightSteps(barber, { brandName: "The Barber Room", websiteUrl: "https://thebarberroom.mt" });
    expect(steps.find((s) => s.label === "Offer")?.value).not.toMatch(/treatments/i);
  });
});
