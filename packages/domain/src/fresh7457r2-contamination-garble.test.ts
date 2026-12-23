import { describe, expect, it } from "vitest";
import type { BrandBrainFieldDto } from "@kairo/contracts";
import type { BrandBrainProposal } from "./brand-brain-bootstrap";
import {
  boundaryClaimPhrases, cleanBrandFieldProposals, crossBrandName,
  isJunkClaimPhrase, isTruncatedClaim,
} from "./brand-field-cleanup";
import {
  evaluateDraftAdmission, evaluateFieldAdmission,
} from "./admission-eval";
import {
  hasGarbleToken, isGarbleClaimPhrase, isGarbleToken, isTruncatedFinalToken,
  repairGarbleText, repairGarbleToken,
} from "./extraction-quality-gate";
import {
  displayBrandName, hasTestShaLabel, stripTestShaLabel,
} from "./brand-brain-wiring";
import { evaluateBrandDnaReadiness } from "./brand-dna-readiness";
import { projectBrainFields } from "./shadow-core";

/** Fresh 7457f5b r2 defects: Kempinski drafts contained the
 *  foreign brand Ta' Cenc; claims garble "proces" (truncated) and
 *  "BlackNovember" (concatenated); TEST strip leaked bare
 *  "TEST Kempinski" / "TEST r2 Hotel - Kempinski". */

const proposal = (
  fieldKey: string, value: string,
  section: BrandBrainProposal["section"] = "identity",
): BrandBrainProposal => ({
  section, fieldKey, value, sourceIds: ["s1"],
  evidence: "quote-derived", evidenceQuote: value,
});
const readinessField = (fieldKey: string, value: string): BrandBrainFieldDto => ({
  id: fieldKey, workspaceId: "w", brandId: "b",
  section: fieldKey.split(".")[0] as BrandBrainFieldDto["section"],
  fieldKey, value, state: "inferred", sourceIds: ["s"], version: 1,
  updatedAt: "2026-12-23T00:00:00.000Z",
});

