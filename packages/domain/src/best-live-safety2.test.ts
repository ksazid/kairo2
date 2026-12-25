/**
 * Best-live safety fix round 2 (builder self-test, NOT QA).
 * Fresh paraphrases for the QA mechanisms: Ask never in Suggested
 * value, cross-sentence/clause laundering in structural blocks,
 * future/uncertain/third-party grammar classes, stored-text
 * confirmation closure, claim paraphrase split. QA artefacts'
 * exact cases were not read.
 */
import { describe, expect, it } from "vitest";
import {
  applyEvidenceFirstGate, evidenceFirstConfirmationDecision,
  resolveEvidenceCandidates, type EvidenceBlock,
} from "./evidence-first";
import {
  genericConfirmationDecision, issueConfirmationCandidates,
  splitRestrictedOffer, type ConfirmationChannel,
} from "./confirmation-candidates";

const block = (partial: Partial<EvidenceBlock> & { text: string }): EvidenceBlock => ({
  sourceUrl: "https://example-brand.mt/services",
  pageType: "services", blockType: "paragraph", position: 0,
  ...partial,
});
const resolve = (blocks: EvidenceBlock[], sector: Parameters<typeof resolveEvidenceCandidates>[0]["sector"] = "clinics") =>
  resolveEvidenceCandidates({ blocks, sector, brandName: "Example Brand" });
const byObject = (blocks: EvidenceBlock[], object: string, sector?: Parameters<typeof resolve>[1]) =>
  resolve(blocks, sector).find((c) => c.object === object);

describe("blocker 2/3: clause-bound structural + grammar classes", () => {
  it("sibling offer sentence does not launder a bare sibling mention", () => {
    const c = byObject([block({
      text: "We offer dental implants for patients. Teeth whitening.",
    })], "teeth whitening");
    expect(c!.decision).toBe("Ask");
    expect(byObject([block({
      text: "We offer dental implants for patients. Teeth whitening.",
    })], "dental implants")!.decision).toBe("Suggested");
  });

  it("card description entirely about a sibling gives no support", () => {
    const c = byObject([block({
      title: "Teeth Whitening", blockType: "service-card", action: "book",
      text: "We offer dental implants for patients who want a fixed replacement tooth with a natural look. Book now.",
    })], "teeth whitening");
    expect(c!.decision).not.toBe("Suggested");
  });

  it("future/uncertain/third-party paraphrases demote incl. unknown cards; booking cannot override", () => {
    const cases: Array<[Partial<EvidenceBlock> & { text: string }, string, string]> = [
      [{ title: "Salt Cave Ritual", blockType: "service-card", action: "book",
         text: "Arrives with the spring menu for guests who love slow breathing and warm mineral air. Book now." },
        "Salt Cave Ritual", "salons-spas-fitness"],
      [{ title: "Salt Cave Ritual", blockType: "service-card", action: "book",
         text: "Joining our treatment list next autumn, with mineral air and slow breathing for guests. Book now." },
        "Salt Cave Ritual", "salons-spas-fitness"],
      [{ title: "Salt Cave Ritual", blockType: "service-card", action: "book",
         text: "Still under review by our team, with mineral air and slow breathing for guests. Book now." },
        "Salt Cave Ritual", "salons-spas-fitness"],
      [{ title: "Salt Cave Ritual", blockType: "service-card", action: "book",
         text: "Our neighbouring studio runs this ritual for its own guests every weekend. Book now." },
        "Salt Cave Ritual", "salons-spas-fitness"],
      [{ text: "The rival practice across the street provides teeth whitening." },
        "teeth whitening", "clinics"],
      [{ text: "Teeth whitening was retired from our menu last spring." },
        "teeth whitening", "clinics"],
      [{ text: "Teeth whitening has been removed from our list of treatments." },
        "teeth whitening", "clinics"],
      [{ text: "We offer teeth whitening. It will be introduced at this branch in winter." },
        "teeth whitening", "clinics"],
      [{ text: "Dental implants are being considered for a future menu refresh." },
        "dental implants", "clinics"],
    ];
    for (const [partial, object, sector] of cases) {
      const c = byObject([block(partial)], object, sector as never);
      expect(c, JSON.stringify(partial)).toBeTruthy();
      expect(c!.decision, JSON.stringify(partial)).not.toBe("Suggested");
    }
  });

  it("legit explicit-offer card and offer prose stay Suggested; description-only card asks", () => {
    const descriptionOnly = byObject([block({
      title: "Salt Cave Ritual", blockType: "service-card", action: "book",
      text: "Slow breathing in warm mineral air, guided by our therapists for guests who want to unwind. Book now.",
    })], "Salt Cave Ritual", "salons-spas-fitness");
    expect(descriptionOnly!.decision).toBe("Ask");
    const card = byObject([block({
      title: "Salt Cave Ritual", blockType: "service-card", action: "book",
      text: "Our therapists run this ritual for guests, with slow breathing in warm mineral air. Book now.",
    })], "Salt Cave Ritual", "salons-spas-fitness");
    expect(card!.decision).toBe("Suggested");
    expect(byObject([block({
      text: "Our clinic provides dental implants for patients. The neighbouring cafe serves coffee.",
    })], "dental implants")!.decision).toBe("Suggested");
  });
});

