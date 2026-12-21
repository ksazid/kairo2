import { describe, expect, it } from "vitest";
import {
  alternateFetchPaths, chainLockedLocation, classifySuggestion, isBotShell,
  isJunkTerminology, locationFromDomain, offerPricesStatus, parseOfferPrices,
  sectorMediaQueries, straightAudienceSuggestion, withWorkspaceRetry,
} from "./final-fix";
import { straightMediaAllowed } from "./straight-path";

describe("final fix golden: latest 8b1ef24 brands", () => {
  it("blocked bot-shell detected, real content passes", () => {
    expect(isBotShell("<html>Just a moment... verify you are human</html>", 403)).toBe(true);
    expect(isBotShell(`<main>${"Dental clinic Malta ".repeat(100)}</main>`)).toBe(false);
    expect(isBotShell("<html><body></body></html>")).toBe(true);
  });
  it("alternate fetch: sitemap/contact same-host only", () => {
    const paths = alternateFetchPaths("https://stjuliansclinic.com",
      ["https://stjuliansclinic.com/contact", "https://evil.example/contact"]);
    expect(paths).toContain("https://stjuliansclinic.com/contact");
    expect(paths).toContain("https://stjuliansclinic.com/sitemap.xml");
    expect(paths.some((p) => p.includes("evil"))).toBe(false);
  });
  it("St Julians Dental location from domain, ION Harbour never guessed", () => {
    expect(locationFromDomain("https://stjuliansclinic.com")).toBe("St Julians, Malta");
    expect(locationFromDomain("https://ionharbour.com")).toBeUndefined();
  });
  it("db San Antonio chain lock Qawra, sister junk rejected, family audience", () => {
    expect(chainLockedLocation("db San Antonio",
      "https://www.dbhotelsresorts.com/en/hotels/db-san-antonio",
      "Qawra St Julian's Mellieha JANUARY SALES db SEABANK")).toBe("Qawra, Malta");
    expect(isJunkTerminology("JANUARY SALES")).toBe(true);
    expect(isJunkTerminology("db SEABANK")).toBe(true);
    expect(straightAudienceSuggestion("hotels-experiences", "large resort family spa")).toBe("Families visiting Malta");
    expect(straightAudienceSuggestion("hotels-experiences", "boutique palazzo luxury suites")).toBe("Couples and leisure travellers");
  });
  it("Property Masters listing price isolated, €365 truncation rejected, offer unblocks on service", () => {
    const prices = parseOfferPrices("House Gharb €365,000 bedroom; note 365000", "website", "2026-12-21");
    expect(prices[0]?.listing).toBe(true);
    expect(parseOfferPrices("€365 vs 365000 house", "website", "2026-12-21")).toEqual([]);
    const s = offerPricesStatus("Residential Sales Property Management Lettings", "real-estate", "website", "2026-12-21");
    expect(s.blocked).toBe(false);
  });
  it("StyleX offer unblocks, junk terminology rejected, evidenced fields clean not manual", () => {
    expect(offerPricesStatus("Haircuts Blowouts Colouring Styling Bridal hair styling", "salons-spas").blocked).toBe(false);
    expect(isJunkTerminology("Price list")).toBe(true);
    expect(classifySuggestion("identity.products-services", "Hair styling", "Hair styling colour")).toBe("clean");
    expect(classifySuggestion("content.terminology", "Gallery", "Gallery")).toBe("junk");
    expect(classifySuggestion("voice.tone", "centred on medical", "")).toBe("junk");
  });
  it("offer honest Blocked only with no evidence", () => {
    expect(offerPricesStatus("Welcome collections gifting", "hotels-experiences").blocked).toBe(true);
    expect(offerPricesStatus("Dental treatments €50", "clinics", "website", "2026-12-21").label).toContain("EUR 50");
  });
  it("media pool 5 sectors positively alt-match", () => {
    for (const pack of ["clinics", "hotels-experiences", "hospitality", "real-estate", "salons-spas"]) {
      const qs = sectorMediaQueries(pack);
      expect(qs.length).toBeGreaterThan(0);
      expect(qs.some((q) => straightMediaAllowed(pack, q))).toBe(true);
    }
    expect(straightMediaAllowed("hospitality", "woman smiling dental clinic")).toBe(false);
  });
  it("workspace retry recovers intermittent unavailable", async () => {
    let n = 0;
    const out = await withWorkspaceRetry(async () => {
      if (++n < 3) throw new Error("Workspace unavailable 502");
      return "ok";
    }, { sleep: async () => undefined });
    expect(out).toBe("ok");
    await expect(withWorkspaceRetry(async () => { throw new Error("validation"); },
      { sleep: async () => undefined })).rejects.toThrow("validation");
  });
});

describe("gaps2: explicit prices + audience junk", () => {
  it("€/EUR prices either order, decimal comma, deduped, provenance kept", () => {
    const prices = parseOfferPrices(
      "Fish platter €65, set menu EUR 34.90, lunch €32,50, consultation 50 EUR, again €65",
      "website", "2026-12-21");
    expect(prices.map((p) => p.amount)).toEqual([65, 34.9, 32.5, 50]);
    expect(prices.every((p) => p.currency === "EUR" && p.channel === "website"
      && p.observedDate === "2026-12-21" && !p.listing)).toBe(true);
  });
  it("audience verb-phrase junk rejected", async () => {
    const { isScrapedAudienceJunk } = await import("./final-fix");
    expect(isScrapedAudienceJunk("People cooking for property viewings")).toBe(true);
    expect(isScrapedAudienceJunk("Buyers and sellers")).toBe(false);
  });
});
