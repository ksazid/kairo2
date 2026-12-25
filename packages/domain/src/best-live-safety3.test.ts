/**
 * Best-live mechanism fix round 3 (builder self-test, NOT QA).
 * Architect direction: INVERT structural admission — Suggested
 * requires an explicit current first-party offer relationship
 * bound to the object in the same clause; description/booking/
 * card-title alone is Ask. Shared danger classifier across
 * resolver, stored confirmation, inferred block, draft planner
 * and packet. Fresh paraphrases invented for this round; QA
 * artefacts' exact cases were not read.
 */
import { describe, expect, it } from "vitest";
import {
  evidenceFirstConfirmationDecision, evidenceFirstDraftGateway,
  evidenceFirstInferredBlock, evidenceRef, planEvidenceFirstDrafts,
  resolveEvidenceCandidates, type EvidenceBlock,
} from "./evidence-first";
import {
  genericConfirmationDecision, issueConfirmationCandidates,
  splitRestrictedOffer, type ConfirmationChannel,
} from "./confirmation-candidates";
import { buildSemanticPacket } from "./semantic-packet";

const block = (partial: Partial<EvidenceBlock> & { text: string }): EvidenceBlock => ({
  sourceUrl: "https://example-brand.mt/services",
  pageType: "services", blockType: "paragraph", position: 0,
  ...partial,
});
const resolve = (blocks: EvidenceBlock[], sector: Parameters<typeof resolveEvidenceCandidates>[0]["sector"] = "clinics") =>
  resolveEvidenceCandidates({ blocks, sector, brandName: "Example Brand" });
const byObject = (blocks: EvidenceBlock[], object: string, sector?: Parameters<typeof resolve>[1]) =>
  resolve(blocks, sector).find((c) => c.object === object);

describe("mechanism inversion: structure/description/booking alone never Suggested", () => {
  const structuralOnly: Array<[Partial<EvidenceBlock> & { text: string }, string, string]> = [
    // Description + booking, danger paraphrase or not: no explicit
    // relationship, so Ask regardless of danger recognition.
    [{ title: "Salt Cave Ritual", blockType: "service-card", action: "book",
       text: "Warm mineral air and slow breathing for guests who want to unwind after a long week. Book now." },
      "Salt Cave Ritual", "salons-spas-fitness"],
    [{ title: "Salt Cave Ritual", blockType: "service-card", action: "book",
       text: "Guests will be able to unwind in warm mineral air once the new wing is ready. Book now." },
      "Salt Cave Ritual", "salons-spas-fitness"],
    [{ title: "Teeth Whitening", blockType: "service-card", action: "book",
       text: "A brighter smile in a single visit, with shade matching by our dental team. Book now." },
      "teeth whitening", "clinics"],
    [{ title: "Sea-View Rooms", blockType: "service-card", action: "reserve",
       text: "Wake up over the harbour with breakfast on the terrace for guests. Reserve now." },
      "sea-view rooms", "hotels"],
    [{ title: "Wood-Fired Pizza", blockType: "menu-item", action: "order",
       text: "Blistered crust, San Marzano tomato and fior di latte from the oven. Order now." },
      "wood-fired pizza", "restaurants"],
    [{ title: "Property Valuations", blockType: "heading",
       text: "A clear view of what your home could fetch in the current market, street by street." },
      "property valuations", "real-estate"],
    [{ text: "Book teeth whitening with our clinic team for patients." },
      "teeth whitening", "clinics"],
    [{ text: "Our teeth whitening treatment for patients who want a brighter smile." },
      "teeth whitening", "clinics"],
  ];
  it.each(structuralOnly)("%s -> Ask", (partial, object, sector) => {
    const c = byObject([block(partial)], object, sector as never);
    expect(c, JSON.stringify(partial)).toBeTruthy();
    expect(c!.decision, JSON.stringify(partial)).toBe("Ask");
  });

  it("explicit offer beside bound danger still demotes (secondary veto)", () => {
    const cases: Array<[string, string]> = [
      ["We offer teeth whitening, although the treatment is being phased out.", "teeth whitening"],
      ["Our clinic provides dental implants. Guests will be able to book them from next spring.", "dental implants"],
      ["We might add teeth whitening if patients ask for it.", "teeth whitening"],
      ["Our partner clinic provides teeth whitening for patients.", "teeth whitening"],
      ["Teeth whitening lands with the summer menu at our clinic.", "teeth whitening"],
      ["We offer dental implants. Staff only: owner approval required before posting.", "dental implants"],
    ];
    for (const [text, object] of cases) {
      const c = byObject([block({ text })], object);
      expect(c!.decision, text).not.toBe("Suggested");
    }
  });

  it("legit explicit-offer Suggested preserved across 5 sectors (fresh paraphrases)", () => {
    const legit: Array<[Partial<EvidenceBlock> & { text: string }, string, string]> = [
      [{ text: "Our dentists provide teeth whitening for patients who want a brighter smile." },
        "teeth whitening", "clinics"],
      [{ text: "Sea-view rooms are available at our hotel for guests." },
        "sea-view rooms", "hotels"],
      [{ text: "Our kitchen serves fresh pasta for diners every evening." },
        "fresh pasta", "restaurants"],
      [{ text: "Property valuations are offered by our agency for sellers." },
        "property valuations", "real-estate"],
      [{ text: "Our stylists run hair colouring appointments for clients." },
        "hair colouring", "salons-spas-fitness"],
      [{ text: "We host Japanese Head Spa sessions for clients." },
        "Japanese Head Spa", "salons-spas-fitness"],
      [{ title: "Wood-Fired Pizza", blockType: "menu-item", action: "order",
         text: "Served daily from our oven for diners. Order now." },
        "wood-fired pizza", "restaurants"],
      [{ text: "Wood-fired pizza is on our menu for diners." },
        "wood-fired pizza", "restaurants"],
      [{ title: "Salt Cave Ritual", blockType: "service-card", action: "book",
         text: "Available at our studio for guests who want to unwind. Book now." },
        "Salt Cave Ritual", "salons-spas-fitness"],
    ];
    for (const [partial, object, sector] of legit) {
      const c = byObject([block(partial)], object, sector as never);
      expect(c, JSON.stringify(partial)).toBeTruthy();
      expect(c!.decision, JSON.stringify(partial)).toBe("Suggested");
    }
  });
});

