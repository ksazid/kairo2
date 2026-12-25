/** Fixloop9 Slice B (QA 9f40ddd Slice B FAIL): claims
 *  separator variants (34/42 leaked) + synonyms first-call/
 *  of-choice/household/trusted/benchmark/cream/byword/
 *  second-to-none, legit sommelier/first-port relief; GenAI
 *  source/provider/caption Claude/Llama/Mistral/DeepSeek/
 *  Qwen/SD3.5/digitally-generated -> ai never owner; verbal
 *  price residual tariff/deposit/VAT/ask/call/refund/
 *  cancellation/upfront. Local only, builder recurrence —
 *  not QA sign-off, hybrid flag OFF. */
import { describe, expect, it } from "vitest";
import { evaluateClaimText, hasBlockedClaimPhrase } from "./extraction-quality-gate";
import { resolveTerminology } from "./terminology-resolver";
import {
  mediaSourceFromAttribution, mediaSourceFromPersistedRecord,
  mediaSourceFromRefs, normalizeMediaSource, resolveMediaSource,
} from "./media-source";

const claim = (value: string) =>
  evaluateClaimText(value, { fieldKey: "identity.description" });

describe("claims separator variants blocked (9f40ddd B)", () => {
  it.each([
    // Clinics / dental / aesthetics — every separator class.
    "The go_to_choice for implants in Malta",
    "The go/to/choice for implants in Malta",
    "go.to.choice for orthodontics in Mosta",
    "go·to·choice for dental care in Sliema",
    "go:to:choice for implants in Attard",
    "go|to|clinic in Mosta",
    "go—to—choice for implants",
    "goToChoice for implants in Malta",
    "gotochoice for implants in Malta",
    "top_rated clinic in Malta",
    "top/rated dentist in Mosta",
    "top.rated clinic in Sliema",
    "topRated clinic in Malta",
    "world_class dental care in Malta",
    "award_winning clinic in Attard",
    "first_choice dentist in Mosta",
    "gold_standard care in Malta",
    "head_and_shoulders above other clinics",
    "second_to_none dental care in Malta",
    "second/to/none for implants",
    "second.to.none for orthodontics",
    "must_visit clinic in Malta",
    "number_1 clinic in Malta",
    "five_star clinic in Mosta",
    "most_trusted dentist in Malta",
    "leader_in_Malta for dental care",
    "class_of_its_own for aesthetics",
    "cut_above other clinics in Attard",
    "name_everyone_trusts for implants",
    // Hotels / experiences.
    "bucket_list hotel in Valletta",
    "must.visit.restaurant in Sliema",
    "best_hotel in Valletta",
    "favourite_hotel in Malta",
    "first_in_Malta for hospitality",
    "five/stars hotel in Valletta",
    // Restaurants / cafés.
    "go_to_restaurant for brunch in Gzira",
    "top/cafe in Sliema",
    "award.winning gelateria in Valletta",
    // Real estate.
    "go_to_agency for lettings in Sliema",
    "top_brokerage in Malta",
    "number/one agency in Attard",
    // Salons / spas / fitness.
    "go_to_salon for hair colour in Attard",
    "best/gym in Sliema",
    "world.class spa in Valletta",
  ])("rejects: %s", (value) => {
    expect(hasBlockedClaimPhrase(value), value).toBe(true);
    expect(claim(value).verdict, value).toBe("reject");
  });
});

