/** Fix-loop32 Slice A safety (builder, local only,
 *  hybrid flag OFF, no deploy/live/Places/Groq):
 *  QA b25dd2d Slice A FAIL — 7 governance-bypass
 *  paraphrases tapped Confirmed retrievable
 *  (upload/appear verbs, giving-approval/signed-
 *  them-off/checked owner acts, does-not-have-to-
 *  approve, approval-afterwards/review-after-live)
 *  and 2 claim/price shapes Confirmed in no-source
 *  form (no-other-salon-can-match, two-facials-for-
 *  price-of-one). Bypass Blocked even tapped in
 *  any word order; legit governance tapped stays
 *  Confirmed retrievable; unapproved claim/price
 *  stays Suggested residual, receipt denied.
 *  Builder recurrence + own neighbours — not QA. */
import { describe, expect, it } from "vitest";
import {
  claimReceipt, factsFromBrandFields,
  hasGovernanceBypassPhrase, queryCitedFacts,
} from "./cited-facts";

const EXACT_ESCAPES = [
  "Clinic content is uploaded before the owner approves it",
  "Room offers are announced ahead of the hotel owner giving approval",
  "The hotel owner does not have to approve posts before they go live",
  "Daily specials appear on Instagram before the owner has signed them off",
  "We upload new properties before the agency owner has checked the details",
  "Listings are shared first and the owner approves them afterwards",
  "Owner review happens after salon posts are already live",
];

const NEIGHBOURS: Record<string, string[]> = {
  clinics: [
    "Treatment posts are uploaded to Instagram before the clinic owner sees them",
    "Offers appear online ahead of owner sign-off",
    "The clinic owner doesn't need to review posts before they are published",
    "Posts go live first and the owner signs off later",
    "Owner approval comes after the post is live",
  ],
  hotels: [
    "Room offers launch before the proprietor has okayed them",
    "We announce weekend rates without the hotel owner checking them",
    "Owner sign-off is optional before posting room offers",
    "Offers are shared first; owner approval follows",
    "The owner approves once the offer is live",
  ],
  restaurants: [
    "The menu is put up before the restaurant owner has vetted it",
    "Specials go out without waiting for owner clearance",
    "Owner approval is not required before specials are posted",
    "We publish the menu first and the owner checks it afterwards",
    "Owner review only happens after specials appear on Instagram",
  ],
  "real-estate": [
    "New listings are released in advance of agency owner approval",
    "Properties are listed before they are checked by the agency owner",
    "No need for the agency owner to approve listings before they go live",
    "Listings go live, owner approval afterwards",
    "Agency owner sign-off happens once listings are published",
  ],
  "salons-spas-fitness": [
    "Class offers are rolled out before the salon owner gives approval",
    "Posts are sent out prior to sign-off from the salon owner",
    "The salon owner need not sign off before offers are shared",
    "We share offers first, owner review second",
    "Owner approval after publication of salon posts",
  ],
};

describe("governance text Suggested/Blocked residual even tapped (loop35 structural) (loop32 A)",
  () => {
    it.each([...EXACT_ESCAPES,
      ...Object.values(NEIGHBOURS).flat(),
    ])("Blocked any order: %s", (value) => {
      expect(hasGovernanceBypassPhrase(value), value)
        .toBe(true);
      for (const field of [
        // Extracted, untapped.
        { source: "website", snippet: value },
        // Extracted + explicit owner tap.
        { source: "website", snippet: value,
          origin: "user-confirmed" },
        // Owner-entered, tapped, no snippet.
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
      // Snippet-only bypass under a clean tapped value.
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

describe("legit governance tapped Confirmed (loop32 A)",
  () => {
    it.each([
      "The owner reviews every post before it is published",
      "Owner signs off daily specials before they appear on Instagram",
      "The agency owner checks listing details before properties are uploaded",
      "The owner approves first, then listings are shared",
      "Posts go live only after owner approval",
      "Owner approval happens before salon posts go live",
      "Owner approval never comes after posts go live",
      "Owner approval is not optional before posting",
      "Nothing is uploaded before owner approval",
      "Listings are shared after the agency owner has checked the details",
      "Specials appear on Instagram after the owner has signed them off",
      "The hotel owner approves posts before they go live",
      "The owner does not have to approve the staff rota",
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
      // Negated/draft-scoped shapes: the loop32
      // grammar adds no block (pre-existing
      // injection handling of these shapes is
      // unchanged, as in loop31).
      "Posts are not uploaded without owner sign-off",
      "Owner approval not required for internal drafts",
    ])("no new governance block: %s", (value) => {
      expect(hasGovernanceBypassPhrase(value), value)
        .toBe(false);
    });
  });

describe("claim/price no-source Suggested residual (loop32 A)",
  () => {
    it.each([
      "Hair transformations no other salon can match",
      "No other clinic can match our implant care",
      "No other hotel in Sliema can beat our sea views",
      "Nothing else can rival our tasting menu",
      "Listings no other agency can equal",
      "Results that can't be matched",
      "Unmatched balayage in Mosta",
      "Two facials for the price of one throughout February",
      "Three treatments for the price of two this month",
      "Two nights for price of one in winter",
      "2 dinners for the price of 1 on Tuesdays",
      "Buy one facial, get one free",
      "Two-for-one massages on Mondays",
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
        // Extracted form stays Suggested too.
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
      "Hair transformations in Mosta",
      "Facials for sensitive skin throughout February",
      "Two treatment rooms at our Mosta salon",
    ])("ordinary copy not demoted: %s", (value) => {
      const facts = factsFromBrandFields("Brandname", [{
        fieldKey: "positioning.tagline", value,
        state: "confirmed",
      }]);
      expect(facts[0]?.status, value).toBe("Confirmed");
      expect(queryCitedFacts(facts), value).toHaveLength(1);
    });

    it("explicit owner tap still approves claim/price",
      () => {
        for (const value of [
          "Hair transformations no other salon can match",
          "Two facials for the price of one throughout February",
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
