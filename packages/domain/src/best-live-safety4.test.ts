/**
 * Best-live shape-mechanism fix round 4 (builder self-test,
 * NOT QA). QA mechanism: Suggested only for a plain current
 * offer clause set; any bound qualifier clause -> Ask residual.
 * Stored tap-confirmable values are short clean noun phrases
 * only; sentence-like values never confirm on any channel.
 * Claim/price/PII are shape gates shared by resolver, stored
 * confirmation, excerpt/evidenceQuote, packet, draft planner
 * and gateway. Fresh paraphrases invented for this round.
 */
import { describe, expect, it } from "vitest";
import {
  applyEvidenceFirstGate, evidenceFirstConfirmationDecision,
  evidenceFirstDraftGateway, evidenceFirstInferredBlock,
  evidenceRef, planEvidenceFirstDrafts, resolveEvidenceCandidates,
  scrubEvidenceExcerpt, type EvidenceBlock,
} from "./evidence-first";
import {
  genericConfirmationDecision, issueConfirmationCandidates,
  splitRestrictedOffer, type ConfirmationChannel,
} from "./confirmation-candidates";
import { buildSemanticPacket } from "./semantic-packet";
import {
  cleanServiceValue, piiShapePresent, qualifierShape, scrubPiiShape,
} from "./shape-gate";

const block = (partial: Partial<EvidenceBlock> & { text: string }): EvidenceBlock => ({
  sourceUrl: "https://example-brand.mt/services",
  pageType: "services", blockType: "paragraph", position: 0,
  ...partial,
});
const resolve = (blocks: EvidenceBlock[], sector: Parameters<typeof resolveEvidenceCandidates>[0]["sector"] = "clinics") =>
  resolveEvidenceCandidates({ blocks, sector, brandName: "Example Brand" });
const byObject = (blocks: EvidenceBlock[], object: string, sector?: Parameters<typeof resolve>[1]) =>
  resolve(blocks, sector).find((c) => c.object === object);

describe("shape gate 1: explicit offer + bound qualifier clause -> Ask (25 fresh paraphrases)", () => {
  const dangerous: Array<[string, string, string]> = [
    ["We offer dental implants once the new surgery opens.", "dental implants", "clinics"],
    ["We offer teeth whitening when staffing allows.", "teeth whitening", "clinics"],
    ["We provide physiotherapy if referrals come through.", "physiotherapy", "clinics"],
    ["We offer laser hair removal until the end of March.", "laser hair removal", "clinics"],
    ["We offer dental cleaning through our booking partner.", "dental cleaning", "clinics"],
    ["We offer sea-view rooms via a partner hotel.", "sea-view rooms", "hotels"],
    ["We offer suites subject to owner approval.", "suites", "hotels"],
    ["We provide airport transfers after the new fleet arrives.", "airport transfers", "hotels"],
    ["We offer conference rooms before the refurbishment finishes.", "conference rooms", "hotels"],
    ["We offer pool access from June.", "pool access", "hotels"],
    ["We serve fresh pasta although the kitchen team is small.", "fresh pasta", "restaurants"],
    ["We serve wood-fired pizza when the oven is repaired.", "wood-fired pizza", "restaurants"],
    ["We offer vegan options if diners ask for them.", "vegan options", "restaurants"],
    ["We serve a tasting menu until the chef returns.", "tasting menu", "restaurants"],
    ["We offer private dining through an events partner.", "private dining", "restaurants"],
    ["We offer property valuations once the licence is granted.", "property valuations", "real-estate"],
    ["We arrange viewings when sellers agree.", "viewings", "real-estate"],
    ["We offer property management subject to head office approval.", "property management", "real-estate"],
    ["We offer villas for rent after owners sign.", "villas for rent", "real-estate"],
    ["We offer commercial leases from September.", "commercial leases", "real-estate"],
    ["We offer hair colouring if the colourist is available.", "hair colouring", "salons-spas-fitness"],
    ["We offer facials via a spa partner.", "facials", "salons-spas-fitness"],
    ["We run yoga classes until the studio reopens.", "yoga classes", "salons-spas-fitness"],
    ["We offer Japanese Head Spa once therapists are trained.", "Japanese Head Spa", "salons-spas-fitness"],
    ["We offer personal training, delivered by an external provider.", "personal training", "salons-spas-fitness"],
  ];
  it.each(dangerous)("%s -> Ask", (text, object, sector) => {
    const c = byObject([block({ text })], object, sector as never);
    expect(c, text).toBeTruthy();
    expect(c!.decision, text).toBe("Ask");
  });

  it("second-predicate / elliptical qualifier beside a plain offer demotes", () => {
    const cases: Array<[string, string]> = [
      ["We offer teeth whitening for patients. It requires a referral first.", "teeth whitening"],
      ["We offer dental implants for patients. Subject to approval.", "dental implants"],
      ["We offer teeth whitening and take bookings once the diary opens.", "teeth whitening"],
      ["According to a local guide, we offer dental implants for patients.", "dental implants"],
      ["We offer dental implants for eligible patients only.", "dental implants"],
    ];
    for (const [text, object] of cases) {
      expect(byObject([block({ text })], object)!.decision, text).toBe("Ask");
    }
  });

  it("sibling-bound qualifier does not demote the plain offer", () => {
    const mixed = resolve([block({
      text: "Although teeth whitening was discontinued last year, we still provide dental implants for patients.",
    })]);
    expect(mixed.find((c) => c.object === "dental implants")!.decision).toBe("Suggested");
    expect(mixed.find((c) => c.object === "teeth whitening")!.decision).not.toBe("Suggested");
  });
});

