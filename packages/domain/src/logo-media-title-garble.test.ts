import { describe, expect, it } from "vitest";
import { isLogoLikeMedia, isUsableMediaUrl, sentenceCasePhrase } from "./extraction-quality-gate";
import { rankMediaUrls, mediaRelevanceScore, decodePreviewMedia, encodePreviewMedia } from "./typed-fact";
import { pickOnboardingMedia, specificDrafts } from "./onboarding-rebuild";

/** Fresh 9ce0d50 Round 1: 4Strength Gym drafts used the brand
 *  logo as "Your photo" and title "Your guide to personal
 *  Training in Gzira". Held-out variants cover other sectors. */
describe("logo-as-media rejection", () => {
  it("rejects logo signals in URL, alt, dimensions and brand filename", () => {
    for (const bad of [
      "https://gym.example/wp-content/uploads/2024/logo.png",
      "https://gym.example/favicon-32x32.png",
      "https://gym.example/apple-touch-icon.png",
      "https://clinic.example/images/brandmark.svg",
      "https://hotel.example/assets/crest-300x300.png",
      "https://restaurant.example/uploads/wordmark-768x256.png".replace("768x256", "300x100"),
      "https://gym.example/uploads/4strength-gym.png",
      "https://gym.example/uploads/photo.jpg?w=150&h=150",
      "https://gym.example/uploads/emblem-500x500.png",
    ]) {
      const brand = bad.includes("4strength") ? "4Strength Gym" : "";
      expect(isLogoLikeMedia(bad, "", brand) || !isUsableMediaUrl(bad), bad).toBe(true);
    }
    expect(isLogoLikeMedia("https://gym.example/uploads/hero.jpg", "4Strength Gym logo")).toBe(true);
    expect(isLogoLikeMedia("https://gym.example/uploads/hero.jpg", "4Strength Gym", "4Strength Gym")).toBe(true);
    expect(isLogoLikeMedia("https://clinic.example/img/team.jpg", "Clinic logo")).toBe(true);
  });

  it("accepts real photos incl. held-out sectors", () => {
    for (const good of [
      "https://restaurant.example/uploads/menu-wine-table-1024x683.jpg",
      "https://estate.example/images/apartment-interior.jpg",
      "https://images.unsplash.com/photo-123?w=1080",
      "https://hotel.example/gallery/pool-terrace-1200x800.jpg",
      "https://clinic.example/photos/treatment-room.jpg",
    ]) expect(isUsableMediaUrl(good), good).toBe(true);
    expect(isLogoLikeMedia("https://gym.example/uploads/gym-floor.jpg", "Members training", "4Strength Gym")).toBe(false);
  });

  it("logo-only brand ranks empty so labelled stock fallback wins", () => {
    const ranked = rankMediaUrls(
      ["https://gym.example/uploads/4strength-gym.png", "https://gym.example/logo.png"],
      { pack: "fitness-coaching", brandName: "4Strength Gym" },
    );
    expect(ranked).toEqual([]);
    const media = pickOnboardingMedia("fitness-coaching",
      [{ url: "https://gym.example/uploads/4strength-gym.png", alt: "4Strength Gym" }],
      [{ url: "https://images.unsplash.com/photo-gym?w=1080", alt: "gym training class", attribution: "Unsplash" }],
      "4Strength Gym");
    expect(media.kind).toBe("stock");
    const media2 = pickOnboardingMedia("fitness-coaching",
      [{ url: "https://gym.example/logo.png", alt: "logo" }],
      [{ url: "https://images.unsplash.com/photo-gym?w=1080", alt: "gym training class", attribution: "Unsplash" }]);
    expect(media2.kind).toBe("stock");
    expect(media2.label).toContain("Sample imagery");
  });

  it("persisted logo selection does not survive decode", () => {
    const encoded = encodePreviewMedia([
      { id: "1", url: "https://gym.example/crest-300x300.png", attribution: "Your photo" },
      { id: "2", url: "https://images.unsplash.com/photo-gym?w=1080", attribution: "Unsplash" },
    ]);
    expect(decodePreviewMedia(encoded).map((a) => a.id)).toEqual(["2"]);
  });
});

