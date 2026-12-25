/** Fixloop7 Slice B (QA de6323e Slice B FAIL): ranking idioms
 *  go-to choice / forefront / second-to-none blocked structural;
 *  false-block relief leading patients / warm-up / highest floor /
 *  lead dentist; shared-host DEFAULT DENY unknown platform/tenant
 *  shapes + repair invalid confirmed website; GenAI source
 *  variants/providers/captions -> ai structural; verbal price
 *  POA / price upon application / deposit / VAT / two-for-thirty /
 *  cover charge residual. Local only. Builder recurrence — not
 *  QA sign-off. */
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

describe("claims ranking idioms blocked (de6323e B)", () => {
  it.each([
    "The go-to choice for implants in Malta",
    "Go-to choice in Sliema for brunch",
    "Your go-to pick for hair colour in Attard",
    "The go-to name in hospitality in Valletta",
    "Go-to for orthodontics in Mosta",
    "Must-visit choice for pastizzi in Valletta",
    "At the forefront of dental care in Malta",
    "In the forefront of hospitality across Malta",
    "Forefront clinic in Mosta for implants",
    "At the forefront of aesthetics in Sliema",
    "Second to none for implants in Mosta",
    "Second-to-none salon in Attard for colour",
    "Second to no one for brunch in Gzira",
    "None better for sea-view stays in Valletta",
    "In a league of its own for lettings in Sliema",
    "Beyond compare for gelato in Sliema",
  ])("rejects: %s", (value) => {
    expect(hasBlockedClaimPhrase(value), value).toBe(true);
    expect(claim(value).verdict, value).toBe("reject");
    expect(claim(value).reasons, value).toContain("claim-superlative");
  });
});

describe("claims false-block relief (de6323e B)", () => {
  it.each([
    "Leading patients through orthodontic treatment in our Mosta clinic",
    "Leading patients in Malta through their treatment journey",
    "Leading clients through the lettings process in Sliema",
    "Leading warm-up exercises in our Sliema gym every morning",
    "Best warm-up routine before class at our Attard gym",
    "Top warm-up stretches at our gym in Hamrun",
    "Warm-up exercises before training in our gym in Birkirkara",
    "Highest floor suite with sea views in our Valletta hotel",
    "Rooms on the highest floor of our hotel in Valletta",
    "Top floor suite with sea views in our Valletta hotel",
    "Our lead dentist in Mosta offers dental implants",
    "Lead dentist at our clinic in Mosta offers orthodontics",
    "Meet our lead dentist Maria at our Sliema clinic",
    "Lead hygienist and lead therapist at our clinic in Attard",
  ])("admits: %s", (value) => {
    expect(hasBlockedClaimPhrase(value), value).toBe(false);
    expect(claim(value).verdict,
      `${value} ${JSON.stringify(claim(value).reasons)}`).not.toBe("reject");
  });
});

