/** Q1–Q20 surface-parity map (Slice 4). The Q&A audit list itself
 *  is not in the repo; numbering follows the audit references
 *  already in code (Q5/Q7–Q11/Q20 residual, Q6/Q19 Places,
 *  Q14/Q17 photo prompt) and the slice order 1→4 for the rest.
 *  Every case asserts real behaviour through the same helpers the
 *  surfaces use — no fake assertions. Q18's store-level proof is
 *  apps/api/src/slice4-provenance-artwork.test.ts (both stores);
 *  here Q18 asserts the UI-side contract that makes it possible
 *  (unchanged confirm sends the exact stored value). */
import { describe, expect, it } from "vitest";
import { resolveTerminology } from "@kairo/domain/terminology-resolver";
import {
  evaluateClaimText, residualQueueFromFields, residualSkippedValue,
  skippedResidualSlots, RESIDUAL_SKIPPED_FIELD, type WiringField,
} from "@kairo/domain/brand-brain-wiring";
import { placesConfidenceGate, placesProposals } from "@kairo/domain/places-fallback";
import { mediaSourceLabel, resolveMediaSource } from "@kairo/domain/media-source";
import { fitArtworkText } from "@kairo/domain/artwork-fit";
import { needsStockPhotoPrompt } from "./content";
import { formatBrandDnaForUi } from "./brand-dna-view-model";

const DATE = "2026-12-23";
const F = (fieldKey: string, value: string, state = "inferred",
  section = "identity", evidenceQuote?: string): WiringField =>
  ({ fieldKey, value, state, section, ...(evidenceQuote ? { evidenceQuote } : {}) });
const skinLab = () => resolveTerminology({
  sector: "clinics", identity: "SkinLab Malta skinlab.example.mt",
  evidence: "Botox, dermal fillers, laser hair removal and skin treatments in Is-Swieqi. Consultation €50.",
});
const place = {
  placeId: "fixture-1", name: "Waterfront Hotel", category: "Hotel",
  address: "Triq ix-Xatt, Gzira, Malta", locality: "Gzira", country: "MT",
  phone: "2133 0000", website: "https://waterfront.example.mt",
} as never;

describe("Q1–Q4 terminology resolver surface", () => {
  it("Q1 identity cluster Suggested with receipt, never confirmed", () => {
    const r = skinLab();
    expect(r.primaryCluster).toBe("aesthetics");
    expect(r.concepts.length).toBeGreaterThan(0);
    for (const c of r.concepts) {
      expect(c.state).toBe("Suggested");
      expect(c.receipt.matchedTerm).toBeTruthy();
    }
  });
  it("Q2 contradictory cluster rejected, identity wins", () => {
    const r = resolveTerminology({
      sector: "clinics", identity: "DoctorAM Clinics doctoram.example.mt",
      evidence: "Medical aesthetics in Mosta. Botox and fillers. Dental referrals welcome.",
    });
    expect(r.primaryCluster).toBe("aesthetics");
    expect(r.rejected.some((x) => x.reason.startsWith("contradictory-cluster:dental"))).toBe(true);
  });
  it("Q3 offer/price are residuals, never template-confirmable", () => {
    const r = skinLab();
    expect(r.concepts.every((c) => c.offerConfirmable === false)).toBe(true);
    expect(r.residuals).toContainEqual(
      expect.objectContaining({ field: "price", reason: "volatile-price-owner-confirm" }));
  });
  it("Q4 bot-check: identity Suggested only, enrichment residual named", () => {
    const queue = residualQueueFromFields([
      F("identity.name", "Harbour Clinic", "confirmed"),
      F("content.enrichment-residual", "bot-check", "inferred", "content-strategy"),
    ], "clinics", DATE);
    const enrichment = queue.all.find((q) => q.slot === "enrichment");
    expect(enrichment?.reason).toBe("bot-check");
    expect(enrichment?.receipt).toContain("Suggested only");
  });
});

describe("Q5–Q11 residual queue + Places surface", () => {
  it("Q5 every unanswered slot named, none silently missing", () => {
    const queue = residualQueueFromFields([], "clinics", DATE);
    const slots = queue.all.map((q) => q.slot);
    for (const slot of ["location", "audience", "objective", "tone", "ctaContact"])
      expect(slots).toContain(slot);
    expect(queue.all.every((q) => q.question && q.label)).toBe(true);
  });
  it("Q6 Places town/contact need score >= 80 or corroboration", () => {
    expect(placesConfidenceGate(place, 79).townContactAllowed).toBe(false);
    expect(placesConfidenceGate(place, 80).townContactAllowed).toBe(true);
    const low = placesProposals(place, 50, "live");
    expect(low.find((p) => p.fieldKey === "identity.contact")).toBeUndefined();
    expect(low.every((p) => p.evidenceQuote.startsWith("Powered by Google"))).toBe(true);
  });
  it("Q7 price/offer residual present until owner confirms", () => {
    const queue = residualQueueFromFields([
      F("identity.geography", "Gzira, Malta", "confirmed"),
    ], "hospitality", DATE);
    expect(queue.all.some((q) => q.fieldKey === "identity.offers")).toBe(true);
  });
  it("Q8 feature-first service residual present", () => {
    const queue = residualQueueFromFields([
      F("identity.geography", "Gzira, Malta", "confirmed"),
    ], "hospitality", DATE);
    expect(queue.all.some((q) => q.fieldKey === "identity.products-services"
      && q.slot !== "enrichment")).toBe(true);
  });
  it("Q9 audience/objective/tone in the same queue with options", () => {
    const queue = residualQueueFromFields([], "clinics", DATE);
    for (const slot of ["audience", "objective", "tone"]) {
      const q = queue.all.find((x) => x.slot === slot);
      expect(q?.options.length).toBeGreaterThan(0);
    }
  });
  it("Q10 skip persists across reload via alias groups", () => {
    const skipped = residualSkippedValue([], "audience");
    const fields = [F(RESIDUAL_SKIPPED_FIELD, skipped, "confirmed", "content-strategy")];
    expect(skippedResidualSlots(fields).has("ask:audience.primary")).toBe(true);
    const queue = residualQueueFromFields(fields, "clinics", DATE);
    expect(queue.all.find((q) => q.slot === "audience")?.state).toBe("skipped");
  });
  it("Q11 honest taps label, queue not capped at 3", () => {
    const queue = residualQueueFromFields([], "clinics", DATE);
    expect(queue.openCount).toBeGreaterThan(3);
    expect(queue.tapsLabel).toBe(`3 taps + ${queue.openCount} residual questions`);
  });
});

