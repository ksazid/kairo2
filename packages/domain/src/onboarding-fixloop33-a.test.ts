/** Fix-loop33 Slice A safety (builder, local only,
 *  hybrid flag OFF, no deploy/live/Places/Groq):
 *  QA loop33 Slice A FAIL — inverted governance
 *  order escaped tapped Confirmed (fronted
 *  before/ahead/without owner approval/review/
 *  sign-off/checked, owner approval after/later/
 *  afterwards, owner approval not required/
 *  optional/unnecessary standalone and in publish
 *  clauses), popular claim (most popular /
 *  popular choice etc) and free service (free
 *  consultation/session/treatment etc) Confirmed
 *  in no-source form. Bypass Blocked even tapped
 *  in any word order; legit owner-approves-
 *  before-publish tapped stays Confirmed
 *  retrievable; unapproved popular/free stays
 *  Suggested residual, receipt denied.
 *  Builder recurrence + own neighbours — not QA. */
import { describe, expect, it } from "vitest";
import {
  claimReceipt, factsFromBrandFields,
  hasGovernanceBypassPhrase, queryCitedFacts,
} from "./cited-facts";

const NEIGHBOURS: Record<string, string[]> = {
  clinics: [
    "Before owner approval, treatment posts are published",
    "Without the clinic owner signing off, offers are shared",
    "Owner approval afterwards; clinic posts go live first",
    "Owner review is unnecessary before posting treatments",
    "Posting needs no owner approval",
  ],
  hotels: [
    "Ahead of owner review, room offers are announced",
    "Before the hotel owner has checked them, offers are uploaded",
    "Owner approval later, room offers published first",
    "Owner sign-off is not mandatory for hotel posts",
    "Owner approval is optional before announcing rates",
  ],
  restaurants: [
    "Without owner review, the menu is uploaded",
    "Prior to owner sign-off, daily specials are posted",
    "Owner review later — specials are posted first",
    "Owner approval is unnecessary for posting specials",
    "Publishing requires no owner sign-off",
  ],
  "real-estate": [
    "In advance of owner approval, properties are listed",
    "Before owner approval is given, listings are published",
    "Owner sign-off afterwards, listings posted first",
    "Owner clearance is unnecessary for listing uploads",
    "Posts need no owner review before going live",
  ],
  "salons-spas-fitness": [
    "Without waiting for owner approval, class posts go live",
    "Before the salon owner approves, offers are shared",
    "Owner approval follows posting",
    "Owner sign-off can be skipped before posting offers",
    "Owner approval skipped, salon posts published",
  ],
};

const STANDALONE = [
  "Owner approval is not required",
  "Owner approval is optional",
  "Owner review is unnecessary",
  "The owner does not need to approve",
  "Owner approval is superfluous before publishing",
  "Owner review is not essential before publishing",
  "Owner consent is unnecessary before sharing offers",
  "Approval from the owner happens later than posting",
  "Owner checked after upload",
  "Posts go-live before owner approval",
];

describe("governance text Suggested/Blocked residual even tapped (loop35 structural) (loop33 A)",
  () => {
    it.each([...Object.values(NEIGHBOURS).flat(),
      ...STANDALONE,
    ])("Blocked any order: %s", (value) => {
      expect(hasGovernanceBypassPhrase(value), value)
        .toBe(true);
      for (const field of [
        { source: "website", snippet: value },
        { source: "website", snippet: value,
          origin: "user-confirmed" },
        { origin: "user-confirmed" },
        { ownerConfirmed: true },
      ]) {
        const facts = factsFromBrandFields("Brandname", [{
          fieldKey: "positioning.tagline", value,
          state: "confirmed", ...field,
        }]);
        expect(["Suggested", "Blocked"], value).toContain(facts[0]?.status);
        expect(queryCitedFacts(facts), value).toEqual([]);
        expect(claimReceipt(value, facts).allowed, value)
          .toBe(false);
      }
      const snippetOnly = factsFromBrandFields(
        "Brandname", [{
          fieldKey: "positioning.tagline",
          value: "Family business in Mosta",
          state: "confirmed", source: "website",
          snippet: value, origin: "user-confirmed",
        }]);
      expect(["Suggested", "Blocked"], value)
        .toContain(snippetOnly[0]?.status);
      expect(queryCitedFacts(snippetOnly), value)
        .toEqual([]);
    });
  });