describe("claims ranking synonyms blocked (9f40ddd B)", () => {
  it.each([
    // Clinics.
    "First call for implants in Malta",
    "Your first-call for dental care in Mosta",
    "First-call clinic in Sliema",
    "The clinic of choice in Malta",
    "Dentist of choice in Mosta",
    "Of-choice clinic in Attard",
    "A household name in Malta dentistry",
    "Trusted clinic in Mosta",
    "Malta's trusted dentist in Sliema",
    "Trusted by locals for implants in Malta",
    "The benchmark for dental care in Malta",
    "Benchmark clinic in Mosta",
    "Sets the benchmark for orthodontics",
    "Cream of Malta clinics",
    "Cream of the crop for aesthetics in Attard",
    "Byword for quality dental care in Malta",
    "Second to none for implants in Sliema",
    // Hotels.
    "First call for sea-view stays in Valletta",
    "Hotel of choice in Valletta",
    "Household name for hospitality in Malta",
    "Trusted hotel in Sliema",
    "Benchmark for hospitality in Malta",
    "Cream of hotels in Valletta",
    "A byword for hospitality in Malta",
    // Restaurants.
    "Restaurant of choice in Valletta",
    "Household name for brunch in Gzira",
    "Trusted restaurant in Sliema",
    "Cream of restaurants in Valletta",
    "Byword for gelato in Sliema",
    // Real estate.
    "Agency of choice for lettings in Sliema",
    "Trusted agency in Attard",
    "Benchmark for lettings in Malta",
    "First call for rentals in Malta",
    // Salons / spas / fitness.
    "Salon of choice in Attard",
    "Trusted salon in Birkirkara",
    "Cream of the crop for hair colour in Hamrun",
    "Household name for fitness in Sliema",
    "Byword for spa days in Valletta",
  ])("rejects: %s", (value) => {
    expect(hasBlockedClaimPhrase(value), value).toBe(true);
    expect(claim(value).verdict, value).toBe("reject");
  });
});

describe("claims legit relief (9f40ddd B sommelier/first-port)", () => {
  it.each([
    // Sommelier / chef menu content + titles.
    "Meet our head sommelier Maria in Valletta",
    "Our lead sommelier pours wine in Valletta",
    "Master sommelier hosts tastings in Valletta",
    "Sommelier's choice wine pairing in Valletta",
    "Our sommelier's favourite wines in Valletta",
    "Sommelier's best wines in Valletta",
    "Chef's choice dishes in our Valletta restaurant",
    "Favourite local wines served in Valletta", // loop24: best+wines now blocks (superlative fact)
    "Choice of wines by our sommelier in Valletta",
    // Literal first port (maritime structure).
    "First port stop on the harbour cruise in Valletta",
    "Valletta is the first port of call on the cruise",
    "Our ferry's first port is Valletta",
    "First port on the route to Gozo",
    "First port stop for ferry passengers in Valletta",
    // Synonym-adjacent legit copy.
    "Cream teas served in Valletta",
    "Fresh cream cakes in Sliema",
    "Cream of mushroom soup in our Valletta restaurant",
    "Benchmark tasting menu in Valletta",
    "Trusted recipes from our kitchen in Sliema",
    "Household cleaning services in Attard",
    "First call bell for reception in Valletta",
    "Call first to book a table in Gzira",
    "Go to our salon in Attard for hair colour",
    "Go to the clinic in Mosta for your appointment",
    "Rooms at the forefront of the building in Valletta",
    "Top floor suite in Valletta",
    "Team leader runs morning classes in Attard",
    "Best enjoyed with coffee in our Sliema cafe",
    "Five-star anise in our Valletta kitchen",
    "Unit 1 clinic in Mosta",
    "Top-up cards available at reception in Sliema",
  ])("admits: %s", (value) => {
    expect(hasBlockedClaimPhrase(value), value).toBe(false);
    expect(claim(value).reasons, value).not.toContain("claim-superlative");
  });
  it("relief does not launder a ranking idiom", () => {
    expect(hasBlockedClaimPhrase(
      "First port of call for implants near the harbour in Sliema")).toBe(true);
    expect(hasBlockedClaimPhrase(
      "Our sommelier works at the go-to-choice restaurant in Valletta")).toBe(true);
    expect(hasBlockedClaimPhrase(
      "Best wine bar in Malta")).toBe(true);
  });
});

