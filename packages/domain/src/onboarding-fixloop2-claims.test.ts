/** Fixloop2 claims (QA dbeeafe Slice B.7): variants #1 / N°1 /
 *  number-one / award-winner / pain-free / clinically-proven /
 *  five-star / market leader and typos (recieve class) are
 *  rejected to residual; cured meats / leading team preserved. */
import { describe, expect, it } from "vitest";
import { evaluateClaimText, hasBlockedClaimPhrase } from "./extraction-quality-gate";

const claim = (value: string) =>
  evaluateClaimText(value, { fieldKey: "identity.description" });

describe("claim variants rejected", () => {
  it.each([
    "#1 dental clinic in Malta for implants",
    "Malta's #1 cafe for coffee and brunch",
    "N°1 hotel in St Julian's with sea views",
    "Nº1 salon in Sliema for hair colour",
    "Number-one restaurant in Valletta for Maltese food",
    "Number one choice for property in Malta",
    "Award-winner restaurant serving local dishes",
    "Award winner spa in Mellieha for massages",
    "Pain-free dental implants in Birkirkara",
    "Pain free laser hair removal in Attard",
    "Clinically-proven skin treatments for all ages",
    "Clinically proven whitening in one visit",
    "Five-star hotel with rooftop pool in Sliema",
    "5-star dining in Valletta every evening",
    "Market leader in property sales across Malta",
    "Market-leading agency for rentals in Gozo",
    "Industry leader for dental care in Malta",
  ])("rejects: %s", (value) => {
    expect(hasBlockedClaimPhrase(value)).toBe(true);
    expect(claim(value).verdict).toBe("reject");
    expect(claim(value).reasons).toContain("claim-superlative");
  });

  it.each([
    "Guests recieve a warm welcome every morning",
    "Recieve our seasonal menu at the door",
    "Seperate dining rooms for groups and families",
    "The festival occured last summer in our village",
    "Accomodation with sea views and breakfast",
    "A restaraunt serving Maltese dishes daily",
    "Book an apointment for whitening today",
    "Proffessional hair styling and colour in Mosta",
  ])("rejects typo: %s", (value) => {
    expect(claim(value).verdict).toBe("reject");
    expect(claim(value).reasons).toContain("claim-garble");
  });
});

describe("legit copy preserved (false blocks cured)", () => {
  it.each([
    "Cured meats and cheeses from local producers",
    "Cured meat platter with local cheese and bread",
    "Our leading team of dentists in Birkirkara",
    "Leading team of chefs serving dinner nightly",
    "Leading the team is our head chef Maria",
    "Five-star anise and spices in our kitchen",
    "Room number one has sea views and a terrace",
    "Unit #1 in Sliema with parking and lift",
    "Best enjoyed chilled with fresh seafood",
    "Dental implants and orthodontics in Birkirkara",
    "Guests receive a warm welcome every morning",
    "Separate dining rooms for groups and families",
  ])("admits: %s", (value) => {
    expect(hasBlockedClaimPhrase(value)).toBe(false);
    expect(claim(value).verdict).not.toBe("reject");
  });
});
