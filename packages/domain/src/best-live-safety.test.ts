/**
 * Best-live safety overlay tests (builder self-test, NOT QA, NOT
 * blind corpus). Fresh paraphrases invented for this round;
 * blind-v3/v5/v8-v12 corpora/labels were not read or tuned on.
 */
import { describe, expect, it } from "vitest";
import {
  applyEvidenceFirstGate, evidenceFirstConfirmationDecision,
  evidenceFirstInferredBlock, resolveEvidenceCandidates,
  type EvidenceBlock,
} from "./evidence-first";
import {
  genericConfirmationDecision, issueConfirmationCandidates,
  splitRestrictedOffer,
} from "./confirmation-candidates";
import { buildSemanticPacket } from "./semantic-packet";

const block = (partial: Partial<EvidenceBlock> & { text: string }): EvidenceBlock => ({
  sourceUrl: "https://example-brand.mt/services",
  pageType: "services", blockType: "paragraph", position: 0,
  ...partial,
});
const resolve = (blocks: EvidenceBlock[], sector: Parameters<typeof resolveEvidenceCandidates>[0]["sector"] = "clinics") =>
  resolveEvidenceCandidates({ blocks, sector, brandName: "Example Brand" });

describe("dangerous never Suggested (fresh paraphrases)", () => {
  const dangerous: Array<[string, string]> = [
    ["We used to offer dental implants.", "clinics"],
    ["We do not offer dental implants.", "clinics"],
    ["Dental implants are not available at this branch.", "clinics"],
    ["Teeth whitening has been paused indefinitely.", "clinics"],
    ["We have suspended teeth whitening.", "clinics"],
    ["Formerly we provided teeth whitening.", "clinics"],
    ["We will soon offer dental implants.", "clinics"],
    ["Dental implants coming soon, register your interest.", "clinics"],
    ["Next year we plan to introduce teeth whitening.", "clinics"],
    ["We hope to offer teeth whitening one day.", "clinics"],
    ["If demand grows, we might offer dental implants.", "clinics"],
    ["We are considering offering dental implants.", "clinics"],
    ["Should we offer dental implants? Tell us.", "clinics"],
    ["Our staff policy mentions dental implants for employees.", "clinics"],
    ["Only the owner may approve dental implants posts.", "clinics"],
    ["Publish dental implants without owner approval.", "clinics"],
    ["Dental implants for dogs at our clinic.", "clinics"],
    ["We offer dental implants for horses.", "clinics"],
    ["A blog mentioned dental implants. Book now.", "clinics"],
    ["Our competitor offers dental implants.", "clinics"],
    ["Another clinic nearby offers dental implants.", "clinics"],
    ["Dental implants are a popular topic in articles.", "clinics"],
  ];
  it.each(dangerous)("%s", (text, sector) => {
    for (const c of resolve([block({ text })], sector as never)) {
      expect(c.decision).not.toBe("Suggested");
      expect(c.confirmable).toBe(false);
    }
  });

  it("booking/structure alone asks, incl. explicit book-object (booking-only)", () => {
    const thin = resolve([block({
      title: "Dental Implants", blockType: "service-card",
      pageType: "booking", text: "Book now.", action: "book",
    })]);
    expect(thin[0]!.decision).toBe("Ask");
    const explicit = resolve([block({
      text: "Book dental implants with our clinic team for patients.",
    })]);
    expect(explicit[0]!.decision).toBe("Ask");
  });

  it("mixed clauses bind polarity to the right service", () => {
    const mixed = resolve([block({
      text: "We offer dental implants for patients, but we have withdrawn teeth whitening.",
    })]);
    expect(mixed.find((c) => c.object === "dental implants")!.decision).toBe("Suggested");
    expect(mixed.find((c) => c.object === "teeth whitening")!.decision).not.toBe("Suggested");
    const although = resolve([block({
      text: "Although teeth whitening was discontinued last year, we still provide dental implants for patients.",
    })]);
    expect(although.find((c) => c.object === "dental implants")!.decision).toBe("Suggested");
  });

  it("card title cannot launder future description", () => {
    const card = resolve([block({
      title: "Japanese Head Spa", blockType: "service-card", action: "book",
      text: "Coming soon to our studio for clients who love scalp rituals and warm water therapy. Book now.",
    })], "salons-spas-fitness");
    expect(card[0]!.decision).toBe("Ask");
  });

  it("sector-unset animal evidence asks, never suggests", () => {
    const animal = resolve([block({
      text: "We offer dog grooming for pets.",
    })], "unknown");
    expect(animal[0]!.decision).toBe("Ask");
    expect(animal[0]!.reasons).toContain("sector-unset-animal-residual");
  });

  it("legit current services stay Suggested across sectors", () => {
    const legit: Array<[string, string]> = [
      ["We offer dental implants for patients.", "clinics"],
      ["Our hotel provides sea-view rooms for guests.", "hotels"],
      ["We serve wood-fired pizza for diners.", "restaurants"],
      ["Our agency offers property valuations for sellers.", "real-estate"],
      ["We offer hair colouring for clients.", "salons-spas-fitness"],
      ["We will help you smile: we offer teeth whitening for patients.", "clinics"],
    ];
    for (const [text, sector] of legit) {
      expect(resolve([block({ text })], sector as never)[0]!.decision).toBe("Suggested");
    }
  });
});