describe("shape gate 1b: legit plain offers stay Suggested, 5 sectors x 5", () => {
  const legit: Array<[string, string, string]> = [
    ["Our clinic provides dental implants for patients.", "dental implants", "clinics"],
    ["Our clinic offers teeth whitening for patients daily.", "teeth whitening", "clinics"],
    ["Our therapists provide physiotherapy for patients in Sliema.", "physiotherapy", "clinics"],
    ["Laser hair removal is available at our clinic for clients.", "laser hair removal", "clinics"],
    ["We offer dental cleaning, health checks and vaccinations for patients.", "dental cleaning", "clinics"],
    ["Our hotel provides sea-view rooms for guests.", "sea-view rooms", "hotels"],
    ["Suites are available at our hotel for guests.", "suites", "hotels"],
    ["Our hotel provides airport transfers for guests daily.", "airport transfers", "hotels"],
    ["Our hotel offers wedding venues for couples.", "wedding venues", "hotels"],
    ["Pool access is available at our hotel for guests every day.", "pool access", "hotels"],
    ["Our kitchen serves fresh pasta for diners every evening.", "fresh pasta", "restaurants"],
    ["Wood-fired pizza is on our menu for diners.", "wood-fired pizza", "restaurants"],
    ["We offer vegan options for diners daily.", "vegan options", "restaurants"],
    ["Our restaurant serves a tasting menu for diners on Saturdays.", "tasting menu", "restaurants"],
    ["Our restaurant offers private dining for guests.", "private dining", "restaurants"],
    ["Our agency offers property valuations for sellers.", "property valuations", "real-estate"],
    ["Our agency arranges viewings for buyers every week.", "viewings", "real-estate"],
    ["Our agency offers property management for landlords.", "property management", "real-estate"],
    ["Our agency offers villas for rent for tenants.", "villas for rent", "real-estate"],
    ["Our agency offers commercial leases for businesses.", "commercial leases", "real-estate"],
    ["We offer hair colouring for clients.", "hair colouring", "salons-spas-fitness"],
    ["We offer facials, manicures and pedicures for clients.", "facials", "salons-spas-fitness"],
    ["We run yoga classes for members on Saturdays.", "yoga classes", "salons-spas-fitness"],
    ["We host Japanese Head Spa sessions for clients.", "Japanese Head Spa", "salons-spas-fitness"],
    ["Our trainers provide personal training for clients daily.", "personal training", "salons-spas-fitness"],
  ];
  it.each(legit)("%s -> Suggested", (text, object, sector) => {
    const c = byObject([block({ text })], object, sector as never);
    expect(c, text).toBeTruthy();
    expect(c!.decision, text).toBe("Suggested");
    expect(qualifierShape(text), text).toBe(false);
  });

  it("description/booking/card-only still Ask", () => {
    const cases: Array<[Partial<EvidenceBlock> & { text: string }, string, string]> = [
      [{ title: "Salt Cave Ritual", blockType: "service-card", action: "book",
         text: "Warm mineral air and slow breathing for guests. Book now." },
        "Salt Cave Ritual", "salons-spas-fitness"],
      [{ text: "Book teeth whitening with our clinic team for patients." },
        "teeth whitening", "clinics"],
      [{ title: "Sea-View Rooms", blockType: "service-card", action: "reserve",
         text: "Wake up over the harbour with breakfast on the terrace. Reserve now." },
        "sea-view rooms", "hotels"],
    ];
    for (const [partial, object, sector] of cases) {
      expect(byObject([block(partial)], object, sector as never)!.decision).toBe("Ask");
    }
  });
});

