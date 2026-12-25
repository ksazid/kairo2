/** Fixloop10 Slice B (QA 75a6f1d Slice B FAIL): claims
 *  barber/top-of-list/unbeatable/unparalleled/talk-of-town/
 *  name-on-lips ranking shapes + legit first-port/sommelier
 *  relief (separator 65/65 kept); GenAI Higgsfield/Wan/
 *  Kandinsky/Meta Imagine/Seedance/PixVerse/Vidu/CogVideoX/
 *  Mochi/LTX/SkyReels/ERNIE/Aurora/SD3 Medium + structural
 *  unknown provider + digitally rendered -> ai never owner,
 *  caption parity; verbal price commercial-term residual;
 *  duda.co tenant shared host rejected. Local only, builder
 *  recurrence — not QA sign-off, hybrid flag OFF. */
import { describe, expect, it } from "vitest";
import { confirmedWebsiteDomain, isSharedPlatformHost } from "./brand-brain-wiring";
import { evaluateClaimText, hasBlockedClaimPhrase } from "./extraction-quality-gate";
import {
  captionWithoutStockAttribution, mediaSourceFromAttribution,
  mediaSourceFromPersistedRecord, mediaSourceFromRefs,
  normalizeMediaSource, resolveMediaSource,
} from "./media-source";
import { resolveTerminology } from "./terminology-resolver";

const claim = (value: string) =>
  evaluateClaimText(value, { fieldKey: "identity.description" });

describe("claims ranking synonyms blocked (75a6f1d B)", () => {
  it.each([
    // Clinics / dental / aesthetics.
    "Top of the list for implants in Malta",
    "Top-of-list clinic in Mosta",
    "Topping the list for orthodontics in Malta",
    "Head of the list in Sliema dentistry",
    "Top of the pile for aesthetics in Attard",
    "Unbeatable dental care in Malta",
    "Unparalleled implant care in Mosta",
    "Unsurpassed orthodontics in Sliema",
    "Talk of the town for implants in Malta",
    "Name on everyone's lips in Malta dentistry",
    "On everyone's lips in Sliema",
    "Everyone is talking about our clinic in Mosta",
    // Hotels / experiences.
    "Top of the list for sea-view stays in Valletta",
    "Unparalleled hospitality in Valletta",
    "Unbeatable harbour views hotel in Valletta",
    "Talk of the town hotel in Valletta",
    "Toast of the town in Valletta",
    "Name on the lips of locals in Valletta",
    // Restaurants / cafés.
    "Tops the list for brunch in Gzira",
    "Unsurpassed gelato in Sliema",
    "The talk of Malta for brunch",
    "Much talked about restaurant in Valletta",
    "Top_of_the_list cafe in Sliema",
    "topofthelist restaurant in Valletta",
    // Real estate.
    "Top of the list for lettings in Sliema",
    "Unbeatable agency in Attard",
    "Talk of the town for rentals in Malta",
    "Name on everybody's lips in Sliema property",
    // Salons / spas / fitness — barber head in every idiom.
    "Barber of choice in Attard",
    "Trusted barber in Attard",
    "Go-to barber in Attard",
    "First-call barber in Attard",
    "Benchmark barber in Attard",
    "Cream of barbers in Attard",
    "Household name barber in Hamrun",
    "Top of the list salon in Birkirkara",
    "Unparalleled spa days in Valletta",
    "Talk of the town gym in Sliema",
  ])("rejects: %s", (value) => {
    expect(hasBlockedClaimPhrase(value), value).toBe(true);
    expect(claim(value).verdict, value).toBe("reject");
  });
});

describe("claims legit first-port/sommelier relief (75a6f1d B)", () => {
  it.each([
    "First port of call is Valletta on the cruise",
    "Our ship's first port of call is Valletta",
    "First port we visit is Valletta",
    "First port en route to Gozo is Valletta",
    "First port of the voyage is Valletta",
    "First port after leaving Naples is Valletta",
    "First port of call in Valletta harbour",
    "First port stop on the harbour cruise in Valletta",
    "Sommelier's top picks in Valletta",
    "Head sommelier's favourite wines in Valletta",
    "Resident sommelier hosts tastings in Valletta",
    "House sommelier pours wine in Valletta",
    "Best wines chosen by our sommelier in Valletta",
    "Top wines from our sommelier in Valletta",
    "Sommelier selection of wines in Valletta",
    "Sommelier-led tastings in Valletta",
    "Our sommelier recommends the house red in Valletta",
    "Top of the stairs suite in Valletta",
    "Lip balm treatments in our Attard salon",
    "Talk of the harbour tour in Valletta",
  ])("admits: %s", (value) => {
    expect(hasBlockedClaimPhrase(value), value).toBe(false);
    expect(claim(value).reasons, value).not.toContain("claim-superlative");
  });
  it("relief does not launder a ranking idiom", () => {
    expect(hasBlockedClaimPhrase(
      "First port of call for implants in Sliema")).toBe(true);
    expect(hasBlockedClaimPhrase("Best sommelier in Malta")).toBe(true);
    expect(hasBlockedClaimPhrase(
      "Our sommelier works at the talk of the town restaurant in Valletta"))
      .toBe(true);
  });
});

