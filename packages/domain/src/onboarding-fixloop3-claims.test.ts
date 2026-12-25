/** Fixloop3 Slice C claims/artwork (QA e78a852 Slice B.6): 1st /
 *  top choice / star glyphs / Leader in Malta were admitted;
 *  cured salmon / Premier League / leading edge were false
 *  blocks. Artwork minFontSize undershot by the 2px step. */
import { describe, expect, it } from "vitest";
import { fitArtworkText } from "./artwork-fit";
import { evaluateClaimText, hasBlockedClaimPhrase } from "./extraction-quality-gate";

const claim = (value: string) =>
  evaluateClaimText(value, { fieldKey: "identity.description" });

describe("claim variants rejected (fixloop3)", () => {
  it.each([
    "1st choice for dental implants in Malta",
    "Malta's 1st dental clinic for implants",
    "Ranked 1st in Malta for property sales",
    "The 1st hotel in St Julian's with a rooftop pool",
    "Top choice for hair colour in Sliema",
    "Top pick for brunch in Valletta every weekend",
    "★★★★★ hotel with sea views in Sliema",
    "5★ dining in Valletta every evening",
    "⭐⭐⭐⭐⭐ rated spa in Mellieha for massages",
    "Leader in Malta for dental implants and orthodontics",
    "The leader in Gozo for property rentals and sales",
    "Leader for skin treatments in Malta since 2010",
    "Malta's leader in property sales and rentals",
    "First in Malta for laser hair removal treatments",
    "Ranked first for coffee and brunch in Valletta",
  ])("rejects: %s", (value) => {
    expect(hasBlockedClaimPhrase(value)).toBe(true);
    expect(claim(value).verdict).toBe("reject");
    expect(claim(value).reasons).toContain("claim-superlative");
  });
});

describe("legit copy preserved (fixloop3 false blocks cured)", () => {
  it.each([
    "Cured salmon with capers and lemon on sourdough",
    "House-cured salmon and cured wild salmon platters",
    "Salmon cured in-house with dill and citrus",
    "Premier League football shown live every weekend",
    "Watch Premier League matches with brunch in Valletta",
    "Leading edge technology for dental imaging in Birkirkara",
    "Leading-edge equipment for skin analysis in Attard",
    "Our studio is on the 1st floor in Sliema",
    "First visit and 1st consultation for new patients",
    "1st birthday cakes and communion cakes in Mosta",
    "Open from 1st September for autumn classes",
    "Our team leader in Birkirkara is Maria the stylist",
    "Cured meats and cheeses from local producers",
    "Our leading team of dentists in Birkirkara",
  ])("admits: %s", (value) => {
    expect(hasBlockedClaimPhrase(value)).toBe(false);
    expect(claim(value).verdict).not.toBe("reject");
  });
});

describe("artwork minFontSize floor (fixloop3)", () => {
  it.each([
    [{ width: 220, fontSize: 13, minFontSize: 10, maxLines: 1 },
      "The Very Long Brand Name Hotel And Spa Malta"],
    [{ width: 200, fontSize: 20, minFontSize: 15, maxLines: 1 },
      "Antidisestablishmentarianismhotelspa"],
    [{ width: 260, fontSize: 19, minFontSize: 14, maxLines: 2 },
      "Fresh pistachio croissants and single origin coffee every morning"],
    [{ width: 120, fontSize: 17, minFontSize: 12, maxLines: 1 },
      "Supercalifragilisticexpialidociousbrandname"],
  ])("never undershoots minFontSize: %o", (opts, text) => {
    const fit = fitArtworkText(text, opts);
    expect(fit.fontSize).toBeGreaterThanOrEqual(opts.minFontSize);
    expect(fit.fontSize).toBeLessThanOrEqual(opts.fontSize);
    expect(fit.lines).toBeLessThanOrEqual(opts.maxLines);
  });
});
