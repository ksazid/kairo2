import { describe, expect, it } from "vitest";
import { deterministicFallbackAngles } from "./deterministic-angle-fallback";

const sample: Parameters<typeof deterministicFallbackAngles>[0] = {
      workspaceId: "workspace-1",
      brandId: "brand-1",
      idea: { id: "idea-1", title: "Verified performance" },
      research: {
        id: "research-1", workspaceId: "workspace-1", brandId: "brand-1", ideaId: "idea-1", summary: "Supported",
        evidence: [],
        claims: [
          { id: "claim-1", text: "Power is 45 PS.", classification: "fact", confidence: .9, evidenceStrength: "strong", verificationState: "supported", freshness: "fresh", evidenceIds: [], firstPersonAuthorization: "not-applicable" },
          { id: "claim-2", text: "Torque is 39 Nm.", classification: "fact", confidence: .9, evidenceStrength: "strong", verificationState: "supported", freshness: "fresh", evidenceIds: [], firstPersonAuthorization: "not-applicable" },
        ],
        unresolvedUncertainties: ["Road performance varies."], status: "ready", createdAt: "2026-08-22T15:00:00.000Z",
      },
    };
describe("deterministicFallbackAngles", () => {
  it("creates exactly two evidence-linked Instagram candidates without model output", () => {
    const angles = deterministicFallbackAngles(sample);
    expect(angles).toHaveLength(2);
    expect(angles.map((angle) => angle.supportingClaimIds)).toEqual([["claim-1"], ["claim-2"]]);
    expect(angles.every((angle) => angle.runtimeProvenance?.runtime === "deterministic-angle-fallback")).toBe(true);
  });

  it("uses only the remaining supported claim when the primary claim is rejected", () => {
    const angles = deterministicFallbackAngles({ ...sample, research: { ...sample.research, claims: [{ ...sample.research.claims[0]!, verificationState: "unresolved" }, sample.research.claims[1]!] } });
    expect(angles.map(angle => angle.supportingClaimIds)).toEqual([["claim-2"], ["claim-2"]]);
  });
  it("does not make misleading candidate angles when no claim is supported", () => {
    expect(() => deterministicFallbackAngles({ ...sample, research: { ...sample.research, claims: sample.research.claims.map(claim => ({ ...claim, verificationState: "unresolved" })) } })).toThrow(/Add a source that directly supports the idea/);
  });
});