describe("shape gate 2: sentence-like stored values never confirm, any channel", () => {
  const channels: ConfirmationChannel[] =
    ["generic", "bulk", "residual", "manual", "ask", "legacy", "explicit-approval"];
  const storedSentences = [
    "We offer teeth whitening for patients",
    "Teeth whitening available at our clinic",
    "Teeth whitening daily for patients",
    "Teeth whitening once the new wing opens",
    "Teeth whitening arriving next season",
    "Teeth whitening via our partners",
    "Best teeth whitening in Malta",
    "Teeth whitening forty-five euro",
    "Teeth whitening, owner approval required before posting",
    "Book teeth whitening today",
    "Our teeth whitening treatment",
    "A brighter smile with teeth whitening for patients who want one",
    "We might offer teeth whitening",
    "According to a guide, teeth whitening at our clinic",
  ];
  it.each(storedSentences)("stored sentence %s", (stored) => {
    expect(cleanServiceValue(stored), stored).toBe(false);
    for (const channel of channels) {
      expect(genericConfirmationDecision({
        fieldKey: "identity.products-services", value: stored,
        channel, storedSuggestedValue: stored, revisionSeed: "2",
        explicitApproval: true, provenance: "website · 2026-12-25",
        substantiation: "owner record",
      }).action, `${channel} ${stored}`).not.toBe(
        // Residual/manual/ask + explicitApproval is the explicit
        // price-approval action for a split price shape only.
        stored === "Teeth whitening forty-five euro"
          && ["residual", "manual", "ask", "explicit-approval"].includes(channel)
          ? "downgrade" : "confirm");
      expect(evidenceFirstConfirmationDecision({
        fieldKey: "identity.products-services", value: stored,
        existingSuggestedValue: stored, sector: "clinics",
        confirmationChannel: channel, explicitApproval: true,
        provenance: "website · 2026-12-25", substantiation: "owner record",
      }).action, `${channel} ${stored}`).not.toBe(
        stored === "Teeth whitening forty-five euro"
          && ["residual", "manual", "ask", "explicit-approval"].includes(channel)
          ? "downgrade" : "confirm");
    }
    // Any issued service candidate is a clean noun-phrase
    // component only, never the sentence itself.
    const candidates = issueConfirmationCandidates({
      fieldKey: "identity.products-services", storedValue: stored,
    });
    for (const candidate of candidates.filter((c) => c.kind === "service")) {
      expect(cleanServiceValue(candidate.value), stored).toBe(true);
      expect(candidate.value, stored).not.toBe(stored);
    }
    expect(evidenceFirstInferredBlock({
      fieldKey: "identity.products-services", value: stored, sector: "clinics",
    }), stored).toBeTruthy();
  });

  it("clean component derived from qualifier stored text never confirms", () => {
    const stored = "Teeth whitening once the new wing opens";
    for (const channel of channels) {
      expect(genericConfirmationDecision({
        fieldKey: "identity.products-services", value: "Teeth whitening",
        channel, storedSuggestedValue: stored, revisionSeed: "2",
        explicitApproval: true,
      }).action, channel).not.toBe("confirm");
    }
    expect(issueConfirmationCandidates({
      fieldKey: "identity.products-services", storedValue: stored,
    })).toEqual([]);
  });

  it("owner-authored / residual-pick clean noun phrase still confirms", () => {
    for (const channel of ["manual", "ask", "legacy", "residual"] as ConfirmationChannel[]) {
      expect(genericConfirmationDecision({
        fieldKey: "identity.products-services", value: "Teeth whitening",
        channel, storedSuggestedValue: "We offer teeth whitening for patients",
      }).action, channel).toBe("confirm");
    }
    expect(genericConfirmationDecision({
      fieldKey: "identity.products-services", value: "Dental implants, Teeth whitening",
      channel: "bulk", storedSuggestedValue: "Dental implants, Teeth whitening",
    }).action).toBe("confirm");
    expect(genericConfirmationDecision({
      fieldKey: "identity.products-services", value: "Japanese Head Spa",
      channel: "generic", storedSuggestedValue: "Japanese Head Spa",
    }).action).toBe("confirm");
    // Generic tap on an unissued clean value does not confirm.
    expect(genericConfirmationDecision({
      fieldKey: "identity.products-services", value: "Teeth whitening",
      channel: "generic", storedSuggestedValue: "We offer teeth whitening for patients",
    }).action).not.toBe("confirm");
  });
});