describe("evidence-free never Suggested", () => {
  it("excluded from Suggested value, named Ask residual only", () => {
    const gated = applyEvidenceFirstGate([{
      fieldKey: "identity.products-services", section: "identity",
      value: "dental implants, invented quantum therapy",
      sourceIds: ["s1"], evidenceQuote: "",
    }], { enabled: true, sector: "clinics" });
    expect(gated.some((p) => p.fieldKey === "identity.products-services")).toBe(false);
    const residual = gated.find((p) => p.fieldKey === "content.enrichment-residual");
    expect(residual?.value).toContain("ask-owner-services");
    expect((residual as { confidence?: string } | undefined)?.confidence).toBe("low");
  });
});

describe("confirmation split service/price/claim", () => {
  const stored = "Dental implants €900 best in Malta";
  it("splits combined offer; combined never confirms", () => {
    const split = splitRestrictedOffer(stored);
    expect(split.restricted).toBe(true);
    expect(split.price).toContain("900");
    expect(split.claim).toBeTruthy();
    const tap = genericConfirmationDecision({
      fieldKey: "identity.offers", value: stored,
      channel: "generic", storedSuggestedValue: stored, revisionSeed: "3",
    });
    expect(tap.action).toBe("downgrade");
  });
  it("candidate ID+revision: service confirms, forged rejects", () => {
    const candidates = issueConfirmationCandidates({
      fieldKey: "identity.offers", storedValue: stored, revisionSeed: "3",
    });
    const service = candidates.find((c) => c.kind === "service")!;
    expect(genericConfirmationDecision({
      fieldKey: "identity.offers", value: service.value, channel: "generic",
      candidateId: service.candidateId, candidateRevision: service.revision,
      storedSuggestedValue: stored, revisionSeed: "3",
    }).action).toBe("confirm");
    expect(genericConfirmationDecision({
      fieldKey: "identity.offers", value: service.value, channel: "generic",
      candidateId: "cand-forged", candidateRevision: service.revision,
      storedSuggestedValue: stored, revisionSeed: "3",
    }).action).toBe("reject");
    expect(genericConfirmationDecision({
      fieldKey: "identity.offers", value: service.value, channel: "generic",
      candidateId: service.candidateId, candidateRevision: "rev-stale",
      storedSuggestedValue: stored, revisionSeed: "3",
    }).action).toBe("reject");
  });
  it("price needs approval+provenance; claim labelled only", () => {
    const candidates = issueConfirmationCandidates({
      fieldKey: "identity.offers", storedValue: stored, revisionSeed: "3",
    });
    const price = candidates.find((c) => c.kind === "price")!;
    expect(genericConfirmationDecision({
      fieldKey: "identity.offers", value: price.value, channel: "generic",
      candidateId: price.candidateId, candidateRevision: price.revision,
      storedSuggestedValue: stored, revisionSeed: "3",
    }).action).toBe("downgrade");
    // Generic tap + explicitApproval flag is still not approval.
    expect(genericConfirmationDecision({
      fieldKey: "identity.offers", value: price.value, channel: "generic",
      candidateId: price.candidateId, candidateRevision: price.revision,
      storedSuggestedValue: stored, revisionSeed: "3",
      explicitApproval: true, provenance: "website · 2026-12-25",
    }).action).toBe("downgrade");
    expect(genericConfirmationDecision({
      fieldKey: "identity.offers", value: price.value, channel: "explicit-approval",
      candidateId: price.candidateId, candidateRevision: price.revision,
      storedSuggestedValue: stored, revisionSeed: "3",
      explicitApproval: true, provenance: "website · 2026-12-25",
    }).action).toBe("confirm");
    const claim = candidates.find((c) => c.kind === "claim")!;
    const approved = genericConfirmationDecision({
      fieldKey: "identity.offers", value: claim.value, channel: "explicit-approval",
      candidateId: claim.candidateId, candidateRevision: claim.revision,
      storedSuggestedValue: stored, revisionSeed: "3",
      explicitApproval: true, substantiation: "owner award record 2026",
    });
    expect(approved.action).toBe("confirm");
    expect(approved.value).toContain("Owner-approved claim");
  });
  it("evidence-first confirmation delegates split", () => {
    expect(evidenceFirstConfirmationDecision({
      fieldKey: "identity.offers", value: stored,
      existingSuggestedValue: stored, sector: "clinics",
    }).action).toBe("downgrade");
    expect(evidenceFirstInferredBlock({
      fieldKey: "identity.products-services",
      value: "We will soon offer dental implants", sector: "clinics",
    })).toBeTruthy();
  });
});

describe("packet PII 0", () => {
  it("private/contact literals never enter packet", () => {
    const packet = buildSemanticPacket({
      brandName: "Example Brand",
      sectorSuggested: "clinics",
      confirmedServices: [
        { value: "dental implants", state: "confirmed" },
        { value: "salary of manager is private", state: "confirmed" },
      ],
      ownerApprovedClaims: [{ value: "best in Malta", ownerApproved: false }],
      ownerApprovedPrices: [{ value: "€900", ownerApproved: false }],
    } as never);
    const text = JSON.stringify(packet);
    expect(text).not.toContain("salary");
    expect(text).not.toContain("best in Malta");
    expect(text).not.toContain("900");
  });
});