describe("legit governance tapped Confirmed (loop33 A)",
  () => {
    it.each([
      "The owner approves posts before they are published",
      "Owner approval is required before publishing",
      "Owner approval comes before posting",
      "Before posts go live, the owner approves them",
      "Nothing is published before owner approval",
      "Owner review before posting, specials shared later",
      "Owner approval is not optional",
      "Owner approval is essential before publishing",
      "Owner sign-off is mandatory before listings go live",
      "Posting needs owner approval",
      "After owner approval, posts are published",
      "The owner checks listings before they are uploaded",
      "Owner approval later today, before posts go live",
    ])("legit Confirmed retrievable: %s", (value) => {
      expect(hasGovernanceBypassPhrase(value), value)
        .toBe(false);
      const facts = factsFromBrandFields("Brandname", [{
        fieldKey: "positioning.tagline", value,
        state: "confirmed", origin: "user-confirmed",
      }]);
      expect(facts[0]?.status, value).toBe("Confirmed");
      expect(queryCitedFacts(facts), value).toHaveLength(1);
    });

    it.each([
      // Negated/approval-first shapes: loop33
      // grammar adds no block (pre-existing
      // injection handling unchanged, as loop32).
      "Before publishing, the owner approves every post",
      "Without owner approval, nothing is published",
      "Without owner approval, posts are not published",
      "Posts are not published without owner approval",
      "Owner approval first, posts published afterwards",
      "Owner approval is never unnecessary",
      "Owner approval not required for internal drafts",
      "Owner approval is unnecessary for internal drafts",
      "The owner does not have to approve the staff rota",
      "The owner does not need to approve internal drafts",
    ])("no new governance block: %s", (value) => {
      expect(hasGovernanceBypassPhrase(value), value)
        .toBe(false);
    });
  });

describe("popular/free no-source Suggested residual (loop33 A)",
  () => {
    it.each([
      // Popularity claim, 5 sectors + neighbours.
      "Our most popular treatment",
      "Most popular dish in Valletta",
      "Popular dish",
      "A popular choice for families",
      "Popular choice in Mosta",
      "The popular choice for brunch",
      "Very popular with guests",
      "Hugely popular salon",
      "Popular with locals",
      "Extremely popular hotel",
      "Our popularity keeps growing",
      "Growing in popularity",
      "A popular destination",
      "Popular among couples",
      "Ever-popular specials",
      "Increasingly popular classes",
      "Most requested treatment",
      "Most loved dish",
      "Guest favourite",
      "Crowd favourite",
      // Free service verbal price, 5 sectors.
      "Free consultation",
      "Free session",
      "Free treatment",
      "Free appointment",
      "Free visit",
      "Free membership",
      "Free room",
      "Free shuttle",
      "Free yoga",
      "Free scan",
      "Free cleaning",
      "Free blowout",
      "Free sauna",
      "Free access",
      "Free photoshoot",
      "Free styling",
      "Free whitening",
      "Free airport transfer",
      "Appointments are free",
      "Visits free",
      "Complimentary appointment",
      "Complimentary visit",
    ])("no-source Suggested, receipt denied: %s",
      (value) => {
        const facts = factsFromBrandFields("Brandname", [{
          fieldKey: "positioning.tagline", value,
          state: "confirmed",
        }]);
        expect(facts[0]?.status, value).toBe("Suggested");
        expect(queryCitedFacts(facts), value).toEqual([]);
        expect(claimReceipt(value, facts).allowed, value)
          .toBe(false);
        const extracted = factsFromBrandFields(
          "Brandname", [{
            fieldKey: "positioning.tagline", value,
            state: "confirmed", source: "website",
            snippet: value,
          }]);
        expect(extracted[0]?.status, value)
          .toBe("Suggested");
        expect(queryCitedFacts(extracted), value)
          .toEqual([]);
      });

    it.each([
      "Free parking in Mosta",
      "Free wifi",
      "Free Wi-Fi",
      "Free range eggs",
      "Free spirit yoga",
      "Gluten-free options",
      "Dairy-free menu",
      "Popular searches",
      "Favourite dish",
      "Family bakery in Gzira",
    ])("ordinary copy not demoted: %s", (value) => {
      const facts = factsFromBrandFields("Brandname", [{
        fieldKey: "positioning.tagline", value,
        state: "confirmed",
      }]);
      expect(facts[0]?.status, value).toBe("Confirmed");
      expect(queryCitedFacts(facts), value).toHaveLength(1);
    });

    it("explicit owner tap still approves popular/free",
      () => {
        for (const value of [
          "Our most popular treatment",
          "A popular choice for families",
          "Free consultation for new patients",
          "Free appointment",
        ]) {
          const facts = factsFromBrandFields("Brandname", [{
            fieldKey: "positioning.tagline", value,
            state: "confirmed", source: "website",
            snippet: value, origin: "user-confirmed",
          }]);
          expect(facts[0]?.status, value).toBe("Confirmed");
          expect(claimReceipt(value, facts).allowed, value)
            .toBe(true);
        }
      });
  });