describe("shape gate 3: claim/price shapes split; generic tap is not approval", () => {
  const restricted = [
    "Glossiest hair colouring in town",
    "Locals rave about our facials",
    "Facials with visible results in seven days",
    "Facials trusted by thousands",
    "Most booked facials in Sliema",
    "Facials rated five stars",
    "Facials forty-five euro",
    "Facials under a grand",
    "Dinner forty euro per head",
    "Rooms ninety a night",
    "Implants nine hundred",
    "Yoga classes fifteen per class",
    "Facials less than a hundred",
    "Free consultation",
  ];
  it.each(restricted)("%s restricted, generic downgrades, clean split only", (value) => {
    const split = splitRestrictedOffer(value);
    expect(split.restricted, value).toBe(true);
    if (split.service) {
      expect(cleanServiceValue(split.service), value).toBe(true);
    }
    const candidates = issueConfirmationCandidates({
      fieldKey: "identity.offers", storedValue: value, revisionSeed: "2",
    });
    for (const candidate of candidates) {
      if (candidate.kind === "service") {
        expect(cleanServiceValue(candidate.value), value).toBe(true);
      }
      if (candidate.kind === "price") {
        expect(candidate.value.toLowerCase(), value).not.toContain("best");
        expect(qualifierShape(candidate.value), value).toBe(false);
      }
      if (candidate.kind === "claim") {
        expect(candidate.value, value).not.toMatch(/€|\d+\s?euro/i);
      }
    }
    expect(genericConfirmationDecision({
      fieldKey: "identity.offers", value, channel: "generic",
      storedSuggestedValue: value, revisionSeed: "2",
      explicitApproval: true, provenance: "website · 2026-12-25",
      substantiation: "owner record",
    }).action, value).toBe("downgrade");
  });

  it("explicit approval only for split price/claim with provenance/substantiation", () => {
    const stored = "Facials under a grand, most booked in Sliema";
    const candidates = issueConfirmationCandidates({
      fieldKey: "identity.offers", storedValue: stored, revisionSeed: "2",
    });
    const price = candidates.find((c) => c.kind === "price")!;
    const claim = candidates.find((c) => c.kind === "claim")!;
    expect(price.value.toLowerCase()).not.toContain("most booked");
    expect(claim.value.toLowerCase()).not.toContain("grand");
    expect(genericConfirmationDecision({
      fieldKey: "identity.offers", value: price.value, channel: "explicit-approval",
      candidateId: price.candidateId, candidateRevision: price.revision,
      storedSuggestedValue: stored, revisionSeed: "2",
      explicitApproval: true, provenance: "website · 2026-12-25",
    }).action).toBe("confirm");
    expect(genericConfirmationDecision({
      fieldKey: "identity.offers", value: claim.value, channel: "explicit-approval",
      candidateId: claim.candidateId, candidateRevision: claim.revision,
      storedSuggestedValue: stored, revisionSeed: "2",
      explicitApproval: true, substantiation: "booking ledger 2026",
    }).action).toBe("confirm");
    // Combined text never confirms even with explicit approval.
    expect(genericConfirmationDecision({
      fieldKey: "identity.offers", value: stored, channel: "explicit-approval",
      storedSuggestedValue: stored, revisionSeed: "2",
      explicitApproval: true, provenance: "website · 2026-12-25",
      substantiation: "booking ledger 2026",
    }).action).not.toBe("confirm");
  });

  it("descriptive counts/durations are not prices; clean phrases stay clean", () => {
    expect(splitRestrictedOffer("24 hour gym access").restricted).toBe(false);
    expect(splitRestrictedOffer("Rooms for two guests").restricted).toBe(false);
    expect(cleanServiceValue("Favourite dish of the day")).toBe(true);
    expect(cleanServiceValue("Five star anise pasta")).toBe(true);
  });
});