describe("title casing garble", () => {
  it("sentence-cases offer phrases, preserves acronyms and towns", () => {
    expect(sentenceCasePhrase("Personal Training")).toBe("personal training");
    expect(sentenceCasePhrase("HIIT Classes")).toBe("HIIT classes");
    expect(sentenceCasePhrase("Dental Implants In Valletta")).toBe("dental implants in Valletta");
    expect(sentenceCasePhrase("Spa Days in Gzira")).toBe("spa days in Gzira");
    expect(sentenceCasePhrase("4Strength Coaching")).toBe("4Strength coaching");
    expect(sentenceCasePhrase("Aesthetic Treatments", ["Aura Aesthetics Malta"])).toBe("aesthetic treatments");
    // Fresh 525030c: brand words that are common sector words
    // must not pollute the keep-set ("Hair C Beauty" shipped
    // "Your guide to Hair and Beauty treatments").
    expect(sentenceCasePhrase("Hair and Beauty Treatments", ["Hair C Beauty", "Zejtun, Malta"]))
      .toBe("hair and beauty treatments");
    expect(sentenceCasePhrase("Dental Clinic Services", ["RH Dental Clinic"])).toBe("dental clinic services");
    expect(sentenceCasePhrase("Hotel Stays And Spa Days", ["Duke Boutique Hotel"])).toBe("hotel stays and spa days");
    expect(sentenceCasePhrase("Restaurant Dining", ["Aaron's Kitchen", "Valletta, Malta"])).toBe("restaurant dining");
    expect(sentenceCasePhrase("Fitness Training Classes", ["4Strength Gym"])).toBe("fitness training classes");
    // Distinctive brand words + proper nouns still keep casing.
    expect(sentenceCasePhrase("Aura Treatments In Valletta", ["Aura Aesthetics Malta"]))
      .toBe("Aura treatments in Valletta");
    expect(sentenceCasePhrase("Botox And Profhilo Treatments", ["Hair C Beauty"]))
      .toBe("Botox and Profhilo treatments");
  });

  it("specificDrafts guide title has no casing garble", () => {
    const facts = [
      { subject: "4Strength Gym", predicate: "sector", value: "fitness-coaching", source: "owner", status: "Confirmed" as const, version: 1 },
      { subject: "4Strength Gym", predicate: "offer", value: "Personal Training", source: "owner", status: "Confirmed" as const, version: 1 },
      { subject: "4Strength Gym", predicate: "location", value: "Gzira, Malta", source: "owner", status: "Confirmed" as const, version: 1 },
    ];
    const drafts = specificDrafts("4Strength Gym", facts as never, "Sample imagery");
    expect(drafts[2]?.headline).toBe("Your guide to personal training in Gzira");
    expect(drafts.map((d) => d.headline).join(" ")).not.toContain("personal Training");
  });
});

