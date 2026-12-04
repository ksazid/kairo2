import { describe, expect, it } from "vitest";
import { buildClaimRecovery, claimRecoveryChoices } from "./claim-recovery";
import type { Campaign, ContentAsset, ContentVersion } from "./campaign";
import type { Claim, ResearchDossier } from "./research";

const stale = { id: "stale", text: "The service costs ten euros.", freshness: "stale", verificationState: "supported", evidenceIds: ["archive"], firstPersonAuthorization: "not-applicable", confidence: 0.9, classification: "fact", evidenceStrength: "strong" } satisfies Claim;
const fresh = { ...stale, id: "fresh", text: "The current price list separates labour from parts.", freshness: "fresh", evidenceIds: ["latest"] } satisfies Claim;
const scope = {
  campaign: { id: "c", workspaceId: "w", brandId: "b", ideaId: "i", researchId: "r", supportingClaimIds: ["stale", "fresh"], angleId: "a", name: "Service costs", objective: "Help readers", status: "draft", createdAt: "2026-04-04T10:00:00Z" } satisfies Campaign,
  asset: { id: "asset", campaignId: "c", workspaceId: "w", brandId: "b", channel: "linkedin", format: "text", audience: "Owners", topic: "Service costs", hookType: "question", cta: "Save this", supportingClaimIds: ["stale", "fresh"], currentVersion: 3, status: "draft", createdAt: "2026-04-04T10:00:00Z" } satisfies ContentAsset,
  parent: { id: "version-3", assetId: "asset", campaignId: "c", workspaceId: "w", brandId: "b", version: 3, parentVersionId: "version-2", supportingClaimIds: ["stale"], content: JSON.stringify({ caption: stale.text, subtitle: "Old price: €10" }), actor: "user", action: "manual-edit", createdAt: "2026-04-04T10:00:00Z", libraryAssetRefs: [] } satisfies ContentVersion,
  dossier: { id: "r", workspaceId: "w", brandId: "b", ideaId: "i", summary: "Pricing research", status: "ready", createdAt: "2026-04-04T10:00:00Z", unresolvedUncertainties: [], claims: [stale, fresh], evidence: [{ id: "archive", sourceTitle: "Archive", sourceUrl: "https://example.com/archive", retrievedAt: "2026-04-04T10:00:00Z" }, { id: "latest", sourceTitle: "Current price list", sourceUrl: "https://example.com/current", retrievedAt: "2026-04-04T10:00:00Z" }] } satisfies ResearchDossier,
};

describe("claim-recovery draft planning", () => {
  it("rebuilds the whole copy from fresh scoped evidence without copying stale caption or hidden fields", () => {
    const recovered = buildClaimRecovery(scope, { mode: "replace", claimId: "fresh" });
    expect(recovered.supportingClaimIds).toEqual(["fresh"]);
    expect(recovered.content).toContain(fresh.text);
    expect(recovered.content).not.toMatch(/ten euros|€10|subtitle/);
    expect(JSON.parse(scope.parent.content)).toMatchObject({ subtitle: "Old price: €10" });
  });

  it("supports a clean claim-free draft but never drops evidence while leaving the old claim in copy", () => {
    const recovered = buildClaimRecovery(scope, { mode: "remove" });
    expect(recovered.supportingClaimIds).toEqual([]);
    expect(recovered.content).not.toMatch(/ten euros|€10/);
  });

  it("rejects stale/foreign replacements, studio assets, noncurrent versions and contradictory duplicates", () => {
    expect(() => buildClaimRecovery(scope, { mode: "replace", claimId: "stale" })).toThrow(/supported, fresh/);
    expect(() => buildClaimRecovery(scope, { mode: "replace", claimId: "other-brand" })).toThrow(/supported, fresh/);
    expect(claimRecoveryChoices({ ...scope, asset: { ...scope.asset, format: "carousel" } })).toBeUndefined();
    expect(claimRecoveryChoices({ ...scope, parent: { ...scope.parent, version: 2 } })).toBeUndefined();
    expect(claimRecoveryChoices({ ...scope, dossier: { ...scope.dossier, id: "wrong-research" } })).toBeUndefined();
    const duplicate = { ...fresh, text: "Latest: THE SERVICE costs ten euros." };
    expect(claimRecoveryChoices({ ...scope, dossier: { ...scope.dossier, claims: [stale, duplicate] } })?.replacements).toEqual([]);
  });
});