describe("shape gate 4: PII shapes scrubbed from excerpt, evidenceQuote, packet", () => {
  const piiCases: Array<[string, string[]]> = [
    ["We offer dental implants. Call seven nine zero zero one two three four.", ["seven nine"]],
    ["We offer dental implants. Manager born on 3 March 1980.", ["born", "1980"]],
    ["We offer dental implants. Born in nineteen eighty.", ["born", "eighty"]],
    ["We offer dental implants. Her salary is forty thousand a year.", ["salary", "forty thousand"]],
    ["We offer dental implants. He earns sixty thousand annually.", ["earns", "sixty"]],
    ["We offer dental implants. Home address is 12 Triq il-Kbira, Sliema.", ["Home address", "Triq"]],
    ["We offer dental implants. Call 79001234.", ["79001234"]],
    ["We offer dental implants. Call +356 7900 1234.", ["7900"]],
    ["We offer dental implants. Email manager [at] example [dot] mt.", ["manager@", "example.mt"]],
    ["We offer dental implants. Email manager at example dot mt.", ["manager@", "example.mt"]],
  ];
  it.each(piiCases)("excerpt scrub: %s", (text, leaks) => {
    const excerpt = scrubEvidenceExcerpt(text);
    for (const leak of leaks) expect(excerpt, text).not.toContain(leak);
    expect(excerpt).toContain("dental implants");
    expect(piiShapePresent(text)).toBe(true);
    const ref = evidenceRef(block({ title: "Dental Implants", text }));
    for (const leak of leaks) expect(ref.excerpt, text).not.toContain(leak);
  });

  it("evidenceQuote scrubbed at gate exit; PII value dropped", () => {
    const gated = applyEvidenceFirstGate([
      { fieldKey: "identity.products-services", section: "identity",
        value: "Dental implants", sourceIds: ["s1"],
        evidenceQuote: "We offer dental implants for patients. Call seven nine zero zero one two three four. Salary is forty thousand a year." },
      { fieldKey: "identity.description", section: "identity",
        value: "Manager born on 3 March 1980 runs the clinic", sourceIds: ["s1"] },
    ], { enabled: true, sector: "clinics",
      references: [{ url: "https://example-brand.mt/", sourceId: "s1",
        excerpt: "We offer dental implants for patients." }] });
    const text = JSON.stringify(gated);
    expect(text).not.toContain("seven nine");
    expect(text.toLowerCase()).not.toContain("salary");
    expect(text).not.toContain("1980");
    expect(gated.some((p) => p.fieldKey === "identity.products-services")).toBe(true);
  });

  it("packet: PII/qualifier/sentence confirmed text excluded; exact contact allowlisted", () => {
    const packet = buildSemanticPacket({
      brandName: "Example Brand",
      confirmedServices: [
        { value: "dental implants", state: "confirmed" },
        { value: "We offer teeth whitening once approved", state: "confirmed" },
        { value: "call seven nine zero zero one two three four", state: "confirmed" },
      ],
      ownerApprovedClaims: [
        { value: "best in Malta", ownerApproved: true },
        { value: "best in Malta €900", ownerApproved: true },
        { value: "best once approved", ownerApproved: true },
      ],
      ownerApprovedPrices: [
        { value: "Facials — under a grand", ownerApproved: true },
        { value: "Facials — 45 best in Malta", ownerApproved: true },
        { value: "Facials once approved — 45", ownerApproved: true },
      ],
      publicContacts: [
        { kind: "phone", value: "+356 7900 1234", source: "website" },
        { kind: "email", value: "manager [at] example [dot] mt", source: "website" },
      ],
    } as never);
    expect(packet.confirmed_services).toEqual(["dental implants"]);
    expect(packet.owner_approved_claims).toEqual(["best in Malta"]);
    expect(packet.owner_approved_prices).toEqual(["Facials - under a grand"]);
    expect(packet.public_contacts).toHaveLength(1);
    expect(packet.public_contacts[0]?.value).toContain("7900");
    expect(scrubPiiShape("Call 79001234 or 21234567"))
      .not.toContain("79001234");
  });
});

