/**
 * Fresh proof on PR401 merge (Thames/Vincent/TaMarija/Pillars/
 * Prestige, saved 15/15 on retry) defects:
 * 1 contact residual skip returned after reload 4/5
 * 3 fitness+salon media wrong/irrelevant
 * 4 real-estate cleaning suggestion junk
 * (2 Places counter + 5 save retry are covered in apps/api tests.)
 */
import { describe, expect, it } from "vitest";
import { KairoService, type KairoRepository } from "./index";
import {
  isJunkSuggestion, residualQuestionsFromFields, RESIDUAL_SKIPPED_FIELD,
} from "./brand-brain-wiring";
import { rankMediaUrls } from "./typed-fact";
import { hasCleaningEvidence, hasRealEstateEvidence } from "./brand-field-cleanup";

describe("1 contact residual skip never un-skips (server union merge)", () => {
  function harness() {
    const stored = new Map<string, string>();
    const repo = {
      getBrandForAccount: async () => ({ id: "brand-a", workspaceId: "w1", name: "Pillars" }),
      listBrandBrainFields: async () => [...stored.entries()].map(([fieldKey, value]) =>
        ({ fieldKey, value, state: "confirmed" })),
      putConfirmedBrandBrainField: async (_a: string, _b: string, fieldKey: string, input: { value: string }) => {
        stored.set(fieldKey, input.value);
        return { fieldKey, value: input.value, state: "confirmed" };
      },
    } as unknown as KairoRepository;
    return { stored, service: new KairoService(repo) };
  }
  it("stale snapshot landing last cannot overwrite ctaContact skip", async () => {
    const { stored, service } = harness();
    const skip = (value: string) => service.putBrandBrainField("acct", "brand-a",
      RESIDUAL_SKIPPED_FIELD, { section: "content-strategy", value } as never);
    await skip("location");
    await skip("location,ctaContact");
    // Racing stale write from an older snapshot arrives last:
    await skip("location");
    expect(stored.get(RESIDUAL_SKIPPED_FIELD)).toContain("ctaContact");
    const fields = [
      { fieldKey: "identity.sector-pack-id", value: "real-estate", state: "confirmed" },
      { fieldKey: "identity.geography", value: "Sliema, Malta", state: "confirmed" },
      { fieldKey: "identity.products-services", value: "Property sales", state: "confirmed" },
      { fieldKey: RESIDUAL_SKIPPED_FIELD, value: stored.get(RESIDUAL_SKIPPED_FIELD)!, state: "confirmed" },
    ];
    const qs = residualQuestionsFromFields(fields, "real-estate", "2026-12-22");
    expect(qs.some((q) => q.slot === "ctaContact")).toBe(false);
  });
});

describe("3 fitness/salon media cross-sector lock", () => {
  const urls = [
    "https://cdn.example.com/hair-salon-styling.jpg",
    "https://cdn.example.com/gym-training-class.jpg",
    "https://cdn.example.com/nails-manicure.jpg",
    "https://cdn.example.com/pilates-studio.jpg",
    "https://cdn.example.com/spa-massage.jpg",
  ];
  it("fitness pool excludes salon/nails/spa, keeps gym/pilates", () => {
    const ranked = rankMediaUrls(urls, { pack: "fitness-coaching" });
    expect(ranked).toContain(urls[1]);
    expect(ranked).toContain(urls[3]);
    expect(ranked).not.toContain(urls[0]);
    expect(ranked).not.toContain(urls[2]);
    expect(ranked).not.toContain(urls[4]);
  });
  it("salon pool excludes gym/pilates, keeps hair/nails/spa", () => {
    const ranked = rankMediaUrls(urls, { pack: "salons-spas" });
    expect(ranked).toContain(urls[0]);
    expect(ranked).toContain(urls[2]);
    expect(ranked).not.toContain(urls[1]);
    expect(ranked).not.toContain(urls[3]);
  });
});

describe("4 real-estate cleaning suggestion junk", () => {
  it("cleaning offer is junk for real-estate, dental cleaning stays for clinics", () => {
    expect(isJunkSuggestion("Residential cleaning and deep cleaning",
      { pack: "real-estate", evidence: "Pillars property sales lettings buyers sellers" })).toBe(true);
    expect(isJunkSuggestion("Dental cleaning",
      { pack: "clinics", evidence: "dental clinic implants" })).toBe(false);
    expect(isJunkSuggestion("Residential cleaning",
      { pack: "home-services", evidence: "cleaning company" })).toBe(false);
  });
  it("agency sales/lettings cluster beats cleaning add-on; Tidy stays cleaning", () => {
    const agency = "Properties for sale and to let. Residential sales, lettings and property management for buyers, sellers, landlords and tenants. Residential cleaning and deep cleaning available for managed homes.";
    expect(hasCleaningEvidence(agency)).toBe(true);
    expect(hasRealEstateEvidence(agency)).toBe(true);
    const tidy = "Professional cleaning company offering residential cleaning and commercial cleaning for landlords, tenants and property management companies. Book a clean.";
    expect(hasCleaningEvidence(tidy)).toBe(true);
    expect(hasRealEstateEvidence(tidy)).toBe(false);
  });
});
