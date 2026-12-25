/** Fixloop4 Slice B claims (QA f9db1f9 B.3): №1 (U+2116),
 *  leader in <lowercase town>, most popular, Malta's favourite
 *  admitted; legit copy must still pass. */
import { describe, expect, it } from "vitest";
import { evaluateClaimText, hasBlockedClaimPhrase } from "./extraction-quality-gate";

const claim = (value: string) =>
  evaluateClaimText(value, { fieldKey: "identity.description" });

describe("claim variants rejected (fixloop4)", () => {
  it.each([
    "№1 clinic for dental implants in Malta",
    "№ 1 salon for hair colour in Sliema",
    "The №1 hotel in St Julian's with a rooftop pool",
    "Leader in sliema for dental implants and orthodontics",
    "leader in birkirkara for property rentals and sales",
    "Leader in zejtun for skin treatments and facials",
    "Leader in the town for coffee and brunch daily",
    "Most popular gym in Malta for strength training",
    "Malta's most popular cafe for brunch in Valletta",
    "the most trusted clinic in gozo for implants",
    "Malta's favourite cafe for brunch and coffee",
    "Gozo's favorite restaurant for seafood dinners",
    "A local favourite bakery in Mosta for pastizzi",
    "Everyone's favourite spa in Mellieha for massages",
    "Your favourite salon in Attard for hair colour",
  ])("rejects: %s", (value) => {
    expect(hasBlockedClaimPhrase(value)).toBe(true);
    expect(claim(value).verdict).toBe("reject");
    expect(claim(value).reasons).toContain("claim-superlative");
  });
});

describe("legit copy preserved (fixloop4)", () => {
  it.each([
    "Our favourite dishes include rabbit stew and bragioli",
    "Chef's favourite specials change every weekend in Valletta",
    "Most treatments take thirty minutes in our Sliema clinic",
    "Most of our clients book ahead for Saturday appointments",
    "Room №1 is our treatment room in Birkirkara clinic",
    "Our team leader in Birkirkara is Maria the stylist",
    "Leader in charge of reception is Maria in Sliema",
    "Group leader in Sliema meets walkers every Sunday morning",
    "Popular dishes include pastizzi and ftira in Mosta",
    "Cured salmon with capers and lemon on sourdough",
    "Premier League football shown live every weekend",
  ])("admits: %s", (value) => {
    expect(hasBlockedClaimPhrase(value)).toBe(false);
    expect(claim(value).verdict).not.toBe("reject");
  });
});