describe("fresh7457r2 foreign proper-name gate", () => {
  it("detects Ta' Cenc as foreign for Kempinski in every shape", () => {
    expect(crossBrandName("Ta' Cenc tours", "Kempinski")).toBe("Ta' Cenc");
    expect(crossBrandName("Dinner at Ta' Cenc tonight", "Kempinski")).toBe("Ta' Cenc");
    expect(crossBrandName("Cenc Hotel stays", "Kempinski")).toBeTruthy();
    expect(crossBrandName("Hotel Juliani stays", "Kempinski")).toBeTruthy();
    expect(crossBrandName("Julian's spa ritual", "Kempinski")).toBe("Julian");
    // Maltese dictionary words after Ta'/Tal- are venue names, not
    // vocabulary (recurrence 2026-12-23); own brand still passes.
    expect(crossBrandName("Dinner at Ta' Nenu tonight", "Kempinski")).toBe("Ta' Nenu");
    expect(crossBrandName("Dinner at Tal-Familja tonight", "Kempinski")).toBe("Tal-Familja");
    expect(crossBrandName("Dinner at Tal-Familja tonight", "Tal-Familja")).toBeUndefined();
  });

  it("localities and title-case common vocabulary pass", () => {
    for (const value of [
      "St Julian's, Malta", "Ta' Xbiex, Malta", "Mellieha, Malta",
      "San Lawrenz, Gozo", "Santa Venera, Malta", "Ta' Qali crafts",
      "The Meadow Collection", "Black November Sale", "Book Now",
      "Women's leather bags", "Couples and Families",
      "Kempinski Hotel San Lawrenz", "Sunset views over Mellieha Bay",
    ]) {
      expect(crossBrandName(value, "Kempinski"), value).toBeUndefined();
    }
    expect(crossBrandName("The Meadow Collection", "Cambridge Satchel"))
      .toBeUndefined();
  });

  it("own brand, domain and confirmed text allow the name", () => {
    expect(crossBrandName("Ta' Cenc tours", "Ta' Cenc")).toBeUndefined();
    expect(crossBrandName("Ta' Nenu ftira", "Ta' Nenu")).toBeUndefined();
    expect(crossBrandName("ForteDent Clinic", "ForteDent")).toBeUndefined();
    expect(crossBrandName("GozoEstates Malta", "GozoEstates")).toBeUndefined();
    expect(crossBrandName("Ta' Cenc tours", "Kempinski", undefined,
      { confirmedText: "Owner confirmed Ta' Cenc partnership" })).toBeUndefined();
    expect(crossBrandName("Kempinski stays", "Hotel", "kempinski"))
      .toBeUndefined();
  });

  it("cleanBrandFieldProposals drops Ta' Cenc from products/offers/audience/geography/claims", () => {
    const cleaned = cleanBrandFieldProposals([
      proposal("identity.products-services",
        "Spa treatments, Ta' Cenc tours, Rooftop pool"),
      proposal("identity.offers",
        "Spa day pass — EUR 45 (website · 2026-12-23); Ta' Cenc dinner — EUR 60 (website · 2026-12-23)"),
      proposal("audience.primary", "Couples and families visiting Ta' Cenc", "audience"),
      proposal("identity.geography", "Ta' Cenc, Gozo"),
      proposal("boundaries.claims-to-avoid",
        "Verify before repeating: best hotel in Gozo; Ta' Cenc guaranteed", "boundaries"),
    ], { brandName: "Kempinski" });
    const all = cleaned.map((p) => `${p.value} ${p.evidenceQuote ?? ""}`).join(" | ");
    expect(all).not.toMatch(/Cenc/);
    // Clean segments survive; foreign-only fields drop whole.
    expect(cleaned.find((p) => p.fieldKey === "identity.products-services")?.value)
      .toMatch(/Spa treatments/);
    expect(cleaned.find((p) => p.fieldKey === "identity.offers")?.value)
      .toMatch(/Spa day pass/);
    expect(cleaned.find((p) => p.fieldKey === "identity.geography"))
      .toBeUndefined();
    expect(cleaned.find((p) => p.fieldKey === "boundaries.claims-to-avoid")?.value)
      .toMatch(/best hotel in gozo/i);
  });

  it("evidenced multiword offerings pass, evidenced apostrophe foreign name does not", () => {
    // Distributor brands evidenced on the brand's own site are
    // offerings; Ta' Cenc mentioned in evidence is still foreign.
    expect(crossBrandName("Husqvarna Motorcycles", "Fapi Motors", undefined,
      { evidencedText: "distributor of KTM, Husqvarna and GASGAS motorcycles" }))
      .toBeUndefined();
    expect(crossBrandName("Ta' Cenc tours", "Kempinski", undefined,
      { evidencedText: "nearby Ta' Cenc cliffs and tours" })).toBe("Ta' Cenc");
    expect(crossBrandName("Amsterdam, Netherlands", "Diar")).toBeUndefined();
    expect(crossBrandName("Afternoon Tea, Sunday Roast", "Manouche"))
      .toBeUndefined();
  });

  it("cleanBrandFieldProposals keeps locality fields", () => {
    const cleaned = cleanBrandFieldProposals([
      proposal("identity.geography", "St Julian's, Malta"),
      proposal("identity.products-services", "Mellieha Bay tours, Spa treatments"),
    ], { brandName: "Kempinski" });
    expect(cleaned.find((p) => p.fieldKey === "identity.geography")?.value)
      .toContain("St Julian's");
    expect(cleaned.find((p) => p.fieldKey === "identity.products-services")?.value)
      .toMatch(/Mellieha/);
  });

  it("evaluateDraftAdmission repairs foreign name in headline/caption/CTA (a879), competitor claim blocks", () => {
    for (const draft of [
      { title: "Ta' Cenc vibes await" },
      { caption: "Sunset dinner at Ta' Cenc tonight" },
      { cta: "Book at Ta' Cenc" },
    ]) {
      const ev = evaluateDraftAdmission(draft, { brandName: "Kempinski" });
      expect(ev.verdict, JSON.stringify(draft)).toBe("repair");
      expect(ev.slots[0]?.reasons).toContain("foreign-brand-repaired");
      expect(ev.slots[0]?.repairedValue).not.toMatch(/Ta' Cenc/);
    }
    // Own brand + localities admit; confirmed text allows the name.
    expect(evaluateDraftAdmission(
      { title: "Kempinski stays in San Lawrenz, Gozo" },
      { brandName: "Kempinski", geography: "San Lawrenz, Gozo" },
    ).verdict).toBe("admit");
    expect(evaluateDraftAdmission(
      { caption: "Dinner at Ta' Cenc tonight" },
      { brandName: "Kempinski", confirmedText: "Ta' Cenc partnership confirmed" },
    ).verdict).not.toBe("block");
    expect(evaluateDraftAdmission(
      { caption: "Better than Ta' Cenc for sunset dinners" },
      { brandName: "Kempinski" }).verdict).toBe("block");
    // Backward compatible: no identity context, no foreign gate.
    expect(evaluateDraftAdmission({ title: "Ta' Cenc vibes await" }).verdict)
      .not.toBe("block");
  });
});

describe("fresh7457r2 token garble", () => {
  it("camel split when both halves are dictionary/month/season words", () => {
    expect(isGarbleToken("BlackNovember")).toBe(true);
    expect(repairGarbleToken("BlackNovember")).toBe("Black November");
    expect(repairGarbleText("BlackNovember sale")).toBe("Black November sale");
    expect(isGarbleToken("SummerSale")).toBe(true);
    expect(repairGarbleToken("blacknovember")).toBe("black november");
    expect(hasGarbleToken("Our BlackNovember offer")).toBe(true);
  });

  it("truncated final token in claims phrases", () => {
    expect(isGarbleToken("proces")).toBe(true);
    expect(isTruncatedFinalToken("best maker proces")).toBe(true);
    expect(isTruncatedClaim("best maker proces")).toBe(true);
    expect(isJunkClaimPhrase("best maker proces")).toBe(true);
    expect(isGarbleClaimPhrase("best maker proces")).toBe(true);
    expect(isJunkClaimPhrase("BlackNovember guaranteed")).toBe(true);
  });

  it("Maltese words and legit concatenated brand names pass", () => {
    for (const token of [
      "ftira", "Ggantija", "pastizzi", "ForteDent", "Yes2Health",
      "GozoEstates", "process", "experience", "treatment", "Kempinski",
    ]) {
      expect(isGarbleToken(token), token).toBe(false);
    }
    expect(isTruncatedFinalToken("traditional Maltese ftira")).toBe(false);
    expect(isTruncatedFinalToken("best hotel in Malta")).toBe(false);
    expect(isTruncatedClaim("handmade in Gozo")).toBe(false);
  });

  it("claims surfaces align: cleanup repairs BlackNovember, drops proces", () => {
    expect(boundaryClaimPhrases("best BlackNovember sale"))
      .toContain("best black november sale");
    expect(boundaryClaimPhrases("best maker proces")).toEqual([]);
    const [claims] = cleanBrandFieldProposals([
      proposal("boundaries.claims-to-avoid",
        "Verify before repeating: best BlackNovember sale; best maker proces",
        "boundaries"),
    ], { brandName: "Kempinski" });
    expect(claims?.value).toMatch(/black november/i);
    expect(claims?.value).not.toMatch(/BlackNovember|proces/);
  });

  it("admission claims: BlackNovember repairs, proces blocks, clean admits", () => {
    const repaired = evaluateFieldAdmission("boundaries.claims-to-avoid",
      "Verify before repeating: BlackNovember guaranteed");
    expect(repaired.verdict).toBe("repair");
    expect(repaired.repairedValue).toMatch(/Black November/);
    expect(evaluateFieldAdmission("boundaries.claims-to-avoid",
      "Verify before repeating: best maker proces").verdict).toBe("block");
    expect(evaluateFieldAdmission("boundaries.claims-to-avoid",
      "Verify before repeating: best hotel in Gozo").verdict).toBe("admit");
  });

  it("draft copy: BlackNovember headline repairs, proces caption blocks", () => {
    const repaired = evaluateDraftAdmission(
      { title: "BlackNovember Sale at Kempinski" }, { brandName: "Kempinski" });
    expect(repaired.verdict).toBe("repair");
    expect(repaired.slots[0]?.repairedValue).toMatch(/Black November/);
    expect(evaluateDraftAdmission(
      { caption: "Behind the scenes of our maker proces" },
      { brandName: "Kempinski" }).verdict).toBe("block");
    // Completed sentence ending in a real word that is also a
    // prefix of a longer vocab word ("manual." -> "manually")
    // is owner copy, not truncated slicing (CI migrated-pg).
    expect(evaluateDraftAdmission(
      { caption: "Check the pressure while the tyres are cold. See the owner’s manual." },
      { brandName: "Fixture sources" }).verdict).not.toBe("block");
  });

  it("readiness and shadow-core use the same claims garble set", () => {
    for (const garbled of [
      "Verify before repeating: BlackNovember guaranteed",
      "Verify before repeating: best maker proces",
    ]) {
      const result = evaluateBrandDnaReadiness([
        readinessField("boundaries.claims-to-avoid", garbled),
      ]);
      expect(result.gaps, garbled).toContain("boundaries");
      expect(projectBrainFields([
        { fieldKey: "boundaries.claims-to-avoid", value: garbled, state: "inferred" },
      ])).toEqual([]);
    }
    const clean = "Verify before repeating: best hotel in Gozo";
    expect(evaluateBrandDnaReadiness([
      readinessField("boundaries.claims-to-avoid", clean),
    ]).gaps).not.toContain("boundaries");
    expect(projectBrainFields([
      { fieldKey: "boundaries.claims-to-avoid", value: clean, state: "inferred" },
    ])).toHaveLength(1);
  });
});

describe("fresh7457r2 TEST strip single source", () => {
  it("strips bare and round-labelled TEST brand names", () => {
    expect(stripTestShaLabel("TEST Kempinski")).toBe("Kempinski");
    expect(stripTestShaLabel("TEST r2 Hotel - Kempinski")).toBe("Kempinski");
    expect(stripTestShaLabel("Welcome to TEST Kempinski, book now"))
      .toBe("Welcome to Kempinski, book now");
    expect(stripTestShaLabel("Stays at TEST r2 Kempinski Hotel"))
      .toBe("Stays at Kempinski Hotel");
    expect(displayBrandName("TEST Kempinski")).toBe("Kempinski");
    expect(displayBrandName("TEST r2 Hotel - Kempinski")).toBe("Kempinski");
  });

  it("keeps lowercase blood test and TEST DRAFT distinct", () => {
    expect(stripTestShaLabel("Your blood test results, explained"))
      .toBe("Your blood test results, explained");
    expect(stripTestShaLabel("TEST DRAFT")).toBe("TEST DRAFT");
    expect(hasTestShaLabel("TEST DRAFT")).toBe(false);
    expect(hasTestShaLabel("Your blood test results")).toBe(false);
  });

  it("hasTestShaLabel is exactly strip-changes-value", () => {
    for (const value of [
      "TEST Kempinski", "TEST r2 Hotel - Kempinski",
      "TEST f069237 Hotel - The George", "TEST — Kempinski",
      "Welcome to TEST Kempinski",
    ]) {
      expect(hasTestShaLabel(value), value).toBe(true);
    }
    for (const value of ["Kempinski", "  Kempinski  ", "Kempinski Hotel"]) {
      expect(hasTestShaLabel(value), value).toBe(false);
    }
  });

  it("displayBrandName never falls back to the raw TEST label", () => {
    expect(displayBrandName("TEST")).toBe("");
    expect(displayBrandName("TEST r2 Hotel -")).toBe("");
    expect(displayBrandName("")).toBe("");
  });

  it("shadow read projection cleans bare TEST rows", () => {
    const projected = projectBrainFields([
      { fieldKey: "identity.name", value: "TEST Kempinski", state: "inferred" },
      { fieldKey: "identity.description", value: "Stays at TEST Kempinski", state: "inferred" },
    ]);
    expect(projected.map((f) => f.value)).toEqual([
      "Kempinski", "Stays at Kempinski",
    ]);
  });
});