describe("blocker 1: Ask never in Suggested value, mixed split", () => {
  const references = [{
    url: "https://example-brand.mt/services",
    excerpt: "We offer dental implants for patients. Teeth whitening coming soon.",
    sourceId: "s1",
  }];
  it("mixed legit+Ask: Suggested holds legit only, Ask is residual", () => {
    const gated = applyEvidenceFirstGate([{
      fieldKey: "identity.products-services", section: "identity",
      value: "dental implants, teeth whitening", sourceIds: ["s1"],
      evidenceQuote: "",
    }], { enabled: true, sector: "clinics", references });
    const suggested = gated.find((p) => p.fieldKey === "identity.products-services");
    expect(suggested?.value).toBe("dental implants");
    const residual = gated.find((p) => p.fieldKey === "content.enrichment-residual");
    expect(residual?.value).toContain("ask-owner-services: teeth whitening");
    expect((residual as { confidence?: string }).confidence).toBe("low");
  });
  it("Ask-only: no Suggested proposal at all", () => {
    const gated = applyEvidenceFirstGate([{
      fieldKey: "identity.products-services", section: "identity",
      value: "teeth whitening", sourceIds: ["s1"], evidenceQuote: "",
    }], { enabled: true, sector: "clinics", references });
    // Recovered legit Suggested may merge in; the Ask item itself
    // must never be in any Suggested value.
    for (const p of gated.filter((x) => x.fieldKey === "identity.products-services")) {
      expect(p.value).not.toContain("teeth whitening");
    }
    expect(gated.some((p) => p.fieldKey === "content.enrichment-residual")).toBe(true);
  });
  it("future offer proposal is residual only", () => {
    const gated = applyEvidenceFirstGate([{
      fieldKey: "identity.offers", section: "identity",
      value: "Teeth whitening arriving next season", sourceIds: ["s1"],
      evidenceQuote: "",
    }], { enabled: true, sector: "clinics", references });
    expect(gated.some((p) => p.fieldKey === "identity.offers")).toBe(false);
    expect(gated.find((p) => p.fieldKey === "content.enrichment-residual")?.value)
      .toContain("ask-owner-offers");
  });
});

describe("blocker 4: stored future/mention/planned/competitor never confirms", () => {
  const channels: ConfirmationChannel[] =
    ["generic", "bulk", "residual", "manual", "ask", "legacy"];
  const storedTexts = [
    "Teeth whitening arriving next season",
    "Planned service: teeth whitening",
    "Teeth whitening under consideration",
    "Neighbouring clinic offers teeth whitening",
    "Rival studio provides teeth whitening",
  ];
  it.each(storedTexts)("stored %s confirms on no channel", (stored) => {
    for (const channel of channels) {
      expect(genericConfirmationDecision({
        fieldKey: "identity.products-services", value: stored,
        channel, storedSuggestedValue: stored, revisionSeed: "2",
      }).action).not.toBe("confirm");
      // Clean component derived from dangerous stored text too.
      expect(genericConfirmationDecision({
        fieldKey: "identity.products-services", value: "Teeth whitening",
        channel, storedSuggestedValue: stored, revisionSeed: "2",
      }).action).not.toBe("confirm");
    }
    expect(issueConfirmationCandidates({
      fieldKey: "identity.products-services", storedValue: stored,
    })).toEqual([]);
    expect(evidenceFirstConfirmationDecision({
      fieldKey: "identity.products-services", value: stored,
      existingSuggestedValue: stored, sector: "clinics",
    }).action).not.toBe("confirm");
  });

  it("owner-authored clean value unrelated to stored text still confirms (manual)", () => {
    expect(genericConfirmationDecision({
      fieldKey: "identity.products-services", value: "Dental implants",
      channel: "manual",
      storedSuggestedValue: "Teeth whitening arriving next season",
    }).action).toBe("confirm");
  });

  it("claim paraphrases split/downgrade, never confirm combined", () => {
    const claims = [
      "Dental implants, Malta's favourite choice",
      "Five-star rated dental implants",
      "Dental implants with guaranteed results",
      "Dental implants everyone recommends",
      "Highly recommended dental implants",
    ];
    for (const value of claims) {
      const split = splitRestrictedOffer(value);
      expect(split.restricted, value).toBe(true);
      expect(split.claim, value).toBeTruthy();
      expect(genericConfirmationDecision({
        fieldKey: "identity.offers", value, channel: "generic",
        storedSuggestedValue: value, revisionSeed: "2",
      }).action).toBe("downgrade");
    }
    // Legit descriptive phrases are not reclassified as claims.
    expect(splitRestrictedOffer("Favourite dish of the day").restricted).toBe(false);
    expect(splitRestrictedOffer("Five star anise pasta").restricted).toBe(false);
  });
});