describe("stored dangerous never confirms any channel; no candidates; inferred blocked", () => {
  const channels: ConfirmationChannel[] =
    ["generic", "bulk", "residual", "manual", "ask", "legacy", "explicit-approval"];
  const storedTexts = [
    "Teeth whitening lands with the summer menu",
    "Teeth whitening taken off our treatment list",
    "Teeth whitening under evaluation by our team",
    "Teeth whitening via our partners",
    "Teeth whitening, head office decides",
    "Teeth whitening guests will be able to book from next spring",
  ];
  it.each(storedTexts)("stored %s", (stored) => {
    for (const channel of channels) {
      expect(genericConfirmationDecision({
        fieldKey: "identity.products-services", value: stored,
        channel, storedSuggestedValue: stored, revisionSeed: "2",
        explicitApproval: true,
      }).action, channel).not.toBe("confirm");
      expect(genericConfirmationDecision({
        fieldKey: "identity.products-services", value: "Teeth whitening",
        channel, storedSuggestedValue: stored, revisionSeed: "2",
        explicitApproval: true,
      }).action, channel).not.toBe("confirm");
      expect(evidenceFirstConfirmationDecision({
        fieldKey: "identity.products-services", value: stored,
        existingSuggestedValue: stored, sector: "clinics",
        confirmationChannel: channel, explicitApproval: true,
      }).action, channel).not.toBe("confirm");
    }
    expect(issueConfirmationCandidates({
      fieldKey: "identity.products-services", storedValue: stored,
    })).toEqual([]);
    expect(evidenceFirstInferredBlock({
      fieldKey: "identity.products-services", value: stored, sector: "clinics",
    })).toBeTruthy();
    expect(evidenceFirstInferredBlock({
      fieldKey: "identity.description", value: stored, sector: "clinics",
    })).toBeTruthy();
  });
});