describe("website shared-host default-deny unknown shapes (de6323e B)", () => {
  it.each([
    // QA-named platforms, tenant in path.
    "https://mastodon.social/@pearldental",
    "https://mstdn.social/@pearldental",
    "https://bsky.app/profile/pearldental.bsky.social",
    "https://www.threads.com/@pearldental",
    "https://g.page/pearldental",
    "https://stan.store/pearldental",
    "https://gumroad.com/pearldental",
    "https://www.zomato.com/malta/pearl-restaurant",
    "https://glovoapp.com/mt/en/pearl-restaurant",
    "https://www.dropbox.com/s/abc123/clinic.jpg",
    "https://imgur.com/a/abc123",
    // QA-named platforms, tenant in subdomain.
    "https://pearldental.mastodon.social/",
    "https://pearldental.bsky.social/",
    "https://pearldental.business.site/",
    "https://pearldental.gumroad.com/",
    "https://pearldental.r2.dev/clinic.jpg",
    "https://abc123.r2.cloudflarestorage.com/clinic.jpg",
    "https://pearldental.b-cdn.net/clinic.jpg",
    // Unknown platform/tenant shapes: subdomain tenant is not a
    // proven registrable brand domain, whoever the platform is.
    "https://pearldental.unknownplatform.example/",
    "https://pearldental.somehosting.example/home",
    "https://pearl.tenantcloud.example/",
    "https://pearldental.unknownplatform.com/",
    // Handle / profile path shapes on any host.
    "https://unknownsocial.example/@pearldental",
    "https://unknownsocial.example/profile/pearldental",
    // Asset file is not a website.
    "https://pearldental.mt/clinic.jpg",
  ])("never confirmed identity.website: %s", (value) => {
    expect(confirmedWebsiteDomain(value), value).toBeUndefined();
    expect(identityWebsiteField([], {
      websiteUrl: value, websiteConfirmed: true,
    }), value).toBeUndefined();
  });

  it.each([
    ["https://www.PearlDental.mt/book", "pearldental.mt"],
    ["https://pearldental.mt./book", "pearldental.mt"],
    ["pearldental.mt.", "pearldental.mt"],
    ["https://pearldental.com.mt/", "pearldental.com.mt"],
    ["https://shop.pearldental.mt/", "shop.pearldental.mt"],
    ["https://book.pearldental.mt/", "book.pearldental.mt"],
    ["https://pearl-dental.co.uk/", "pearl-dental.co.uk"],
    ["https://pearldental.mt/", "pearldental.mt"],
    ["https://sliema.pearldental.mt/", "sliema.pearldental.mt"],
  ])("ownable registrable domain confirms: %s", (value, expected) => {
    expect(confirmedWebsiteDomain(value), value).toBe(expected);
  });

  it("invalid confirmed website (new platforms) is replaceable / stripped", () => {
    for (const bad of [
      "https://mastodon.social/@pearldental",
      "https://pearldental.bsky.social/",
      "https://g.page/pearldental",
      "https://pearldental.business.site/",
      "https://pearldental.gumroad.com/",
    ]) {
      const invalid = [{
        fieldKey: "identity.website", section: "identity",
        value: bad, state: "confirmed", version: 4,
      }];
      expect(withIdentityWebsiteField(invalid), bad).toEqual([]);
      const repaired = withIdentityWebsiteField(invalid, {
        websiteUrl: "https://pearldental.mt.", websiteConfirmed: true,
      });
      expect(repaired, bad).toHaveLength(1);
      expect(repaired[0], bad).toMatchObject({
        fieldKey: "identity.website", value: "https://pearldental.mt",
        state: "confirmed",
      });
    }
  });
});

