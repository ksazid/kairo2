import { describe, expect, it } from "vitest";
import { createResearchDossier } from "./research";
import type { TruthFinding } from "./review";
import { explainClaimFindings } from "./review-service";

const dossier = createResearchDossier({
  id: "research-one", workspaceId: "workspace-one", brandId: "brand-one", ideaId: "idea-one",
  summary: "Dealer fees were reported last year.",
  createdAt: "2026-04-04T12:00:00Z",
  unresolvedUncertainties: [],
  evidence: [
    { id: "original", sourceTitle: "Archived dealer fee list", sourceUrl: "https://example.com/archive", publishedAt: "2026-01-03T00:00:00Z", retrievedAt: "2026-04-04T10:00:00Z" },
    { id: "unrelated", sourceTitle: "Unrelated source", sourceUrl: "https://example.com/unrelated", retrievedAt: "2026-04-04T10:00:00Z" },
  ],
  claims: [{ id: "claim-stale", text: "The archived list says the dealer charged a specific fee.", classification: "fact", confidence: 0.9,
    evidenceStrength: "strong", verificationState: "supported", freshness: "stale", evidenceIds: ["original"], firstPersonAuthorization: "not-applicable" }],
});

describe("evidence explanations for blocking review findings", () => {
  it("records the exact claim and cited dates without inventing an expiry or exposing other sources", () => {
    const finding: TruthFinding = { code: "stale-evidence", severity: "hard-fail", claimId: "claim-stale", message: "Claim evidence is outside freshness policy" };
    expect(explainClaimFindings([finding], dossier)).toEqual([{
      ...finding,
      evidence: {
        text: "The archived list says the dealer charged a specific fee.",
        freshness: "stale",
        sources: [{ sourceTitle: "Archived dealer fee list", sourceUrl: "https://example.com/archive", publishedAt: "2026-01-03T00:00:00Z", retrievedAt: "2026-04-04T10:00:00Z" }],
      },
    }]);
  });

  it("leaves a missing claim unresolved and never augments a finding using unrelated evidence", () => {
    const unknown: TruthFinding = { code: "stale-evidence", severity: "hard-fail", claimId: "missing", message: "Claim evidence is outside freshness policy" };
    expect(explainClaimFindings([unknown], dossier)).toEqual([unknown]);
  });
});
