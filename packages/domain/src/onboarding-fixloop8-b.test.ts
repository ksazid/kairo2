/** Fixloop8 Slice B (QA ee2c703 Slice B FAIL): ranking-idiom
 *  class (go-to hyphen/bare, forefront, class of its own,
 *  peerless, head-and-shoulders, obvious/preferred choice,
 *  name everyone trusts, first port, gold standard, cut
 *  above) blocked structural + lead-instructor title relief;
 *  shared/unknown-host tenant path (/u /biz /business
 *  /listing /merchant /seller /~ /creator) apex deny +
 *  repair; GenAI model/provider/caption (GPT-4o/gpt-image-1/
 *  Gemini/SDXL/Copilot/Grok/synthetic/machine-generated,
 *  via/using/by) -> ai; verbal price tariff/cost on
 *  application/deposit secures/non-refundable/VAT exclusive-
 *  inclusive/not included/plus taxes residual. Local only.
 *  Builder recurrence — not QA sign-off. */
import { describe, expect, it } from "vitest";
import { evaluateClaimText, hasBlockedClaimPhrase } from "./extraction-quality-gate";
import {
  confirmedWebsiteDomain, identityWebsiteField,
  withIdentityWebsiteField,
} from "./brand-brain-wiring";
import { resolveTerminology } from "./terminology-resolver";
import {
  mediaSourceFromAttribution, mediaSourceFromPersistedRecord,
  mediaSourceFromRefs, normalizeMediaSource, resolveMediaSource,
} from "./media-source";

const claim = (value: string) =>
  evaluateClaimText(value, { fieldKey: "identity.description" });

describe("claims ranking-idiom class blocked (ee2c703 B)", () => {
  it.each([
    // Clinics / dental / aesthetics.
    "The go-to-choice for implants in Malta",
    "Go to choice for orthodontics in Mosta",
    "Your go-to for dental implants in Sliema",
    "A class of its own for aesthetics in Attard",
    "In a class of its own for skin treatments in Malta",
    "Peerless dental care in Mosta",
    "Head and shoulders above other clinics in Malta",
    "Head-and-shoulders above the rest for implants",
    "The obvious choice for implants in Malta",
    "The preferred choice for orthodontics in Mosta",
    "The name everyone trusts for dental care in Malta",
    "First port of call for implants in Sliema",
    "The gold standard in dental care in Malta",
    "A cut above other clinics in Attard",
    "At forefront of dental care in Malta",
    "Forefront of aesthetics in Sliema",
    // Hotels / experiences.
    "The go-to-choice for sea-view stays in Valletta",
    "In a class by itself for hospitality in Malta",
    "Peerless hospitality in Valletta",
    "The obvious choice for stays in Sliema",
    "First port for visitors to Valletta",
    "Gold-standard hospitality in Malta",
    "A cut above hotels in St Julian's",
    // Restaurants / cafés.
    "Go to choice for brunch in Gzira",
    "Class of their own for gelato in Sliema",
    "The name Malta trusts for pastizzi in Valletta",
    "Preferred pick for brunch in Attard",
    "Head-and-shoulders above cafes in Sliema",
    // Real estate.
    "The go-to-choice for lettings in Sliema",
    "Obvious choice for rentals in Malta",
    "First port of call for property in Attard",
    "The gold standard for lettings in Malta",
    // Salons / spas / fitness.
    "Go-to-choice for hair colour in Attard",
    "Peerless salon care in Birkirkara",
    "The name everyone trusts for colour in Malta",
    "A cut above salons in Hamrun",
    "Natural choice for fitness in Sliema",
    "Default choice for spa days in Valletta",
  ])("rejects: %s", (value) => {
    expect(hasBlockedClaimPhrase(value), value).toBe(true);
    expect(claim(value).verdict, value).toBe("reject");
    expect(claim(value).reasons, value).toContain("claim-superlative");
  });
});

describe("claims legit-title relief (ee2c703 B)", () => {
  it.each([
    "Meet our lead instructor Maria at our Sliema gym",
    "Our lead instructor runs morning classes in Attard",
    "Head instructor and lead trainer at our gym in Hamrun",
    "Lead therapist and senior stylist at our salon in Attard",
    "Our head chef cooks dinner in our Valletta restaurant",
    "Lead dentist and head hygienist at our clinic in Mosta",
    "Principal consultant at our agency in Sliema offers lettings advice",
    "Go to our salon in Attard for hair colour",
    "Go to our clinic in Mosta for dental implants",
    "Rooms at the forefront of the building in Valletta",
  ])("admits: %s", (value) => {
    expect(hasBlockedClaimPhrase(value), value).toBe(false);
    expect(claim(value).verdict,
      `${value} ${JSON.stringify(claim(value).reasons)}`).not.toBe("reject");
  });
  it("title relief does not launder a ranking idiom", () => {
    expect(hasBlockedClaimPhrase(
      "Our lead instructor runs the go-to-choice gym in Sliema")).toBe(true);
  });
});