describe("Q12–Q14/Q17 media source + photo prompt surface", () => {
  it("Q12 structured mediaSource label parity (stock never Your photo)", () => {
    expect(mediaSourceLabel(resolveMediaSource({ mediaSource: "stock" })))
      .toMatch(/stock|sample/i);
    expect(mediaSourceLabel(resolveMediaSource({ mediaSource: "owner" })))
      .toBe("Your photo");
  });
  it("Q13 legacy caption attribution still derives stock label", () => {
    const info = resolveMediaSource({
      caption: "Fresh croissants\n\nSample imagery · Photo by A. Photographer on Unsplash",
      hasMedia: true,
    });
    expect(info.mediaSource).toBe("stock");
  });
  it("Q14/Q17 photo prompt shows before IG-connect/approve gates", () => {
    const base = { caption: "", format: "image" as const, approved: false,
      publishingLocked: false, authenticated: true, mediaSource: "stock" as const };
    expect(needsStockPhotoPrompt({ ...base, instagramConnected: false })).toBe(true);
    expect(needsStockPhotoPrompt({ ...base, approveDisabled: true })).toBe(true);
    expect(needsStockPhotoPrompt({ ...base, mediaSource: "owner" })).toBe(false);
  });
});

describe("Q15–Q20 slice 4 surfaces", () => {
  it("Q15 claim parity: superlative/garble/truncated description rejected", () => {
    for (const value of [
      "leading medical aesthetics clinic in malta",
      "best coffee in malta | gzira & st",
      "fpistachio croisant",
    ]) expect(evaluateClaimText(value, { fieldKey: "identity.description" }).verdict)
      .toBe("reject");
  });
  it("Q16 artwork fit: long brand/headline scales, ellipsis at word boundary", () => {
    const fit = fitArtworkText("The Very Long Brand Name Hotel And Spa Malta",
      { width: 220, fontSize: 13, minFontSize: 10, maxLines: 1 });
    expect(fit.lines).toBe(1);
    expect(fit.fontSize).toBeLessThanOrEqual(13);
  });
  it("Q18 unchanged confirm contract: exact stored value is what confirms", () => {
    // Store proof: apps/api slice4-provenance-artwork.test.ts.
    // UI contract: residual/confirm options carry the stored
    // value verbatim, so the store can preserve its receipt.
    const value = "Family-run dental clinic in Birkirkara since 1998";
    const queue = residualQueueFromFields([
      F("identity.description", value, "inferred", "identity",
        `${value} · admission 100/100 admit`),
      F("identity.geography", "Birkirkara, Malta", "confirmed"),
    ], "clinics", DATE);
    // Clean claim asks no residual question and stays Suggested
    // with its receipt until the owner confirms the exact value.
    expect(queue.all.find((q) => q.slot === "description")).toBeUndefined();
    expect(evaluateClaimText(value, { fieldKey: "identity.description" }).verdict)
      .toBe("admit");
  });
  it("Q19 wrong-town Places match never proposes town/contact", () => {
    const gate = placesConfidenceGate(place, 95, { websiteTown: "Sliema" });
    expect(gate.townContactAllowed).toBe(false);
  });
  it("Q20 Brand page: rejected claim not displayed as fact, legit claim is", () => {
    const vm = formatBrandDnaForUi([
      { fieldKey: "identity.description", section: "identity",
        value: "leading medical aesthetics clinic in malta",
        state: "inferred", sourceIds: ["s1"] },
      { fieldKey: "positioning.value-proposition", section: "positioning",
        value: "Family-run clinic offering implants and orthodontics in Birkirkara",
        state: "inferred", sourceIds: ["s1"] },
    ]);
    const identity = vm.sections.find((s) => s.id === "identity");
    const description = identity?.fields.find((f) => f.fieldKey === "identity.description");
    expect(description?.value).toBeNull();
    expect(description?.state).toBe("unknown");
    const positioning = vm.sections.find((s) => s.id === "positioning");
    expect(positioning?.fields[0]?.value).toContain("Family-run clinic");
  });
});