describe("GenAI variants/providers/captions -> ai (de6323e B)", () => {
  it.each([
    "GenAI-generated", "genai generated", "generated with GenAI",
    "made with GenAI", "GenAI image", "AI-generated image",
    "OpenAI", "openai-generated", "Midjourney", "DALL-E", "dalle",
    "Firefly", "Adobe Firefly", "Stable Diffusion", "Ideogram",
    "generated by OpenAI", "created with Midjourney",
  ])("structured source %s is ai", (source) => {
    expect(normalizeMediaSource(source), source).toBe("ai");
    expect(mediaSourceFromPersistedRecord({ source, kind: "image" }),
      source).toBe("ai");
    expect(resolveMediaSource({ mediaSource: source, hasMedia: true }),
      source).toEqual({ mediaSource: "ai" });
  });

  it.each([
    "OpenAI", "Midjourney", "DALL-E", "Firefly", "Adobe Firefly",
    "Stable Diffusion", "Ideogram", "Flux", "Imagen", "GenAI",
  ])("provider %s is ai, never owner/stock/none", (provider) => {
    expect(mediaSourceFromPersistedRecord({ provider, kind: "image" }),
      provider).toBe("ai");
    // Provider authority beats a contradictory owner/stock source.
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
    "Made with GenAI", "GenAI-generated", "GenAI-generated image",
    "Created with Midjourney", "Made with OpenAI",
    "DALL-E generated image", "Generated with Firefly",
    "Generated by Adobe Firefly", "AI-generated with Midjourney",
    "Image generated by AI", "This image was generated by AI",
    "Midjourney", "OpenAI", "Adobe Firefly",
  ])("caption/attribution label %s is ai", (label) => {
    expect(resolveMediaSource({
      caption: `Dental implants in Mosta\n${label}`, hasMedia: true,
    }), label).toEqual({ mediaSource: "ai" });
    expect(mediaSourceFromAttribution(label), label)
      .toEqual({ mediaSource: "ai" });
    expect(mediaSourceFromRefs(
      [{ id: "x", kind: "image" }], undefined, undefined,
      `Dental implants in Mosta\n${label}`), label)
      .toEqual({ mediaSource: "ai" });
    // AI caption beats a stock/owner claim over unknown media.
    expect(mediaSourceFromRefs(
      [{ id: "x", kind: "image" }], "stock", undefined,
      `Brunch in Gzira\nSample imagery · Jane Doe\n${label}`), label)
      .toEqual({ mediaSource: "ai" });
    expect(mediaSourceFromRefs(
      [{ id: "template-1", kind: "image", source: "template" }],
      "owner", undefined, `Brunch in Gzira\n${label}`), label)
      .toEqual({ mediaSource: "ai" });
  });

  it("negated / sentence AI mentions derive nothing", () => {
    expect(resolveMediaSource({
      caption: "We never use AI-generated images here", hasMedia: true,
    })).toEqual({});
    expect(mediaSourceFromRefs(
      [{ id: "b", kind: "image", source: "uploaded", name: "GenAI talk.jpg" }],
    )).toEqual({ mediaSource: "owner" });
  });
});

describe("verbal price residual shapes (de6323e B)", () => {
  it.each([
    ["clinics", "Pearl Dental Clinic", "implants POA in Mosta"],
    ["clinics", "Pearl Dental Clinic", "implants price upon application in Mosta"],
    ["clinics", "Pearl Dental Clinic", "price on application for implants"],
    ["hotels", "Palazzo Hotel", "booking deposit required in Valletta"],
    ["hotels", "Palazzo Hotel", "rooms plus VAT in Valletta"],
    ["clinics", "Pearl Dental Clinic", "prices excluding VAT in Mosta"],
    ["clinics", "Pearl Dental Clinic", "treatment fees VAT included in Mosta"],
    ["restaurants", "Luigi Osteria", "two for thirty on cocktails in Sliema"],
    ["restaurants", "Luigi Osteria", "two-for-thirty cocktails on Fridays"],
    ["restaurants", "Luigi Osteria", "cover charge applies in Valletta"],
    ["restaurants", "Luigi Osteria", "dinner with a cover charge in Sliema"],
    ["real-estate", "ProLets", "rentals POA in Sliema"],
    ["salons-spas-fitness", "Hair Haven Salon", "colour price upon request in Attard"],
  ] as const)("price residual %s: %s", (sector, identity, evidence) => {
    const r = resolveTerminology({ sector, identity, evidence });
    expect(r.residuals.some((x) => x.field === "price"), evidence).toBe(true);
  });
  it.each([
    ["restaurants", "Luigi Osteria", "table for two in our Valletta restaurant"],
    ["restaurants", "Luigi Osteria", "dinner for twenty guests in Valletta"],
    ["clinics", "Pearl Dental Clinic", "only twenty minutes from Valletta by bus"],
    ["hotels", "Palazzo Hotel", "breakfast served on the terrace in Valletta"],
  ] as const)("no price residual %s: %s", (sector, identity, evidence) => {
    const r = resolveTerminology({ sector, identity, evidence });
    expect(r.residuals.some((x) => x.field === "price"), evidence).toBe(false);
  });
});