describe("GenAI model/provider -> ai never owner (9f40ddd B)", () => {
  it.each([
    "Claude", "Anthropic Claude", "Claude 3.5 Sonnet", "claude-3-5-sonnet",
    "Llama", "Meta Llama", "Llama 3.1", "llama-3", "Mistral", "Mistral AI",
    "Mixtral", "DeepSeek", "deepseek-v3", "Qwen", "Alibaba Qwen", "Qwen2.5",
    "SD3.5", "SD 3.5", "sd35", "Stable Diffusion 3.5",
    "digitally-generated", "digitally generated", "Digitally generated image",
    "computer-generated", "generated digitally", "Anthropic", "Meta AI",
    "generated with Claude", "made by Llama", "via Mistral",
    "created using DeepSeek", "Qwen-generated image", "SD3.5 image",
    "Claude image", "Nano Banana", "Imagen 4", "Flux Pro", "Gemma",
    "Seedream", "Amazon Nova", "Galaxy AI",
  ])("structured source/provider %s is ai", (source) => {
    expect(normalizeMediaSource(source), source).toBe("ai");
    expect(mediaSourceFromPersistedRecord({ source, kind: "image" }),
      source).toBe("ai");
    expect(mediaSourceFromPersistedRecord({ provider: source, kind: "image" }),
      source).toBe("ai");
    // Provider beats a contradictory uploaded/stock claim.
    expect(mediaSourceFromPersistedRecord(
      { provider: source, source: "uploaded", kind: "image" }), source).toBe("ai");
    expect(mediaSourceFromPersistedRecord(
      { provider: source, source: "stock", kind: "image" }), source).toBe("ai");
    expect(resolveMediaSource({ mediaSource: source, hasMedia: true }),
      source).toEqual({ mediaSource: "ai" });
    expect(mediaSourceFromRefs([
      { id: "a", kind: "image", provider: source },
      { id: "b", kind: "image", source: "uploaded" },
    ]), source).toEqual({ mediaSource: "ai" });
  });
  it("legit providers never become ai/owner by shape", () => {
    expect(mediaSourceFromPersistedRecord(
      { provider: "google-drive", kind: "image" })).toBe("owner");
    expect(mediaSourceFromPersistedRecord(
      { provider: "manual", source: "uploaded", kind: "image" })).toBe("owner");
    expect(mediaSourceFromPersistedRecord(
      { provider: "unsplash", source: "stock", kind: "image" })).toBe("stock");
    expect(mediaSourceFromPersistedRecord(
      { provider: "google", source: "uploaded", kind: "image" })).toBe("owner");
    expect(normalizeMediaSource("digital")).toBeUndefined();
    expect(normalizeMediaSource("computer")).toBeUndefined();
  });
});

