import { DomainValidationError } from "./index";
import type { Campaign, ContentAsset, ContentVersion } from "./campaign";
import type { ResearchDossier } from "./research";

type Scope = { campaign: Campaign; asset: ContentAsset; parent: ContentVersion; dossier: ResearchDossier };
export type ClaimRecoveryChoice = { mode: "remove" } | { mode: "replace"; claimId: string };

export function claimRecoveryChoices({ campaign, asset, parent, dossier }: Scope) {
  // Existing studio projects can embed the rejected claim in a slide, video,
  // voiceover or cover. Do not treat a caption-only change as fixing them.
  if (!["text", "image", "post", "static"].includes(asset.format.trim().toLowerCase())) return undefined;
  if (campaign.researchId !== dossier.id || campaign.ideaId !== dossier.ideaId ||
    campaign.brandId !== dossier.brandId || campaign.workspaceId !== dossier.workspaceId ||
    asset.campaignId !== campaign.id || asset.brandId !== campaign.brandId || asset.workspaceId !== campaign.workspaceId ||
    parent.assetId !== asset.id || parent.campaignId !== campaign.id || parent.brandId !== campaign.brandId ||
    parent.workspaceId !== campaign.workspaceId || parent.version !== asset.currentVersion) return undefined;

  const claims = new Map(dossier.claims.map((claim) => [claim.id, claim]));
  if (!parent.supportingClaimIds.some((id) => claims.get(id)?.freshness !== "fresh")) return undefined;

  const allowed = new Set(asset.supportingClaimIds);
  const knownEvidence = new Set(dossier.evidence.map(({ id }) => id));
  const nonfreshText = parent.supportingClaimIds.flatMap((id) => {
    const claim = claims.get(id);
    return claim && claim.freshness !== "fresh" ? [normalizeClaimText(claim.text)] : [];
  });
  const replacements = dossier.claims.filter((claim) =>
    allowed.has(claim.id) &&
    claim.freshness === "fresh" &&
    claim.verificationState === "supported" &&
    claim.firstPersonAuthorization === "not-applicable" &&
    claim.evidenceIds.length > 0 &&
    claim.evidenceIds.every((id) => knownEvidence.has(id)) &&
    nonfreshText.every((stale) => !normalizeClaimText(claim.text).includes(stale)),
  ).map(({ id, text }) => ({ id, text }));
  return { replacements, clearsMedia: Boolean(parent.libraryAssetRefs?.length) };
}

/** Rebuild the public copy instead of just dropping an ID. The old version is
 * immutable, and no existing media or review can be reused by this revision. */
export function buildClaimRecovery(scope: Scope, choice: ClaimRecoveryChoice) {
  const available = claimRecoveryChoices(scope);
  if (!available) throw new DomainValidationError("Claim recovery is not available for this content version.");
  if (choice?.mode === "remove") {
    return {
      content: "What would you verify before deciding? Open the original source, check its publication date, and compare what it says with what you need to know today. Save these checks for your next decision.",
      supportingClaimIds: [] as string[],
    };
  }
  if (choice?.mode === "replace") {
    const choiceClaim = available.replacements.find(({ id }) => id === choice.claimId);
    if (!choiceClaim) throw new DomainValidationError("Choose a supported, fresh claim from this draft's research.");
    return { content: `${choiceClaim.text}\n\nCheck the source before applying this to your own situation. Save this note for your next decision.`, supportingClaimIds: [choiceClaim.id] };
  }
  throw new DomainValidationError("Choose how to recover this claim.");
}

function normalizeClaimText(value: string) {
  return value.normalize("NFKC").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
}