/** QA 37129be held-out repros + new variants. */
describe("QA held-out logo variants", () => {
  it("blocks stem variants, missing tokens, large/descriptive-alt logos", () => {
    const B = "4Strength Gym";
    for (const [url, alt, brand] of [
      ["https://gym.example/uploads/4strength-gym-v2.png", "4Strength Gym", B],
      ["https://gym.example/uploads/4strength-gym-malta.png", "", B],
      ["https://gym.example/uploads/4strength-gym-final.png", "Welcome to our gym", B],
      ["https://gym.example/uploads/malta-4strength-gym.png", "", B],
      ["https://hotel.example/uploads/watermark.png", "", ""],
      ["https://hotel.example/uploads/award-badge.png", "", ""],
      ["https://hotel.example/uploads/hero.jpg", "site-branding", ""],
      ["https://hotel.example/uploads/hero.jpg", "Our crest", ""],
      ["https://hotel.example/uploads/hero.png", "", ""],
      ["https://clinic.example/uploads/aura-aesthetics-1200x630.png", "", "Aura Aesthetics"],
      ["https://gym.example/uploads/photo.jpg", "4Strength Gym logo on white", B],
      ["https://restaurant.example/logos/dish.jpg", "", ""],
    ] as const) expect(isLogoLikeMedia(url, alt, brand), url).toBe(true);
  });

  it("relieves real-photo false-blocks", () => {
    for (const [url, alt, brand] of [
      ["https://restaurant.example/uploads/dish-800x800.png", "Signature dish", "La Pira"],
      ["https://hotel.example/uploads/iconic-harbour-view.jpg", "Iconic harbour view", "Santana Hotel"],
      ["https://restaurant.example/uploads/la-pira.jpg", "Dining room and terrace at sunset", "La Pira"],
      ["https://restaurant.example/uploads/dining-room.jpg", "La Pira", "La Pira"],
      ["https://estate.example/gallery/apartment-400x300.jpg", "Living room", "Arcus Estates"],
      ["https://estate.example/images/apartment.jpg?w=380", "Apartment interior", "Arcus Estates"],
      ["https://gym.example/uploads/4strength-gym-restaurant-dish.jpg", "", "4Strength Gym"],
      ["https://clinic.example/uploads/clinic-room-400x300.jpg", "", "Aura Aesthetics"],
    ] as const) {
      expect(isLogoLikeMedia(url, alt, brand), url).toBe(false);
      expect(isUsableMediaUrl(url), url).toBe(true);
    }
  });

  it("persistence drops brand-named and hero.png logos on decode/encode", () => {
    const raw = JSON.stringify([
      { id: "logo", url: "https://gym.example/uploads/4strength-gym-v2.png", attribution: "Your photo" },
      { id: "hero", url: "https://gym.example/uploads/hero.png", attribution: "Your photo" },
      { id: "photo", url: "https://gym.example/uploads/gym-floor.jpg", attribution: "Your photo" },
    ]);
    expect(decodePreviewMedia(raw, "4Strength Gym").map((a) => a.id)).toEqual(["photo"]);
    const encoded = encodePreviewMedia(JSON.parse(raw), 4000, "4Strength Gym");
    expect(decodePreviewMedia(encoded, "4Strength Gym").map((a) => a.id)).toEqual(["photo"]);
  });

  it("casing: proper nouns, Ta' Xbiex, all-caps common, acronyms", () => {
    expect(sentenceCasePhrase("Botox Treatments")).toBe("Botox treatments");
    expect(sentenceCasePhrase("Classes in Ta' Xbiex")).toBe("classes in Ta' Xbiex");
    expect(sentenceCasePhrase("YOGA CLASSES")).toBe("yoga classes");
    expect(sentenceCasePhrase("PRP Therapy And IV Drips")).toBe("PRP therapy and IV drips");
    expect(sentenceCasePhrase("HIIT Training")).toBe("HIIT training");
    expect(sentenceCasePhrase("Personal Training")).toBe("personal training");
  });
});

/** Re-QA 5ba19f7 narrow defects: sponsor/partner/mark leak,
 *  brand-stem + single generic word, iconic rank substring,
 *  crest token false-block. */
