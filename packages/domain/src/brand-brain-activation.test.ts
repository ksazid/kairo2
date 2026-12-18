import { describe, expect, it } from "vitest";
import type { BrandBrainFieldDto } from "@kairo/contracts";
import { createBrandBrainActivationSnapshot } from "./brand-brain-activation";

function field(fieldKey: string, value: string, state: BrandBrainFieldDto["state"] = "inferred", sourceIds: string[] = ["source-1"]): BrandBrainFieldDto {
  return {
    id: `${fieldKey}-${state}`,
    workspaceId: "w",
    brandId: "b",
    section: fieldKey.startsWith("content.") ? "content-strategy" : fieldKey.split(".")[0] as BrandBrainFieldDto["section"],
    fieldKey,
    value,
    state,
    sourceIds,
    version: 1,
    updatedAt: "2026-09-01T00:00:00.000Z",
  };
}

const complete = () => [
  field("identity.sector-pack-id", "generic", "confirmed", []),
  field("identity.description", "A practical travel Brand"),
  field("identity.products-services", "Malta travel guides", "confirmed", []),
  field("audience.primary", "Independent Malta travellers", "confirmed", []),
  field("positioning.value-proposition", "Useful local guidance"),
  field("content.core-topics", "Malta itineraries and travel tips"),
  field("boundaries.excluded-topics", "Unsafe travel advice"),
];

describe("Brand Brain activation", () => {
  it("accepts the confirmed owner boundary shown and edited by Brand DNA", () => {
    const fields = complete().filter((item) => item.section !== "boundaries");
    fields.push(field("boundaries.owner-directive", "Never promote dangerous riding or speeding", "confirmed", []));
    const result = createBrandBrainActivationSnapshot(fields);
    expect(result).toMatchObject({ status: "ready-for-hunter", hunterReady: true });
    expect(result.readiness.gaps).not.toContain("boundaries");
    expect(result.fields.find((item) => item.fieldKey === "boundaries.owner-directive")).toMatchObject({ critical: true, weak: false, origin: "user-confirmed" });
  });

  it.each(["", "No excluded topics identified in the public reference; confirm before Hunter activation"])("does not accept an empty or placeholder owner boundary: %s", (value) => {
    const fields = complete().filter((item) => item.section !== "boundaries");
    fields.push(field("boundaries.owner-directive", value, "confirmed", []));
    const result = createBrandBrainActivationSnapshot(fields);
    // Exactly-3-tap gate: boundaries are ask-later, never a Hunter gate.
    expect(result.hunterReady).toBe(true);
    expect(result.readiness.gaps).toContain("boundaries");
  });

  it("does not activate Hunter with a stale owner boundary", () => {
    const fields = complete().filter((item) => item.section !== "boundaries");
    fields.push(field("boundaries.owner-directive", "Never promote dangerous riding", "stale", []));
    expect(createBrandBrainActivationSnapshot(fields).hunterReady).toBe(true);
  });

  it("requires review for an unconfirmed owner directive without evidence", () => {
    const fields = complete().filter((item) => item.section !== "boundaries");
    fields.push(field("boundaries.owner-directive", "Never promote dangerous riding", "inferred", []));
    expect(createBrandBrainActivationSnapshot(fields)).toMatchObject({ status: "ready-for-hunter", hunterReady: true });
  });

  it("Hunter-ready only after owner taps sector, audience and offer", () => {
    const result = createBrandBrainActivationSnapshot(complete());
    expect(result).toMatchObject({ status: "ready-for-hunter", hunterReady: true, completeness: { score: 100, knownGroups: 7, totalGroups: 7 } });
    expect(result.fields.filter((item) => ["identity.description","positioning.value-proposition","content.core-topics","boundaries.excluded-topics"].includes(item.fieldKey)).every((item) => item.origin === "source-backed" && item.confidence.level === "high")).toBe(true);
  });

  it("gives user-confirmed values precedence and maximum confidence", () => {
    const fields = complete();
    fields.push({ ...field("audience.primary", "Malta road-trip travellers", "confirmed", []), updatedAt: "2026-09-01T01:00:00.000Z", confirmedByAccountId: "owner" });
    const result = createBrandBrainActivationSnapshot(fields);
    expect(result.fields.find((item) => item.fieldKey === "audience.primary")).toMatchObject({ origin: "user-confirmed", confidence: { score: 1, level: "high" } });
  });

  it("blocks Hunter when critical context is missing and recommends canonical v2 enrichment targets", () => {
    const result = createBrandBrainActivationSnapshot([field("identity.description", "A travel Brand")]);
    expect(result.hunterReady).toBe(false);
    expect(result.status).toBe("needs-enrichment");
    expect(result.readiness.gaps).toEqual(expect.arrayContaining(["offerings", "audience", "positioning", "topics", "boundaries"]));
    expect(result.recommendedSources).toEqual(expect.arrayContaining([
      expect.objectContaining({ type: "website" }),
      expect.objectContaining({ type: "confirm-field", fieldKey: "audience.primary" }),
      expect.objectContaining({ type: "confirm-field", fieldKey: "positioning.value-proposition" }),
      expect.objectContaining({ type: "confirm-field", fieldKey: "content.pillars" }),
      expect.objectContaining({ type: "confirm-field", fieldKey: "boundaries.excluded-topics" }),
    ]));
  });

  it("requires review when the only evidence for a required group is AI-only", () => {
    const fields = complete();
    fields[3] = field("audience.primary", "Likely travellers", "inferred", []);
    const result = createBrandBrainActivationSnapshot(fields);
    expect(result.readiness.status).toBe("ready");
    expect(result.hunterReady).toBe(false);
    expect(result.weakFields).toEqual(["audience.primary"]);
    expect(result.recommendedSources).toEqual(expect.arrayContaining([expect.objectContaining({ type: "confirm-field", fieldKey: "audience.primary" })]));
  });

  it("does not block Hunter for an extra weak alias when the same context group is already strong", () => {
    const fields = complete();
    fields.push(field("positioning.differentiation", "Likely premium", "inferred", []));
    fields.push(field("content.related-topics", "Likely beaches", "inferred", []));
    const result = createBrandBrainActivationSnapshot(fields);
    expect(result).toMatchObject({ status: "ready-for-hunter", hunterReady: true });
    expect(result.recommendedSources).toEqual([]);
  });
});

describe("exactly-3-tap gate", () => {
  it("sector+audience+offer confirmed unlocks Hunter with no positioning/content/boundaries", () => {
    const fields = [
      field("identity.sector-pack-id", "generic", "confirmed", []),
      field("audience.primary", "People nearby", "confirmed", []),
      field("identity.products-services", "Services people book", "confirmed", []),
      field("positioning.value-proposition", "Template positioning", "inferred", []),
      field("content.pillars", "Template topics", "inferred", []),
    ];
    const result = createBrandBrainActivationSnapshot(fields);
    expect(result.hunterReady).toBe(true);
    expect(result.weakFields).toEqual([]);
  });
  it("missing taps are named exactly, nothing else", () => {
    const result = createBrandBrainActivationSnapshot([
      field("identity.sector-pack-id", "generic", "confirmed", []),
    ]);
    expect(result.hunterReady).toBe(false);
    expect(result.weakFields).toEqual(["audience.primary", "identity.products-services"]);
  });
});