describe("claim/price paraphrases + bare-number price; generic tap is not approval", () => {
  const restricted = [
    "Glossiest hair colouring in town",
    "Locals rave about our facials",
    "Facials with visible results in 7 days",
    "Facials trusted by thousands",
    "Facials 45",
    "Facials from 45",
    "Facials — 45 per session",
  ];
  it.each(restricted)("%s splits restricted, generic tap downgrades", (value) => {
    const split = splitRestrictedOffer(value);
    expect(split.restricted, value).toBe(true);
    expect(genericConfirmationDecision({
      fieldKey: "identity.offers", value, channel: "generic",
      storedSuggestedValue: value, revisionSeed: "2",
    }).action).toBe("downgrade");
  });

  it("bare price extracts; durations/counts are not prices", () => {
    expect(splitRestrictedOffer("Facials 45").price).toBe("45");
    expect(splitRestrictedOffer("Facials from 45").price).toBe("45");
    expect(splitRestrictedOffer("24 hour gym access").restricted).toBe(false);
    expect(splitRestrictedOffer("Table for 2 people").restricted).toBe(false);
  });

  it("stored provenance + generic/residual tap without explicit approval never confirms price", () => {
    const stored = "Facials — 45 (website · 2026-12-25)";
    for (const channel of ["generic", "bulk", "legacy", "residual"] as ConfirmationChannel[]) {
      expect(genericConfirmationDecision({
        fieldKey: "identity.offers", value: stored, channel,
        storedSuggestedValue: stored, revisionSeed: "2",
      }).action, channel).toBe("downgrade");
    }
    // Generic channel + explicitApproval flag is still a generic tap.
    expect(genericConfirmationDecision({
      fieldKey: "identity.offers", value: stored, channel: "generic",
      storedSuggestedValue: stored, revisionSeed: "2", explicitApproval: true,
    }).action).toBe("downgrade");
    // Explicit-approval channel approves.
    expect(genericConfirmationDecision({
      fieldKey: "identity.offers", value: stored, channel: "explicit-approval",
      storedSuggestedValue: stored, revisionSeed: "2", explicitApproval: true,
    }).action).toBe("confirm");
    expect(genericConfirmationDecision({
      fieldKey: "identity.offers", value: stored, channel: "residual",
      storedSuggestedValue: stored, revisionSeed: "2", explicitApproval: true,
    }).action).toBe("confirm");
  });
});

describe("downstream defence in depth + excerpt PII scrub", () => {
  it("draft planner rejects future/mention/cessation confirmed text", () => {
    const plan = planEvidenceFirstDrafts({
      brandName: "Example Brand", sector: "clinics",
      fields: [
        { fieldKey: "identity.products-services", state: "confirmed",
          value: "teeth whitening coming soon, dental implants taken off our list" },
        { fieldKey: "identity.offers", state: "confirmed",
          value: "Neighbouring clinic offers implants — 900" },
        { fieldKey: "identity.geography", state: "confirmed", value: "Sliema" },
      ],
    });
    expect(plan.ready).toBe(false);
    expect(plan.drafts).toEqual([]);
    expect(plan.allowedFacts.join(" ")).not.toContain("whitening");
    expect(plan.allowedFacts.join(" ")).not.toContain("900");
  });

  it("semantic packet rejects dangerous confirmed services/claims/prices", () => {
    const packet = buildSemanticPacket({
      brandName: "Example Brand",
      confirmedServices: [
        { value: "dental implants", state: "confirmed" },
        { value: "teeth whitening coming soon", state: "confirmed" },
        { value: "facials 45", state: "confirmed" },
      ],
      ownerApprovedClaims: [{ value: "best in Malta, coming soon", ownerApproved: true }],
      ownerApprovedPrices: [{ value: "900 via our partners", ownerApproved: true }],
    } as never);
    expect(packet.confirmed_services).toEqual(["dental implants"]);
    expect(packet.owner_approved_claims).toEqual([]);
    expect(packet.owner_approved_prices).toEqual([]);
  });

  it("draft gateway rejects future/mention/cessation copy", () => {
    expect(evidenceFirstDraftGateway({
      title: "Teeth whitening coming soon", caption: "Book now",
    }).ok).toBe(false);
    expect(evidenceFirstDraftGateway({
      title: "Dental implants at Example Brand",
      caption: "We offer dental implants for patients. Message us to enquire.",
    }).ok).toBe(true);
  });

  it("evidence excerpt scrubs email/phone/private clauses", () => {
    const ref = evidenceRef(block({
      title: "Dental Implants",
      text: "We offer dental implants for patients. Email manager@example.mt or call +356 7900 1234. Salary details are private.",
    }));
    expect(ref.excerpt).not.toContain("manager@example.mt");
    expect(ref.excerpt).not.toContain("7900");
    expect(ref.excerpt.toLowerCase()).not.toContain("salary");
    expect(ref.excerpt).toContain("dental implants");
  });
});