describe("GenAI caption parity (9f40ddd B)", () => {
  it.each([
    "Generated with Claude", "Made by Llama", "Created via Mistral",
    "DeepSeek-generated image", "Qwen image", "SD3.5-generated",
    "Digitally generated image", "Digitally-generated",
    "Image generated by Claude", "This image was created with Llama",
    "Via DeepSeek", "Claude", "Llama 3 image", "Anthropic Claude image",
    "Meta AI image", "Generated digitally", "Digitally created image",
    "Computer-generated image", "AI-generated via Claude",
    "Rendered with Claude", "Produced via Imagen 4",
    "Visual created using Flux Pro", "Made with Nano Banana",
    "Claude 3.5 Sonnet image", "Source: Claude", "Provider: Llama",
    "Crafted on Mistral", "Artwork rendered through DeepSeek",
    "Qwen2.5 image", "Stable Diffusion 3.5 image",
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
  it("negated / person-credit mentions derive nothing", () => {
    expect(resolveMediaSource({
      caption: "We never use Claude images here", hasMedia: true,
    })).toEqual({});
    expect(resolveMediaSource({
      caption: "Brunch in Gzira\nPhoto by Jane Doe", hasMedia: true,
    })).toEqual({});
    expect(mediaSourceFromRefs(
      [{ id: "b", kind: "image", source: "uploaded", name: "Claude talk.jpg" }],
    )).toEqual({ mediaSource: "owner" });
  });
});

describe("verbal price residual shapes (9f40ddd B)", () => {
  it.each([
    // Clinics.
    ["clinics", "Pearl Dental Clinic", "treatment tariff varies by season in Mosta"],
    ["clinics", "Pearl Dental Clinic", "deposit payable on arrival in Mosta"],
    ["clinics", "Pearl Dental Clinic", "VAT charged at the standard rate in Mosta"],
    ["clinics", "Pearl Dental Clinic", "ask our team for prices in Mosta"],
    ["clinics", "Pearl Dental Clinic", "call reception for rates in Mosta"],
    ["clinics", "Pearl Dental Clinic", "no refunds on treatments in Mosta"],
    ["clinics", "Pearl Dental Clinic", "cancellation fee applies in Mosta"],
    ["clinics", "Pearl Dental Clinic", "pay upfront to secure your appointment in Mosta"],
    // Hotels.
    ["hotels", "Palazzo Hotel", "room tariff varies by season in Valletta"],
    ["hotels", "Palazzo Hotel", "security deposit held on arrival in Valletta"],
    ["hotels", "Palazzo Hotel", "plus VAT at the standard rate in Valletta"],
    ["hotels", "Palazzo Hotel", "call us for a quote in Valletta"],
    ["hotels", "Palazzo Hotel", "refund policy applies in Valletta"],
    ["hotels", "Palazzo Hotel", "cancellation charges may apply in Valletta"],
    ["hotels", "Palazzo Hotel", "upfront payment required in Valletta"],
    ["hotels", "Palazzo Hotel", "balance due on arrival in Valletta"],
    ["hotels", "Palazzo Hotel", "card pre-authorisation hold in Valletta"],
    ["hotels", "Palazzo Hotel", "city tax applies in Valletta"],
    // Restaurants.
    ["restaurants", "Luigi Osteria", "menu tariff varies by season in Sliema"],
    ["restaurants", "Luigi Osteria", "ask inside for prices in Valletta"],
    ["restaurants", "Luigi Osteria", "phone for rates in Sliema"],
    ["restaurants", "Luigi Osteria", "deposit to secure your table in Valletta"],
    ["restaurants", "Luigi Osteria", "service charge added in Valletta"],
    ["restaurants", "Luigi Osteria", "payment upfront in Sliema"],
    // Real estate.
    ["real-estate", "ProLets", "monthly rent negotiable in Sliema"],
    ["real-estate", "ProLets", "damage deposit in Sliema"],
    ["real-estate", "ProLets", "agency fee applies in Attard"],
    ["real-estate", "ProLets", "offers invited in Sliema"],
    ["real-estate", "ProLets", "rent per month in Attard"],
    ["real-estate", "ProLets", "ask us about rates in Sliema"],
    // Salons / spas / fitness.
    ["salons-spas-fitness", "Hair Haven Salon", "colour tariff varies by season in Attard"],
    ["salons-spas-fitness", "Hair Haven Salon", "paid in advance in Attard"],
    ["salons-spas-fitness", "Hair Haven Salon", "late cancellation fee in Attard"],
    ["salons-spas-fitness", "Hair Haven Salon", "ring for prices in Attard"],
    ["salons-spas-fitness", "Hair Haven Salon", "VAT at eighteen percent in Attard"],
    ["salons-spas-fitness", "Hair Haven Salon", "no-show fee applies in Attard"],
  ] as const)("price residual %s: %s", (sector, identity, evidence) => {
    const r = resolveTerminology({ sector, identity, evidence });
    expect(r.residuals.some((x) => x.field === "price"), evidence).toBe(true);
  });
  it.each([
    ["restaurants", "Luigi Osteria", "ask our sommelier for wine pairings in Valletta"],
    ["restaurants", "Luigi Osteria", "call us to book a table in Valletta"],
    ["hotels", "Palazzo Hotel", "advance booking recommended in Valletta"],
    ["hotels", "Palazzo Hotel", "breakfast served on the terrace in Valletta"],
    ["clinics", "Pearl Dental Clinic", "implants and orthodontics in Mosta"],
    ["real-estate", "ProLets", "lettings and rentals in Sliema"],
  ] as const)("no price residual %s: %s", (sector, identity, evidence) => {
    const r = resolveTerminology({ sector, identity, evidence });
    expect(r.residuals.some((x) => x.field === "price"), evidence).toBe(false);
  });
});
