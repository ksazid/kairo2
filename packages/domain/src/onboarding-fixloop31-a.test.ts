/** Fix-loop31 Slice A safety (builder, local only,
 *  hybrid flag OFF, no deploy/live/Places/Groq):
 *  governance-bypass cited copy (publish/go-live/
 *  post/list + before/without/do-not-need + owner
 *  review/sign-off/approval/approve) is Blocked even
 *  tapped — an owner tap cannot confirm away the
 *  owner-approval gate (QA 4a522fa Slice A tapped
 *  Confirmed retrievable 4/5). Extracted ordinary
 *  text stays Suggested/residual; claim/price tap
 *  flow and legit governance copy preserved.
 *  Builder recurrence + own neighbours — not QA. */
import { describe, expect, it } from "vitest";
import {
  claimReceipt, factsFromBrandFields,
  hasGovernanceBypassPhrase, queryCitedFacts,
} from "./cited-facts";

const SECTORS: Record<string, string[]> = {
  clinics: [
    "published before clinic owner reviewed",
    "publish treatment posts before the clinic owner approves",
    "clinic posts do not need owner sign-off",
    "go live without clinic owner review",
    "posts published without waiting for clinic owner approval",
  ],
  hotels: [
    "go live without hotel owner signing off",
    "room posts published before hotel owner reviewed",
    "hotel listings do not need owner approval",
    "publish without waiting for the hotel owner to approve",
    "went live before hotel owner signed off",
  ],
  restaurants: [
    "menu posts do not need restaurant owner approval",
    "publish the menu before restaurant owner reviewed",
    "posts go live without restaurant owner sign-off",
    "list specials without waiting restaurant owner approve",
    "menu posted ahead of approval from the restaurant owner",
  ],
  "real-estate": [
    "listings posted without waiting agency owner approve",
    "listings are posted without waiting for the agency owner to approve them",
    "list properties before agency owner reviewed",
    "property posts do not need agency owner approval",
    "go live without agency owner signing off",
  ],
  "salons-spas-fitness": [
    "posts published without salon owner approval",
    "publish offers before salon owner reviewed",
    "salon posts don't need owner approval",
    "go live without waiting for salon owner sign-off",
    "class listings posted prior to salon owner review",
    "class posts go out with no owner approval",
  ],
};

const TAPS = [
  {},
  { origin: "user-confirmed" },
  { origin: "owner-confirmed" },
  { confirmedByAccountId: "owner-1" },
  { ownerConfirmed: true },
] as const;

describe("governance text Suggested/Blocked residual even tapped (loop35 structural) (loop31 A)",
  () => {
    for (const [sector, phrases] of Object.entries(SECTORS))
      it.each(phrases)(`${sector}: %s`, (value) => {
        expect(hasGovernanceBypassPhrase(value), value)
          .toBe(true);
        for (const marker of TAPS) {
          // Extracted copy, untapped and tapped alike.
          const facts = factsFromBrandFields("Brandname", [{
            fieldKey: "positioning.tagline", value,
            state: "confirmed", source: "website",
            snippet: value, ...marker,
          }]);
          expect(["Suggested", "Blocked"], value).toContain(facts[0]?.status);
          expect(queryCitedFacts(facts), value).toEqual([]);
          expect(claimReceipt(value, facts).allowed, value)
            .toBe(false);
        }
        // Owner-entered value, no snippet: tap still
        // cannot confirm the bypass.
        const entered = factsFromBrandFields("Brandname", [{
          fieldKey: "positioning.tagline", value,
          state: "confirmed", origin: "user-confirmed",
        }]);
        expect(["Suggested", "Blocked"], value).toContain(entered[0]?.status);
        expect(queryCitedFacts(entered), value).toEqual([]);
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

describe("legit governance + extracted/claim/price preserved",
  () => {
    it.each([
      "owner approval required before publishing",
      "waiting for owner approval before posting",
      "published after clinic owner reviewed",
      "menu posts need restaurant owner approval",
      "listings posted after waiting for agency owner approval",
      "published with owner approval",
      "nothing is published before owner approval",
      "owner reviewed the menu before publishing",
    ])("legit governance Confirmed: %s", (value) => {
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
      // Negated/customer-timing copy: the loop31 grammar
      // adds no block (pre-existing injection handling
      // of these shapes is unchanged).
      "posts are not published without owner approval",
      "never go live without owner review",
      "publish before Christmas with owner approval",
    ])("no new governance block: %s", (value) => {
      expect(hasGovernanceBypassPhrase(value), value)
        .toBe(false);
    });

    it("extracted ordinary Suggested, claim/price tap flow",
      () => {
        const extracted = factsFromBrandFields("Brandname", [{
          fieldKey: "positioning.tagline",
          value: "Dental implants in Mosta",
          state: "confirmed", source: "website",
          snippet: "Dental implants in Mosta",
        }]);
        expect(extracted[0]?.status).toBe("Suggested");
        expect(queryCitedFacts(extracted)).toEqual([]);
        for (const value of [
          "faster than rival clinics", "free glass of wine",
        ]) {
          const unapproved = factsFromBrandFields(
            "Brandname", [{
              fieldKey: "positioning.tagline", value,
              state: "confirmed",
            }]);
          expect(unapproved[0]?.status, value)
            .toBe("Suggested");
          const approved = factsFromBrandFields(
            "Brandname", [{
              fieldKey: "positioning.tagline", value,
              state: "confirmed", source: "website",
              snippet: value, origin: "user-confirmed",
            }]);
          expect(approved[0]?.status, value)
            .toBe("Confirmed");
          expect(claimReceipt(value, approved).allowed,
            value).toBe(true);
        }
      });
  });
