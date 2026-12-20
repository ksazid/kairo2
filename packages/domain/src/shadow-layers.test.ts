import { describe, expect, it } from "vitest";
import { blockedFallbackSuggestion, cleanEvidenceText, locationFromStructured, parseStructuredEvidence, pickSectorMedia, straightCategorySuggestion, topLexiconOffer } from "./shadow-layers";
import { straightOfferSuggestion, straightSectorPack } from "./straight-path";

describe("shadow layers golden corpus", () => {
  it("structured-first: JSON-LD/OG/footer/sitemap evidence", () => {
    const ev = parseStructuredEvidence(`<html><head><title>Signature Dental | Sliema</title>
      <meta property="og:site_name" content="Signature Dental">
      <script type="application/ld+json">{"@type":"Dentist","name":"Signature Dental","telephone":"+356 2133 0000","address":{"streetAddress":"1 Triq Test","addressLocality":"Sliema","postalCode":"SLM 1000","addressCountry":"Malta"}}</script></head>
      <body><nav>Home Menu</nav><h2>Treatments</h2><p>curries</p><footer>Sliema, Malta SLM 1000</footer></body></html>`,
      "https://signaturedental.com.mt/", ["https://signaturedental.com.mt/treatments", "https://signaturedental.com.mt/blog/x"]);
    expect(ev.jsonLdTypes).toContain("Dentist");
    expect(locationFromStructured(ev)).toBe("Sliema, Malta");
    expect(ev.serviceUrls).toEqual(["https://signaturedental.com.mt/treatments"]);
    expect(cleanEvidenceText("<nav>junk</nav><p>Dental treatments</p>")).not.toContain("junk");
  });
  it("Signature category never Education, offer never curries/Treatments", () => {
    expect(straightCategorySuggestion("Signature Dental signaturedental.com.mt", "Education courses curries Treatments")).toBe("Dental clinic");
    expect(topLexiconOffer("Treatments curries", "clinics")).toBeUndefined();
    expect(straightOfferSuggestion("Treatments, curries", "clinics")).toBeUndefined();
  });
  it("Palazzo collections/gifting rejected, hotel offer lexicon only", () => {
    expect(straightSectorPack("Palazzo Consiglia palazzoconsiglia.com", "Luxury boutique hotel Valletta")).toBe("hotels-experiences");
    expect(topLexiconOffer("Collections: Our Collection, A glimpse, The Art of Gifting", "hotels-experiences")).toBeUndefined();
    expect(topLexiconOffer("Accommodation and breakfast in Valletta", "hotels-experiences")).toBe("Accommodation");
    expect(locationFromStructured({ address: "", footerText: "Valletta, Malta", bodyText: "" })).toBe("Valletta, Malta");
  });
  it("Noni/TONI blocked fallback usable manual, no auto-confirm", () => {
    const noni = blockedFallbackSuggestion("Noni", "https://noni.com.mt", "restaurant Valletta");
    expect(noni).toMatchObject({ blocked: true, label: "manual", sectorSuggestion: "hospitality", autoConfirmed: [] });
    expect(noni.offerSuggestion).toBeTruthy();
    const toni = blockedFallbackSuggestion("TONI&GUY Malta", "https://toniandguy.com.mt", "hair salon");
    expect(toni.sectorSuggestion).toBe("salons-spas");
    expect(toni.usableAfterOwnerTaps).toBe(3);
  });
  it("Zanzi garage listing rejected, residential sales offer", () => {
    expect(topLexiconOffer("Garage, Hamrun / Garage, Basement, Gozo", "real-estate")).toBeUndefined();
    expect(topLexiconOffer("Residential sales, Commercial sales", "real-estate")).toBe("Residential Sales");
    expect(straightOfferSuggestion("Garage, Hamrun, Basement, Gozo", "real-estate")).toBeUndefined();
  });
  it("previous sets: Make/Solana/Terrone/Sothebys/LeSalon/Juliani/QuickLets/SaintJames", () => {
    expect(straightCategorySuggestion("Make make.mt", "Laser Hair Removal Botox")).toBe("Aesthetic clinic");
    expect(blockedFallbackSuggestion("Solana Hotel", "https://solanahotel.com.mt").sectorSuggestion).toBe("hotels-experiences");
    expect(topLexiconOffer("Festive Menus Vouchers Events Back", "hospitality")).toBeUndefined();
    expect(topLexiconOffer("Residential sales Lettings Valuations", "real-estate")).toBe("Residential Sales");
    expect(straightCategorySuggestion("Le Salon lesalonmalta.com", "Westin Dragonara Resort")).toBe("Hair and beauty salon");
    expect(topLexiconOffer("Spa Rooms", "hotels-experiences")).toBeUndefined();
    expect(topLexiconOffer("Properties Available", "real-estate")).toBeUndefined();
    expect(topLexiconOffer("Saint James Clinic Sliema", "clinics")).toBeUndefined();
  });
  it("media pool: sector match or labelled placeholder, never wrong sector", () => {
    expect(pickSectorMedia([{ alt: "Woman at dental clinic" }], "hospitality").placeholder).toBe(true);
    expect(pickSectorMedia([{ alt: "Restaurant table plated food" }], "hospitality").placeholder).toBe(false);
    expect(pickSectorMedia([], "clinics").label).toContain("add your photo");
  });
  it("multi-location collapses to country", () => {
    expect(locationFromStructured({ address: "", footerText: "Offices Valletta Sliema Birkirkara Mosta Naxxar across Malta", bodyText: "" })).toBe("Malta");
  });
});
