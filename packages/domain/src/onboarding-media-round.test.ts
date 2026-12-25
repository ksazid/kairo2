import { describe, expect, it } from "vitest";
import { conflictingTown, unsafeOfferText } from "./brand-brain-wiring";
import { rankMediaUrls, decodePreviewMedia } from "./typed-fact";

describe("fresh onboarding regression", () => {
  it("discards social buttons and proxy placeholders on reload", () => {
    const urls = ["Facebook.png", "instagram-white.jpg", "IG_2.png", "img?src=placeholder.jpg", "terrace.jpg"].map(name=>"https://example.com/"+name);
    expect(rankMediaUrls(urls)).toEqual(urls.slice(-1));
    expect(decodePreviewMedia(JSON.stringify(urls.map(url=>({url,attribution:"Your photo"})))).map(a=>a.url)).toEqual(urls.slice(-1));
  });
  it("withholds cross-trade and fragment offers", () => {
    expect(unsafeOfferText("Giannini, Gioielleria", "hospitality")).toBe(true);
    expect(unsafeOfferText("Massage … View details", "salons-spas")).toBe(true);
    expect(unsafeOfferText("Initial consultation — EUR 50.00 (source channel: website; observed 2026-12-21; https://apex.example.mt/pricing)", "clinics")).toBe(false);
    expect(unsafeOfferText("Fresh pasta", "hospitality")).toBe(false);
  });
  it("asks on conflicting address and Places towns", () => {
    const geo={fieldKey:"identity.geography",state:"inferred",value:"Birkirkara, Malta"};
    expect(conflictingTown([geo],geo.value)).toBe(false);
    // Fix-loop6 A.3: a quote never conflicts/nullifies a town;
    // only explicit identity.address / Places fields do.
    expect(conflictingTown([{...geo,evidenceQuote:"Studio address, Balzan, Malta"}],geo.value)).toBe(false);
    expect(conflictingTown([geo,{fieldKey:"identity.address",state:"inferred",value:"Studio address, Balzan, Malta"}],geo.value)).toBe(true);
    expect(conflictingTown([geo,{...geo,fieldKey:"identity.places-fallback",value:"suggested|live|attempted|Balzan|99"}],geo.value)).toBe(true);
  });
});