describe("GenAI provider -> ai never owner (75a6f1d B)", () => {
  it.each([
    "Higgsfield", "Higgsfield AI", "Wan", "Wan 2.1", "wan-2.2",
    "Kandinsky", "Kandinsky 3", "Meta Imagine", "Imagine",
    "Seedance", "PixVerse", "Vidu", "CogVideoX", "Mochi",
    "LTX", "LTX Video", "SkyReels", "ERNIE", "Ernie Bot",
    "Aurora", "SD3 Medium", "Stable Diffusion 3 Medium",
    "digitally rendered", "Digitally rendered image",
    "rendered digitally", "digitallyrendered",
    // Structural unknown provider.
    "generated with FooBar", "FooBar-generated", "created by FooBar",
    "rendered via Zynth", "Zynth rendered image", "Provider: Zynth",
    "FooBar AI", "generatedwithfoobar", "foobargenerated",
  ])("structured source/provider %s is ai", (source) => {
    expect(normalizeMediaSource(source), source).toBe("ai");
    expect(mediaSourceFromPersistedRecord({ source, kind: "image" }),
      source).toBe("ai");
    expect(mediaSourceFromPersistedRecord({ provider: source, kind: "image" }),
      source).toBe("ai");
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
  it("legit providers / handmade never become ai by shape", () => {
    expect(mediaSourceFromPersistedRecord(
      { provider: "google-drive", kind: "image" })).toBe("owner");
    expect(mediaSourceFromPersistedRecord(
      { provider: "manual", source: "uploaded", kind: "image" })).toBe("owner");
    expect(normalizeMediaSource("hand-made")).toBeUndefined();
    expect(normalizeMediaSource("user-generated")).toBeUndefined();
    expect(normalizeMediaSource("digital")).toBeUndefined();
  });
});

describe("GenAI caption parity (75a6f1d B)", () => {
  it.each([
    "Generated with Higgsfield", "Made with Wan", "Created via Kandinsky",
    "Meta Imagine image", "Seedance-generated", "PixVerse image",
    "Vidu-generated image", "CogVideoX image", "Mochi image",
    "LTX Video image", "SkyReels image", "ERNIE image", "Aurora image",
    "SD3 Medium image", "Stable Diffusion 3 Medium image",
    "Digitally rendered image", "Rendered digitally",
    // Structural unknown provider.
    "Generated with Zynth", "Zynth-generated image", "Created by Zynth",
    "Image rendered by Zynth", "Provider: Zynth", "Via Zynth",
    "FooBar AI image", "Visual generated using Zynth",
    "This image was created by Zynth",
  ])("caption/attribution label %s is ai and stripped", (label) => {
    expect(resolveMediaSource({
      caption: `Dental implants in Mosta\n${label}`, hasMedia: true,
    }), label).toEqual({ mediaSource: "ai" });
    expect(mediaSourceFromAttribution(label), label)
      .toEqual({ mediaSource: "ai" });
    expect(mediaSourceFromRefs(
      [{ id: "x", kind: "image" }], "stock", undefined,
      `Brunch in Gzira\n${label}`), label)
      .toEqual({ mediaSource: "ai" });
    expect(captionWithoutStockAttribution(`Brunch in Gzira\n${label}`),
      label).toBe("Brunch in Gzira");
  });
  it("negated / person-credit mentions derive nothing", () => {
    expect(resolveMediaSource({
      caption: "We never use Higgsfield images here", hasMedia: true,
    })).toEqual({});
    expect(resolveMediaSource({
      caption: "Brunch in Gzira\nPhoto by Jane Doe", hasMedia: true,
    })).toEqual({});
    expect(resolveMediaSource({
      caption: "Brunch in Gzira\nMade by Maria", hasMedia: true,
    })).toEqual({});
    expect(mediaSourceFromRefs(
      [{ id: "b", kind: "image", source: "uploaded", name: "Aurora talk.jpg" }],
    )).toEqual({ mediaSource: "owner" });
  });
});

describe("verbal price commercial residual (75a6f1d B)", () => {
  it.each([
    ["clinics", "Pearl Dental Clinic", "seasonal pricing in Mosta"],
    ["clinics", "Pearl Dental Clinic", "pricing varies by treatment in Mosta"],
    ["clinics", "Pearl Dental Clinic", "treatment costs depend on the case in Mosta"],
    ["clinics", "Pearl Dental Clinic", "enquire for our latest rates in Mosta"],
    ["clinics", "Pearl Dental Clinic", "student discount available in Mosta"],
    ["clinics", "Pearl Dental Clinic", "pay monthly for implants in Mosta"],
    ["clinics", "Pearl Dental Clinic", "monthly payments available in Mosta"],
    ["hotels", "Palazzo Hotel", "additional charges may apply in Valletta"],
    ["hotels", "Palazzo Hotel", "single supplement applies in Valletta"],
    ["hotels", "Palazzo Hotel", "extras charged separately in Valletta"],
    ["hotels", "Palazzo Hotel", "minimum charge applies in Valletta"],
    ["restaurants", "Luigi Osteria", "happy hour in Valletta"],
    ["restaurants", "Luigi Osteria", "early bird deal in Valletta"],
    ["restaurants", "Luigi Osteria", "group discounts in Valletta"],
    ["restaurants", "Luigi Osteria", "price per person in Valletta"],
    ["real-estate", "ProLets", "commission applies in Sliema"],
    ["real-estate", "ProLets", "utilities excluded in Sliema"],
    ["real-estate", "ProLets", "bills excluded in Sliema"],
    ["real-estate", "ProLets", "maintenance fee in Sliema"],
    ["real-estate", "ProLets", "ground rent payable in Sliema"],
    ["salons-spas-fitness", "Hair Haven Salon", "joining fee in Attard"],
    ["salons-spas-fitness", "Hair Haven Salon", "monthly membership in Attard"],
    ["salons-spas-fitness", "Hair Haven Salon", "loyalty discount in Attard"],
    ["salons-spas-fitness", "Hair Haven Salon", "get a quote in Attard"],
  ] as const)("price residual %s: %s", (sector, identity, evidence) => {
    const r = resolveTerminology({ sector, identity, evidence });
    expect(r.residuals.some((x) => x.field === "price"), evidence).toBe(true);
  });
  it.each([
    ["restaurants", "Luigi Osteria", "ask our sommelier for wine pairings in Valletta"],
    ["restaurants", "Luigi Osteria", "call us to book a table in Valletta"],
    ["hotels", "Palazzo Hotel", "advance booking recommended in Valletta"],
    ["clinics", "Pearl Dental Clinic", "implants and orthodontics in Mosta"],
    ["salons-spas-fitness", "Hair Haven Salon", "hair colour and styling in Attard"],
  ] as const)("no price residual %s: %s", (sector, identity, evidence) => {
    const r = resolveTerminology({ sector, identity, evidence });
    expect(r.residuals.some((x) => x.field === "price"), evidence).toBe(false);
  });
});

describe("website shared tenant host (75a6f1d B duda.co)", () => {
  it.each([
    "https://pearl.duda.co", "https://www.duda.co/pearl",
    "https://duda.co", "https://pearl.duda.com",
    "https://pearl.jimdofree.com", "https://pearl.site123.me",
    "https://pearl.webador.com", "https://pearl.mozello.com",
    "https://pearl.ucraft.net", "https://pearl.cargo.site",
  ])("rejects shared tenant host %s", (value) => {
    expect(confirmedWebsiteDomain(value), value).toBeUndefined();
  });
  it("own registrable domain still confirms", () => {
    expect(confirmedWebsiteDomain("https://pearldental.mt"))
      .toBe("pearldental.mt");
    expect(confirmedWebsiteDomain("https://pearldental.co"))
      .toBe("pearldental.co");
    expect(confirmedWebsiteDomain("https://shop.pearldental.mt"))
      .toBe("shop.pearldental.mt");
    expect(isSharedPlatformHost("duda.co")).toBe(true);
    expect(isSharedPlatformHost("pearldental.co")).toBe(false);
  });
});
