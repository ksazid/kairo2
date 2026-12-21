/**
 * Sector Brand Brain golden fixtures (2026-12-21 shadow 8/8 ported):
 * required slots/questions max 3 residual, receipts, blocked claims,
 * Hunter Confirmed-only, wrong-confirmed 0.
 */
import { describe, expect, it } from "vitest";
import { evaluateSectorBrandBrain } from "./sector-brand-brain";
import { runOnboardingStraightPath } from "./onboarding-rebuild";
const R = (evidence: string, source = "https://example.mt/menu") => ({ source, evidence, date: "2026-12-21" });
const taps = (sector: string, audience: string, heroOffer: string) => ({ sector, audience, heroOffer });

describe("sector brand brain templates", () => {
  it("restaurant: receipts, residual town first, Hunter confirmed-only", () => {
    const r = evaluateSectorBrandBrain({ sector: "hospitality",
      confirmed: taps("hospitality", "Diners in Malta", "Fine Dining, Fresh Pasta"),
      suggested: { cuisine: { value: "Fine dining, fresh pasta", receipt: R("Fine Dining, Fresh Pasta") },
        setMenuPrice: { value: "€65pp", channel: "website", receipt: R("€65pp set menu") } } });
    expect(r.slots.find((s) => s.key === "cuisine")?.status).toBe("Suggested");
    expect(r.hunterFacts.setMenuPrice).toBeUndefined();
    expect(r.residual[0]?.slot).toBe("location");
    expect(r.residual.length).toBeLessThanOrEqual(3);
    expect(r.score).toMatch(/^\d+\/\d+$/);
  });
  it("clinic generic never Confirmed service; multi-branch pick; no receipt no suggestion", () => {
    const r = evaluateSectorBrandBrain({ sector: "clinics", locations: ["San Gwann", "Siggiewi"],
      confirmed: { ...taps("clinics", "Patients", "Implants"), specialties: "Treatments" },
      suggested: { heroOffer: { value: "Guaranteed cure", receipt: R("guaranteed cure") } } });
    expect(r.slots.find((s) => s.key === "specialties")?.status).not.toBe("Confirmed");
    expect(r.slots.find((s) => s.key === "location")?.branchOptions).toEqual(["San Gwann", "Siggiewi"]);
    expect(r.autoConfirmed).toEqual([]);
  });
  it("hotel/real-estate/salon blocked prices, wrong-offer override, score floor", () => {
    const hotel = evaluateSectorBrandBrain({ sector: "hotels-experiences",
      confirmed: taps("hotels-experiences", "Couples", "Hotel stays"),
      suggested: { offerPrice: { value: "€100/night", receipt: R("€100/night", "https://example.mt/blog") } } });
    expect(hotel.slots.find((s) => s.key === "offerPrice")?.status).toBe("Blocked claim");
    const rest = evaluateSectorBrandBrain({ sector: "hospitality",
      confirmed: taps("hospitality", "Diners", "Fine Dining"),
      suggested: { cuisine: { value: "Café, brunch and bakery", receipt: R("fine dining, fresh pasta") } } });
    expect(rest.slots.find((s) => s.key === "cuisine")?.status).toBe("Blocked claim");
    expect(rest.score).toBe("3/11"); expect(rest.scorePct).toBe(27);
  });
  it("straight path returns brandBrain: taps Confirmed, services Suggested, residual<=3", async () => {
    const r = await runOnboardingStraightPath({
      html: `<title>Rebekah's</title><p>Fine dining restaurant in Mellieha. Fresh pasta, tasting menu, set menu €65 per person, wine cellar. ${"Welcome to our official website, book your table today. ".repeat(10)}</p>`,
      url: "https://rebekahsrestaurant.com", brand: "Rebekah's", observedDate: "2026-12-21" });
    expect(r.brandBrain.template).toMatch(/Restaurants/);
    expect(r.brandBrain.hunterFacts.heroOffer).toMatch(/Fine Dining/i);
    expect(r.brandBrain.residual.length).toBeLessThanOrEqual(3);
    expect(r.brandBrain.autoConfirmed).toEqual([]);
    expect(r.brandBrain.slots.find((s) => s.key === "cuisine")?.status).toBe("Suggested");
  });
});