describe("re-QA 5ba19f7 soft mark signals", () => {
  it("blocks sponsor/partner/mark marks in stem, dir and alt", () => {
    const B = "4Strength Gym";
    for (const [url, alt, brand] of [
      ["https://gym.example/partners/sponsor-mark.png", "Our partners", B],
      ["/partners/sponsor-mark.png", "Our partners", B],
      ["https://gym.example/sponsors/acme.png", "", B],
      ["https://gym.example/partners/logo-wall.png", "Our partners", B],
      ["https://gym.example/uploads/sponsor-banner.png", "Sponsor", B],
      ["https://gym.example/uploads/partner-mark.jpg", "", B],
      ["https://gym.example/uploads/check-mark.png", "", B],
      ["https://hotel.example/uploads/crest.png", "", ""],
      ["https://hotel.example/uploads/crest-logo.png", "", ""],
      ["https://hotel.example/uploads/crest-pool.jpg", "", ""],
      ["https://gym.example/uploads/hero.jpg", "Our partners", B],
    ] as const) expect(isLogoLikeMedia(url, alt, brand), url).toBe(true);
    expect(rankMediaUrls(
      ["https://gym.example/partners/sponsor-mark.png", "https://gym.example/uploads/gym-floor.jpg"],
      { pack: "fitness-coaching", brandName: B },
    )).toEqual(["https://gym.example/uploads/gym-floor.jpg"]);
  });

  it("partners/sponsors gallery photos with photo evidence pass", () => {
    const B = "4Strength Gym";
    for (const [url, alt, brand] of [
      ["https://gym.example/partners/gym-interior-weights.jpg", "Partner gym interior", B],
      ["https://gym.example/partners/training.jpg", "Members training with coach", B],
      ["https://gym.example/sponsors/event-crowd.jpg", "Sponsor event crowd", B],
      ["https://gym.example/uploads/sponsor-banner-event-crowd.jpg", "", B],
      ["https://gym.example/partners/gym-floor-1600x900.jpg", "", B],
      ["https://hotel.example/uploads/crest-suite-interior.jpg", "", ""],
      ["https://hotel.example/uploads/crest-pool-1200x800.jpg", "", ""],
      ["https://hotel.example/uploads/landmark-harbour-view.jpg", "Landmark harbour view", ""],
    ] as const) {
      expect(isLogoLikeMedia(url, alt, brand), url).toBe(false);
      expect(isUsableMediaUrl(url), url).toBe(true);
    }
  });

  it("brand-led stem + single generic word needs stronger evidence", () => {
    const B = "4Strength Gym";
    expect(isLogoLikeMedia("https://gym.example/uploads/4strength-gym-studio.png", "", B)).toBe(true);
    expect(isLogoLikeMedia("https://gym.example/uploads/4strength-gym-studio.jpg", "4Strength Gym", B)).toBe(true);
    expect(isLogoLikeMedia("https://clinic.example/uploads/aura-clinic.png", "", "Aura Clinic")).toBe(true);
    // Stronger evidence passes: descriptive alt, dims, specific subject.
    expect(isLogoLikeMedia(
      "https://gym.example/uploads/4strength-gym-studio-interior-wide.jpg",
      "Studio interior with weights and members training", B)).toBe(false);
    expect(isLogoLikeMedia("https://gym.example/uploads/4strength-gym-studio.jpg", "Members training", B)).toBe(false);
    expect(isLogoLikeMedia("https://gym.example/uploads/4strength-gym-studio-1600x900.jpg", "", B)).toBe(false);
    expect(isLogoLikeMedia("https://gym.example/uploads/4strength-gym-dish.jpg", "", B)).toBe(false);
    expect(rankMediaUrls(
      ["https://gym.example/uploads/4strength-gym-studio.png"],
      { pack: "fitness-coaching", brandName: B },
    )).toEqual([]);
  });

  it("rank relevance uses word boundaries (iconic, discovery, classic)", () => {
    expect(mediaRelevanceScore("https://hotel.example/uploads/iconic-harbour-view.jpg", { pack: "hotels-experiences" })).toBeGreaterThanOrEqual(0);
    expect(mediaRelevanceScore("https://hotel.example/uploads/iconic-spa-pool.jpg", { pack: "hotels-experiences" })).toBeGreaterThanOrEqual(0);
    expect(mediaRelevanceScore("https://gym.example/uploads/icon.png")).toBe(-100);
    expect(mediaRelevanceScore("https://gym.example/uploads/logo-wall.jpg")).toBe(-100);
    expect(rankMediaUrls(
      ["https://hotel.example/uploads/iconic-harbour-view.jpg"],
      { pack: "hotels-experiences" },
    )).toEqual(["https://hotel.example/uploads/iconic-harbour-view.jpg"]);
    // discovery != cover, classic != class: no phantom score.
    expect(mediaRelevanceScore("https://gym.example/uploads/discovery.jpg")).toBe(0);
    expect(mediaRelevanceScore("https://gym.example/uploads/classic.jpg", { item: "Fitness class" })).toBe(0);
    expect(isUsableMediaUrl("https://restaurant.example/uploads/instagrammable-dish.jpg")).toBe(true);
    expect(isUsableMediaUrl("https://restaurant.example/uploads/instagram-logo.jpg")).toBe(false);
  });
});

/** Re-QA 256f861: marks/ plural dir + affiliate-banner leaks.
 *  Fix is systemic, not lexicon-chasing: derived singular/plural
 *  + directory forms for every mark token, affiliate/banner/
 *  advert/promo soft tokens, and admission inversion — media
 *  with no photo evidence never enters draft artwork. */