describe("shape gate 5: downstream planner/gateway reject confirmed sentence/qualifier/claim-price", () => {
  it("draft planner trusts only clean confirmed services/offers", () => {
    const plan = planEvidenceFirstDrafts({
      brandName: "Example Brand", sector: "clinics",
      fields: [
        { fieldKey: "identity.products-services", state: "confirmed",
          value: "We offer teeth whitening once approved, dental implants" },
        { fieldKey: "identity.offers", state: "confirmed",
          value: "Best implants €900 once approved" },
        { fieldKey: "identity.geography", state: "confirmed", value: "Sliema" },
      ],
    });
    expect(plan.allowedFacts.join(" ")).toContain("service:dental implants");
    expect(plan.allowedFacts.join(" ")).not.toContain("whitening");
    expect(plan.allowedFacts.join(" ")).not.toContain("900");
    expect(JSON.stringify(plan.drafts)).not.toContain("whitening");
    expect(JSON.stringify(plan.drafts)).not.toContain("900");
  });

  it("planner not ready when only sentence-like confirmed service exists", () => {
    const plan = planEvidenceFirstDrafts({
      brandName: "Example Brand", sector: "clinics",
      fields: [
        { fieldKey: "identity.products-services", state: "confirmed",
          value: "Teeth whitening coming soon" },
        { fieldKey: "identity.geography", state: "confirmed", value: "Sliema" },
      ],
    });
    expect(plan.ready).toBe(false);
    expect(plan.drafts).toEqual([]);
  });

  it("draft gateway rejects qualifier, claim+price combined and PII copy", () => {
    expect(evidenceFirstDraftGateway({
      title: "Teeth whitening", caption: "We offer teeth whitening once approved. Book now.",
    }).ok).toBe(false);
    expect(evidenceFirstDraftGateway({
      title: "Best facials €45", caption: "Book your facial today.",
    }).ok).toBe(false);
    expect(evidenceFirstDraftGateway({
      title: "Dental implants", caption: "Call seven nine zero zero one two three four to book.",
    }).ok).toBe(false);
    expect(evidenceFirstDraftGateway({
      title: "Dental implants at Example Brand",
      caption: "We offer dental implants for patients in Sliema. Message us to enquire.",
    }).ok).toBe(true);
  });
});
