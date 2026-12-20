import { describe, expect, it } from "vitest";
import { deterministicHunterAngles, deterministicHunterDossier, hunterDevelopmentFallbackEligible } from "./hunter-deterministic-development";

describe("hunter deterministic development", () => {
  it("is eligible for provider unavailable and insufficient sources, not other errors", () => {
    expect(hunterDevelopmentFallbackEligible(Object.assign(new Error("Model provider returned 429"), { statusCode: 429 }))).toBe(true);
    expect(hunterDevelopmentFallbackEligible(new Error("Research has insufficient relevant evidence: 1/2"))).toBe(true);
    expect(hunterDevelopmentFallbackEligible(new Error("Explicit Research evidence is not sufficiently relevant: 0/1"))).toBe(true);
    expect(hunterDevelopmentFallbackEligible(new Error("database connection failed"))).toBe(false);
    expect(hunterDevelopmentFallbackEligible("nope")).toBe(false);
  });

  it("dossier invents no evidence or claims", () => {
    const dossier = deterministicHunterDossier({
      workspaceId: "w", brandId: "b",
      idea: { id: "idea-1", title: "Dental check-ups and hygiene in Malta: what happens at your first visit" },
      createdAt: "2026-12-20T00:00:00.000Z",
    });
    expect(dossier.evidence).toEqual([]);
    expect(dossier.claims).toEqual([]);
    expect(dossier.unresolvedUncertainties[0]).toMatch(/verify/i);
    expect(dossier.runtimeProvenance?.runtime).toBe("deterministic-hunter-development");
  });

  it("angles carry no supporting claims and match requested format first", () => {
    const angles = deterministicHunterAngles({
      workspaceId: "w", brandId: "b",
      idea: { id: "idea-1", title: "Why regular dental check-ups matter" },
      format: "image",
    });
    expect(angles).toHaveLength(2);
    expect(angles[0]?.recommendedFormat).toBe("image");
    expect(angles.every((angle) => angle.supportingClaimIds.length === 0)).toBe(true);
  });
});
describe("batch2 questions garble",()=>{
 it("Questions angle clean, garbled title sector phrase",()=>{
  const a=deterministicHunterAngles({workspaceId:"w",brandId:"b",idea:{id:"i",title:"Questions hotel guests in Malta ask about: Seasonal menu highlights: dishes, chef, dining"},format:"image",sector:"hospitality"});
  expect(a.map(x=>x.title).join(" ")).not.toMatch(/hotel guests|Seasonal menu highlights:/i);
  expect(a[1]?.title).toBe("Questions to ask before you book");
 });
});