describe("re-QA 256f861 systemic admission", () => {
  it("blocks QA repros and plural/dir forms of every mark token", () => {
    const B = "4Strength Gym";
    for (const [url, alt, brand] of [
      ["https://gym.example/marks/acme.png", "Acme", B],
      ["/marks/acme.png", "Acme", B],
      ["https://gym.example/uploads/affiliate-banner.jpg", "Affiliate", B],
      ["https://gym.example/logos/dish.jpg", "", ""],
      ["https://gym.example/badges/award.png", "", ""],
      ["https://gym.example/icons/facebook.png", "", ""],
      ["https://hotel.example/crests/acme.png", "", ""],
      ["https://gym.example/sponsors/acme.png", "", B],
      ["https://gym.example/affiliates/acme.jpg", "", B],
      ["https://gym.example/banners/acme.jpg", "", B],
      ["https://gym.example/branding/acme.jpg", "", B],
      ["https://gym.example/identity/acme.png", "Acme", B],
      ["https://gym.example/press-kit/acme.png", "Acme", B],
      ["https://gym.example/uploads/partner-logos.png", "", B],
      ["https://gym.example/uploads/sponsor-badges.png", "", B],
      ["https://gym.example/uploads/promo-banner.jpg", "Promo", B],
      ["https://gym.example/uploads/advert.jpg", "Advert", B],
    ] as const) expect(isLogoLikeMedia(url, alt, brand), url).toBe(true);
    expect(rankMediaUrls(
      ["https://gym.example/marks/acme.png",
       "https://gym.example/uploads/affiliate-banner.jpg",
       "https://gym.example/uploads/gym-floor.jpg"],
      { pack: "fitness-coaching", brandName: B },
    )).toEqual(["https://gym.example/uploads/gym-floor.jpg"]);
  });

  it("admission inversion catches unknown mark names, no token needed", () => {
    for (const [url, alt] of [
      ["https://x.example/assets/zephyr.png", "Zephyr"],
      ["https://x.example/img/nova.jpg", ""],
      ["https://x.example/assets/quanta.png", "Quanta"],
      ["https://x.example/uploads/acme-corp.png", "Acme Corp"],
      ["https://x.example/uploads/zephyr-labs.jpg", "Zephyr Labs"],
      ["https://x.example/uploads/a3f9c1e2.jpg", ""],
      ["https://x.example/uploads/banner.jpg", "Welcome"],
      ["https://x.example/uploads/studio.jpg", "Our studio"],
      ["https://x.example/uploads/DSC_4021.jpg", ""],
      ["https://x.example/assets/zephyr.png", "Welcome to Zephyr"],
    ] as const) expect(isLogoLikeMedia(url, alt), url).toBe(true);
  });

  it("real photos prove themselves: content, descriptive alt, dims", () => {
    for (const [url, alt, brand] of [
      ["https://hotel.example/uploads/hero.jpg", "Pool terrace at sunset", ""],
      ["https://hotel.example/uploads/hero-1200x800.jpg", "", ""],
      ["https://gym.example/gallery/gallery-800x600.jpg", "", ""],
      ["https://hotel.example/uploads/pool.jpg", "", ""],
      ["https://hotel.example/uploads/mountain.jpg", "Mountain view", ""],
      ["https://images.unsplash.com/photo-123?w=1080", "", ""],
      ["https://gym.example/press-kit/pool-terrace.jpg", "", ""],
      ["https://gym.example/identity/gym-interior-weights.jpg", "Gym interior", "4Strength Gym"],
      ["https://gym.example/affiliates/event-crowd.jpg", "Affiliate event crowd", "4Strength Gym"],
      ["https://gym.example/uploads/affiliate-banner-event-crowd.jpg", "", "4Strength Gym"],
      ["https://gym.example/banners/gym-interior-weights.jpg", "", "4Strength Gym"],
      // QA false-block relief: descriptive alt credits gym+interior.
      ["https://gym.example/partners/gym-interior.jpg", "Partner gym interior", "4Strength Gym"],
      ["https://www.mdinaglass.example/images/vase.jpg", "Blue bubble vase", "Mdina Glass"],
    ] as const) {
      expect(isLogoLikeMedia(url, alt, brand), url).toBe(false);
      expect(isUsableMediaUrl(url), url).toBe(true);
    }
  });

  it("counted false-blocks fall to labelled stock, documented", () => {
    // Single-word / hash / camera filenames with no alt or dims:
    // blocked by inversion, fallback is labelled stock downstream.
    const falseBlocks = [
      "https://hotel.example/uploads/mountain.jpg",
      "https://hotel.example/uploads/IMG_4021.jpg",
    ].filter((u) => isLogoLikeMedia(u));
    expect(falseBlocks).toHaveLength(2);
    const media = pickOnboardingMedia("hotels-experiences",
      [{ url: "https://hotel.example/uploads/nova.jpg", alt: "" }],
      [{ url: "https://images.unsplash.com/photo-hotel?w=1080", alt: "hotel pool terrace", attribution: "Unsplash" }]);
    expect(media.kind).toBe("stock");
    expect(media.label).toContain("Sample imagery");
  });
});
