import { describe, expect, it } from "vitest";
import { askCitedFacts, claimReceipt, factsFromBrandFields, queryCitedFacts } from "./cited-facts";

const fields = [
  { fieldKey: "identity.products-services", value: "Dental treatments", state: "confirmed", source: "https://stjuliansclinic.com", snippet: "Dental treatments" },
  { fieldKey: "identity.geography", value: "St Julians, Malta", state: "inferred", source: "domain", snippet: "stjuliansclinic" },
  { fieldKey: "identity.offers", value: "Guaranteed cure €50", state: "confirmed", source: "site", snippet: "guaranteed cure" },
];
describe("BrightKB cited-fact pattern integrated", () => {
  it("Suggested unretrievable until owner confirms, Blocked never", () => {
    const facts = factsFromBrandFields("St Julians Dental", fields);
    expect(facts.map((f) => f.status)).toEqual(["Confirmed", "Suggested", "Blocked"]);
    expect(queryCitedFacts(facts).map((f) => f.predicate)).toEqual(["identity.products-services"]);
  });
  it("deterministic same query same answer with receipts", () => {
    const facts = factsFromBrandFields("St Julians Dental", fields);
    expect(askCitedFacts("dental treatments", facts)).toEqual(askCitedFacts("dental treatments", facts));
    expect(askCitedFacts("dental treatments", facts).citations[0]).toContain("stjuliansclinic.com");
    expect(askCitedFacts("price €50", facts).answer).toContain("Unknown");
    expect(claimReceipt("guaranteed cure", facts).allowed).toBe(false);
  });
});