describe("tenant-path apex deny + repair (ee2c703 B)", () => {
  it.each([
    "https://unknownplatform.com/u/pearldental",
    "https://unknownplatform.com/biz/pearldental",
    "https://somehost.example/business/pearldental",
    "https://directory.example/listing/pearldental",
    "https://marketplace.example/merchant/pearldental",
    "https://shopplatform.example/seller/pearldental",
    "https://creators.example/creator/pearldental",
    "https://unknownhost.example/~pearldental",
    "https://unknownhost.example/~/pearldental",
    "https://unknownhost.example/%7Epearldental",
    "https://unknownplatform.com/mt/biz/pearldental",
    "https://unknownplatform.com/en/listing/pearl-hotel",
    "https://pearldental.mt/u/pearldental",
    "https://pearldental.mt/business/pearldental",
  ])("never confirmed identity.website: %s", (value) => {
    expect(confirmedWebsiteDomain(value), value).toBeUndefined();
    expect(identityWebsiteField([], {
      websiteUrl: value, websiteConfirmed: true,
    }), value).toBeUndefined();
  });
  it.each([
    ["https://pearldental.mt/", "pearldental.mt"],
    ["https://pearldental.mt/book", "pearldental.mt"],
    ["https://pearldental.mt/business", "pearldental.mt"],
    ["https://prolets.mt/listings", "prolets.mt"],
    ["https://shop.pearldental.mt/", "shop.pearldental.mt"],
  ])("own page still confirms: %s", (value, expected) => {
    expect(confirmedWebsiteDomain(value), value).toBe(expected);
  });
  it("invalid tenant-path confirmed website is replaceable / stripped", () => {
    for (const bad of [
      "https://unknownplatform.com/u/pearldental",
      "https://somehost.example/business/pearldental",
      "https://unknownhost.example/~pearldental",
      "https://directory.example/listing/pearldental",
    ]) {
      const invalid = [{
        fieldKey: "identity.website", section: "identity",
        value: bad, state: "confirmed", version: 4,
      }];
      expect(withIdentityWebsiteField(invalid), bad).toEqual([]);
      const repaired = withIdentityWebsiteField(invalid, {
        websiteUrl: "https://pearldental.mt", websiteConfirmed: true,
      });
      expect(repaired, bad).toHaveLength(1);
      expect(repaired[0], bad).toMatchObject({
        fieldKey: "identity.website", value: "https://pearldental.mt",
        state: "confirmed",
      });
    }
  });
});

describe("GenAI model/provider/caption -> ai (ee2c703 B)", () => {
  it.each([
    "GPT-4o", "gpt-4o", "gpt-image-1", "GPT Image 1", "Gemini",
    "Google Gemini", "SDXL", "Stable Diffusion XL", "Copilot",
    "Microsoft Copilot", "Grok", "synthetic", "Synthetic image",
    "machine-generated", "Machine generated image",
    "generated via GPT-4o", "made using Gemini", "created by Grok",
  ])("structured source %s is ai", (source) => {
    expect(normalizeMediaSource(source), source).toBe("ai");
    expect(mediaSourceFromPersistedRecord({ source, kind: "image" }),
      source).toBe("ai");
    expect(resolveMediaSource({ mediaSource: source, hasMedia: true }),
      source).toEqual({ mediaSource: "ai" });
  });
  it.each([
    "GPT-4o", "gpt-image-1", "Gemini", "SDXL", "Copilot", "Grok",
    "synthetic", "machine-generated",
  ])("provider %s is ai, never owner/stock/none", (provider) => {
    expect(mediaSourceFromPersistedRecord({ provider, kind: "image" }),
      provider).toBe("ai");
    expect(mediaSourceFromPersistedRecord(
      { provider, source: "uploaded", kind: "image" }), provider).toBe("ai");
    expect(mediaSourceFromPersistedRecord(
      { provider, source: "stock", kind: "image" }), provider).toBe("ai");
    expect(mediaSourceFromRefs([
      { id: "a", kind: "image", provider },
      { id: "b", kind: "image", source: "uploaded" },
    ]), provider).toEqual({ mediaSource: "ai" });
  });
  it.each([
    "Generated via GPT-4o", "Made using Gemini", "Created by Grok",
    "Generated using SDXL", "Made via Copilot",
    "Image generated via gpt-image-1", "GPT-4o image",
    "Gemini-generated image", "Synthetic image",
    "Machine-generated image", "Machine generated",
    "Synthetic", "GPT-4o", "Gemini", "SDXL", "Copilot", "Grok",
    "Via Gemini", "This image was generated via GPT-4o",
  ])("caption/attribution label %s is ai", (label) => {
    expect(resolveMediaSource({
      caption: `Dental implants in Mosta\n${label}`, hasMedia: true,
    }), label).toEqual({ mediaSource: "ai" });
    expect(mediaSourceFromAttribution(label), label)
      .toEqual({ mediaSource: "ai" });
    expect(mediaSourceFromRefs(
      [{ id: "x", kind: "image" }], "stock", undefined,
      `Brunch in Gzira\n${label}`), label)
      .toEqual({ mediaSource: "ai" });
    expect(mediaSourceFromRefs(
      [{ id: "template-1", kind: "image", source: "template" }],
      "owner", undefined, `Brunch in Gzira\n${label}`), label)
      .toEqual({ mediaSource: "ai" });
  });
  it("negated synthetic/model mentions derive nothing", () => {
    expect(resolveMediaSource({
      caption: "We never use synthetic images here", hasMedia: true,
    })).toEqual({});
    expect(mediaSourceFromRefs(
      [{ id: "b", kind: "image", source: "uploaded", name: "Gemini talk.jpg" }],
    )).toEqual({ mediaSource: "owner" });
  });
});

describe("verbal price residual shapes (ee2c703 B)", () => {
  it.each([
    ["clinics", "Pearl Dental Clinic", "treatment tariff in Mosta"],
    ["clinics", "Pearl Dental Clinic", "cost on application for implants"],
    ["clinics", "Pearl Dental Clinic", "cost upon application in Mosta"],
    ["clinics", "Pearl Dental Clinic", "prices exclusive of VAT in Mosta"],
    ["clinics", "Pearl Dental Clinic", "fees VAT exclusive in Mosta"],
    ["hotels", "Palazzo Hotel", "room tariff in Valletta"],
    ["hotels", "Palazzo Hotel", "a deposit secures your booking in Valletta"],
    ["hotels", "Palazzo Hotel", "non-refundable rate in Valletta"],
    ["hotels", "Palazzo Hotel", "rates plus taxes in Valletta"],
    ["hotels", "Palazzo Hotel", "VAT not included in Valletta"],
    ["restaurants", "Luigi Osteria", "menu tariff in Sliema"],
    ["restaurants", "Luigi Osteria", "deposit secures your table in Valletta"],
    ["restaurants", "Luigi Osteria", "prices VAT inclusive in Sliema"],
    ["restaurants", "Luigi Osteria", "dinner plus tax in Valletta"],
    ["real-estate", "ProLets", "rentals cost on application in Sliema"],
    ["real-estate", "ProLets", "non refundable deposit in Sliema"],
    ["real-estate", "ProLets", "fees exclusive of tax in Attard"],
    ["salons-spas-fitness", "Hair Haven Salon", "colour tariff in Attard"],
    ["salons-spas-fitness", "Hair Haven Salon", "taxes not included in Attard"],
    ["salons-spas-fitness", "Hair Haven Salon", "deposit to secure your appointment in Attard"],
  ] as const)("price residual %s: %s", (sector, identity, evidence) => {
    const r = resolveTerminology({ sector, identity, evidence });
    expect(r.residuals.some((x) => x.field === "price"), evidence).toBe(true);
  });
  it.each([
    ["restaurants", "Luigi Osteria", "table for two in our Valletta restaurant"],
    ["hotels", "Palazzo Hotel", "breakfast served on the terrace in Valletta"],
    ["clinics", "Pearl Dental Clinic", "implants and orthodontics in Mosta"],
  ] as const)("no price residual %s: %s", (sector, identity, evidence) => {
    const r = resolveTerminology({ sector, identity, evidence });
    expect(r.residuals.some((x) => x.field === "price"), evidence).toBe(false);
  });
});
