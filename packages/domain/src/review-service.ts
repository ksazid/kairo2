import { automaticPublishingBlock, automaticPublishingMediaBlock, publishingTypeForFormat, readEditorialBriefFromPremise, type EditorialDraftScope } from "@kairo/contracts";
import { editorialComplianceFindings, seatFitEvidenceFinding } from "./editorial-compliance";
import { publicCopyFindings } from "./publishable-copy";
import {
  buildReviewEvidence,
  deterministicContentFindings,
  normalizeCriticResult,
  type BrandEvidenceField,
  type ReviewEvidence,
} from "./content-quality";
import { randomUUID } from "node:crypto";
import { ConcurrencyConflictError, DomainValidationError, ResourceNotFoundError } from "./index";
import type { CampaignRepository } from "./campaign-service";
import { appendContentVersion } from "./campaign";
import { buildClaimRecovery, claimRecoveryChoices, type ClaimRecoveryChoice } from "./claim-recovery";
import type { ResearchRepository } from "./research-service";
import type { ResearchDossier } from "./research";
import { reviewableVideoProjectContent } from "./video-project";
import {
  approveContentVersion,
  completeContentReview,
  evaluateTruthGate,
  requestContentReview,
  type ApprovalDestination,
  type ContentApproval,
  type ContentReview,
  type CriticResult,
  type TruthFinding,
  type ReviewClaimProvenance,
} from "./review";

export type ApprovedCarouselReviewCopy = {
  coverHook: string;
  cta: string;
  slides: Array<{ headline: string; body: string }>;
  exactImport?: {renderVersionId:string;mediaFingerprint:string};
};

export interface ReviewRepository {
  getApprovedCarouselReviewCopy?(accountId: string, brandId: string, campaignId: string, assetId: string, versionId: string): Promise<ApprovedCarouselReviewCopy | null>;
  saveReview(accountId: string, review: ContentReview): Promise<ContentReview>;
  getLatestReview(accountId: string, brandId: string, assetId: string): Promise<ContentReview | null>;
  saveApproval(accountId: string, approval: ContentApproval): Promise<ContentApproval>;
  getApproval(accountId: string, brandId: string, assetId: string): Promise<ContentApproval | null>;
  getApprovalForDestination(accountId: string, brandId: string, assetId: string, destination: ApprovalDestination): Promise<ContentApproval | null>;
  listApprovals(accountId: string, brandId: string, assetId: string): Promise<ContentApproval[]>;
}

export type ReviewPresentation = {
  channel: import("./campaign").ContentChannel;
  format: string;
  audience?: string;
};

export interface CriticEvaluationPort {
  evaluate(input: {
    workspaceId: string;
    brandId: string;
    versionId: string;
    content: string;
    supportingClaims: Array<{ id: string; text: string; verificationState: string; freshness: string; evidence: Array<{ sourceUrl: string; sourceTitle: string }> }>;
    brandContextVersion: string;
    editorial?: EditorialDraftScope;
    carousel?: ApprovedCarouselReviewCopy;
    presentation?: ReviewPresentation;
    /** Confirmed brand voice/examples, objective and intended CTA. */
    evidence?: ReviewEvidence;
  }): Promise<CriticResult>;
}

export class ReviewService {
  constructor(
    private readonly campaigns: CampaignRepository,
    private readonly research: ResearchRepository,
    private readonly reviews: ReviewRepository,
    private readonly critic: CriticEvaluationPort,
    private readonly now: () => Date = () => new Date(),
    private readonly brandBrain?: (accountId: string, brandId: string) => Promise<BrandEvidenceField[]>,
  ) {}

  async review(
    accountId: string,
    brandId: string,
    campaignId: string,
    assetId: string,
    input: { expectedVersion: number; brandContextVersion: string; revisionCycle: number },
  ): Promise<ContentReview> {
    const detail = await this.campaigns.getCampaign(accountId, brandId, campaignId);
    if (!detail) throw new ResourceNotFoundError("Campaign not found");
    const entry = detail.assets.find((x) => x.asset.id === assetId);
    if (!entry) throw new ResourceNotFoundError("Content Asset not found");
    if (entry.asset.currentVersion !== input.expectedVersion) throw new ConcurrencyConflictError("Content Version is stale");
    const version = entry.versions.at(-1);
    if (!version) throw new ResourceNotFoundError("Content Version not found");
    // An approved exact version is locked: re-review must never overwrite the
    // review the approval points at, nor re-call the paid critic.
    const [existingReview, approvals] = await Promise.all([
      this.reviews.getLatestReview?.(accountId, brandId, assetId) ?? Promise.resolve(null),
      this.reviews.listApprovals?.(accountId, brandId, assetId) ?? Promise.resolve([]),
    ]);
    if (approvals.some((approval) => approval.versionId === version.id)) {
      if (existingReview?.versionId === version.id) return existingReview;
      throw new ConcurrencyConflictError("This version is approved and locked. Save a new version to review changed copy.");
    }

    const bundle = detail.campaign.ideaId ? await this.research.getIdeaBundle(accountId, brandId, detail.campaign.ideaId) : null;
    if (detail.campaign.ideaId && !bundle?.research) throw new ResourceNotFoundError("Campaign Research not found");
    const claims = new Map((bundle?.research?.claims ?? []).map((claim) => [claim.id, claim]));
    const claimUses = version.supportingClaimIds.map((id) => {
      const claim = claims.get(id);
      return {
        claimId: id,
        factual: claim?.classification === "fact",
        supported: claim?.verificationState === "supported",
        fresh: claim?.freshness === "fresh",
        firstPerson: claim?.firstPersonAuthorization !== "not-applicable",
        brandAuthorized: claim?.firstPersonAuthorization === "authorized",
        attributionRequired: false,
        attributionPresent: false,
      };
    });
    const scope = {
      workspaceId: detail.campaign.workspaceId,
      brandId,
      campaignId,
      assetId,
      versionId: version.id,
      version: version.version,
    };
    // Confirmed brand voice/examples/objective/CTA evidence for the critic.
    // A brand-brain read failure degrades to "no voice evidence", which the
    // deterministic post-filter treats as advisory rather than blocking.
    const brandFields = this.brandBrain
      ? await this.brandBrain(accountId, brandId).catch(() => [] as BrandEvidenceField[])
      : [];
    const evidence = buildReviewEvidence(brandFields, {
      objective: detail.campaign.objective,
      topic: entry.asset.topic,
      audience: entry.asset.audience,
      cta: entry.asset.cta,
    });
    const deterministic = deterministicContentFindings({
      channel: entry.asset.channel,
      format: entry.asset.format,
      content: version.content,
      evidence,
      supportingClaimTexts: version.supportingClaimIds.flatMap((id) => {
        const claim = claims.get(id);
        return claim ? [claim.text] : [];
      }),
    });
    const prohibitedDetected = deterministic
      .filter((finding) => finding.code === "prohibited-brand-language")
      .map((finding) => finding.message.replace(/^Remove the prohibited wording “|” and save a new version\.$/g, ""));
    const truth = evaluateTruthGate({ ...scope, claimUses, prohibitedBrandLanguage: prohibitedDetected });
    const research = bundle?.research;
    if (research) truth.findings = explainClaimFindings(truth.findings, research);
    const editorial = bundle ? readEditorialBriefFromPremise(bundle.idea.premise) : undefined;
    if (research && (editorial || research.runtimeProvenance?.runtime === "verified-carousel-source-v1")) truth.editorialClaims = reviewClaimProvenance(version.supportingClaimIds, research);
    const requestedAt = this.now().toISOString();
    if (!truth.passed) {
      return this.reviews.saveReview(accountId, {
        id: randomUUID(),
        ...scope,
        status: "revision-required",
        truth,
        revisionCycle: input.revisionCycle,
        requestedAt,
        completedAt: this.now().toISOString(),
      });
    }
    const pending = requestContentReview({ id: randomUUID(), ...scope, truth, requestedAt });
    const copyFindings = [...publicCopyFindings(entry.asset.channel, version.content), ...editorialComplianceFindings(editorial, version.content),
      ...deterministic.filter((finding) => finding.code !== "prohibited-brand-language" &&
        !publicCopyFindings(entry.asset.channel, version.content).some((existing) => existing.code === finding.code))];
    const supportedFacts = version.supportingClaimIds.flatMap((id) => {
      const claim = claims.get(id);
      return claim?.classification === "fact" && claim.verificationState === "supported" && claim.freshness === "fresh" ? [claim.text] : [];
    });
    const checkSeatFit = (copy: string) => {
      const finding = seatFitEvidenceFinding(editorial, copy, supportedFacts, "claim-summaries");
      if (finding && !copyFindings.some(existing => existing.code === finding.code)) copyFindings.push(finding);
    };
    checkSeatFit(version.content);
    const isInstagramCarousel = entry.asset.channel === "instagram" && entry.asset.format.trim().toLowerCase() === "carousel";
    const requiresLockedSlides = isInstagramCarousel && Boolean(this.reviews.getApprovedCarouselReviewCopy);
    const carousel = requiresLockedSlides
      ? await this.reviews.getApprovedCarouselReviewCopy!(accountId, brandId, campaignId, assetId, version.id) : null;
    if (requiresLockedSlides && !carousel) {
      copyFindings.push({ code: "missing-approved-carousel-slides", severity: "revision", message: "Render and approve the slides for this exact draft, then run readiness review again." });
    }
    if (carousel) {
      const slideText = [carousel.coverHook, ...carousel.slides.flatMap(slide => [slide.headline, slide.body]), carousel.cta].join("\n");
      checkSeatFit(slideText);
      for (const finding of editorialComplianceFindings(editorial, slideText)) {
        if (!copyFindings.some(existing => existing.code === finding.code && existing.message === finding.message)) copyFindings.push(finding);
      }
      // The CTA may live on the final slide rather than in the caption.
      const slideFindings = deterministicContentFindings({
        channel: "manual", format: "carousel", content: slideText,
        evidence: { ...evidence, intendedCta: carousel.cta, ctaRequired: true },
      }).filter((finding) => ["prohibited-brand-language", "missing-required-cta"].includes(finding.code));
      for (const finding of slideFindings) {
        if (finding.code === "missing-required-cta" &&
          copyFindings.some((existing) => existing.code === "missing-required-cta")) continue;
        if (!copyFindings.some(existing => existing.code === finding.code && existing.message === finding.message)) copyFindings.push(finding);
      }
      if (!slideFindings.some((finding) => finding.code === "missing-required-cta")) {
        const captionCta = copyFindings.findIndex((finding) => finding.code === "missing-required-cta");
        if (captionCta >= 0) copyFindings.splice(captionCta, 1);
      }
    }
    const missingImage = entry.asset.channel === "instagram" && ["image", "post", "static"].includes(entry.asset.format.toLowerCase()) && !version.libraryAssetRefs?.some(ref => ref.kind === "image");
    if (missingImage) copyFindings.push({code:"missing-production-media",severity:"revision",message:"Add an approved image from the asset library before approving this Instagram post."});
    // A format/media combination the destination cannot publish must fail
    // readiness here, not after Approve & Lock has trapped the version.
    if (entry.asset.channel === "instagram" || entry.asset.channel === "facebook") {
      const publishType = publishingTypeForFormat(entry.asset.format);
      const formatBlock = automaticPublishingBlock(entry.asset.channel, publishType);
      if (formatBlock) copyFindings.push({code:"unsupported-publishing-format",severity:"revision",message:`${formatBlock} Create a corrected copy in a supported format; approving this version would lock it without a way to publish.`});
      const mediaBlock = automaticPublishingMediaBlock(entry.asset.channel, publishType,
        (version.libraryAssetRefs ?? []).filter(ref => ref.kind === "image").map(ref => ref.mimeType));
      if (mediaBlock) copyFindings.push({code:"unsupported-publishing-media",severity:"revision",message:mediaBlock});
    }
    if (copyFindings.some((finding) => finding.severity === "revision")) return this.reviews.saveReview(accountId, completeContentReview({review: pending,critic:{passed:false,score:0,findings:copyFindings.filter((finding) => finding.severity === "revision")},revisionCycle:input.revisionCycle,completedAt:this.now().toISOString()}));
    const format = entry.asset.format.trim().toLowerCase();
    const audience = entry.asset.audience?.trim();
    const presentation: ReviewPresentation = { channel: entry.asset.channel, format, ...(audience && audience !== "Not specified" ? { audience } : {}) };
    const critic = await this.critic.evaluate({
      workspaceId: scope.workspaceId,
      brandId,
      versionId: version.id,
      content: reviewableVideoProjectContent(version.content, {
        workspaceId: scope.workspaceId,
        brandId,
        campaignId,
        assetId,
      }),
      supportingClaims: version.supportingClaimIds.map((id) => {
        const claim = claims.get(id);
        return {
          id,
          text: claim?.text ?? "",
          verificationState: claim?.verificationState ?? "unresolved",
          freshness: claim?.freshness ?? "unknown",
          evidence: (claim?.evidenceIds ?? []).flatMap((evidenceId) => {
            const source = research?.evidence.find((item) => item.id === evidenceId);
            return source ? [{ sourceUrl: source.sourceUrl, sourceTitle: source.sourceTitle }] : [];
          }),
        };
      }),
      brandContextVersion: input.brandContextVersion,
      presentation,
      evidence,
      ...(carousel ? { carousel } : {}),
      ...(editorial ? { editorial } : {}),
    });
    const normalized = normalizeCriticResult(critic, {
      evidence,
      channel: entry.asset.channel,
      format,
      carousel: Boolean(carousel),
    });
    const merged = {
      ...normalized,
      findings: [...normalized.findings, ...copyFindings.filter(
        (finding) => !normalized.findings.some((existing) => existing.code === finding.code))],
    };
    return this.reviews.saveReview(
      accountId,
      completeContentReview({ review: pending, critic: merged, revisionCycle: input.revisionCycle, completedAt: this.now().toISOString() }),
    );
  }

  async approve(
    accountId: string,
    brandId: string,
    campaignId: string,
    assetId: string,
    input: { expectedVersion: number; destination: ApprovalDestination },
  ): Promise<ContentApproval> {
    const detail = await this.campaigns.getCampaign(accountId, brandId, campaignId);
    if (!detail) throw new ResourceNotFoundError("Campaign not found");
    const entry = detail.assets.find((x) => x.asset.id === assetId);
    if (!entry) throw new ResourceNotFoundError("Content Asset not found");
    if (entry.asset.currentVersion !== input.expectedVersion) throw new ConcurrencyConflictError("Content Version is stale");
    // Never lock a version into a destination/format that cannot publish it.
    // LinkedIn/manual approvals stay allowed for manual use.
    if (input.destination.channel === "instagram" || input.destination.channel === "facebook") {
      if (entry.asset.channel !== input.destination.channel)
        throw new DomainValidationError("The publishing destination must match the saved content channel.");
      const publishType = publishingTypeForFormat(entry.asset.format);
      const formatBlock = automaticPublishingBlock(input.destination.channel, publishType);
      if (formatBlock) throw new DomainValidationError(`${formatBlock} Create a corrected copy in a supported format instead of approving this version.`);
      const mediaBlock = automaticPublishingMediaBlock(input.destination.channel, publishType,
        (entry.versions.at(-1)?.libraryAssetRefs ?? []).filter(ref => ref.kind === "image").map(ref => ref.mimeType));
      if (mediaBlock) throw new DomainValidationError(mediaBlock);
    }
    const currentVersionId = entry.versions.at(-1)?.id ?? "";
    const existing = await this.reviews.getApprovalForDestination(accountId, brandId, assetId, input.destination);
    if (existing && existing.versionId === currentVersionId) return existing;
    const review = await this.reviews.getLatestReview(accountId, brandId, assetId);
    if (!review) throw new ResourceNotFoundError("Passed Content Review not found");
    return this.reviews.saveApproval(
      accountId,
      approveContentVersion({
        id: randomUUID(),
        review,
        currentVersionId,
        approverAccountId: accountId,
        destination: input.destination,
        approvedAt: this.now().toISOString(),
      }),
    );
  }

  async claimRecoveryOptions(accountId: string, brandId: string, campaignId: string, assetId: string, expectedVersion: number) {
    const scope = await this.recoveryScope(accountId, brandId, campaignId, assetId, expectedVersion);
    const choices = claimRecoveryChoices(scope);
    if (!choices) throw new DomainValidationError("This draft does not have a supported claim-recovery workflow.");
    return { version: scope.parent.version, ...choices };
  }

  async recoverClaims(accountId: string, brandId: string, campaignId: string, assetId: string, expectedVersion: number, choice: ClaimRecoveryChoice) {
    const scope = await this.recoveryScope(accountId, brandId, campaignId, assetId, expectedVersion);
    const proposed = buildClaimRecovery(scope, choice);
    return this.campaigns.appendVersion(accountId, brandId, campaignId, assetId, expectedVersion, (asset, parent) => {
      if (parent.id !== scope.parent.id) throw new ConcurrencyConflictError("Content Version is stale");
      return appendContentVersion({
        id: randomUUID(), asset, parent, expectedVersion, ...proposed,
        actor: "user", action: "manual-edit", libraryAssetRefs: [], mediaSource: null, createdAt: this.now().toISOString(),
      });
    });
  }

  private async recoveryScope(accountId: string, brandId: string, campaignId: string, assetId: string, expectedVersion: number) {
    if (!Number.isSafeInteger(expectedVersion) || expectedVersion < 1) throw new DomainValidationError("A current content version is required.");
    const detail = await this.campaigns.getCampaign(accountId, brandId, campaignId);
    if (!detail) throw new ResourceNotFoundError("Campaign not found");
    const entry = detail.assets.find(({ asset }) => asset.id === assetId);
    const parent = entry?.versions.at(-1);
    if (!entry || !parent) throw new ResourceNotFoundError("Content Version not found");
    if (entry.asset.currentVersion !== expectedVersion || parent.version !== expectedVersion) throw new ConcurrencyConflictError("Content Version is stale");
    const [bundle, review, approvals] = await Promise.all([
      detail.campaign.ideaId ? this.research.getIdeaBundle(accountId, brandId, detail.campaign.ideaId) : null,
      this.reviews.getLatestReview?.(accountId, brandId, assetId) ?? Promise.resolve(null),
      this.reviews.listApprovals?.(accountId, brandId, assetId) ?? Promise.resolve([]),
    ]);
    if (!bundle?.research) throw new ResourceNotFoundError("Campaign Research not found");
    if (review?.versionId !== parent.id || review.status !== "revision-required" ||
      !review.truth.findings.some(({ code, claimId }) => code === "stale-evidence" && claimId && parent.supportingClaimIds.includes(claimId)) ||
      approvals.some(({ versionId }) => versionId === parent.id)) {
      throw new DomainValidationError("Claim recovery requires an unapproved version with a blocking freshness finding.");
    }
    return { campaign: detail.campaign, asset: entry.asset, parent, dossier: bundle.research };
  }

  async status(accountId: string, brandId: string, assetId: string) {
    const [review, allApprovals] = await Promise.all([
      this.reviews.getLatestReview?.(accountId, brandId, assetId) ?? Promise.resolve(null),
      this.reviews.listApprovals?.(accountId, brandId, assetId) ?? Promise.resolve([]),
    ]);
    const approvals = review ? allApprovals.filter((item) => item.versionId === review.versionId) : [];
    return { review, approval: approvals[0] ?? null, approvals };
  }
}


/** Snapshot what the gate actually evaluated. Research stores source dates and a
 * freshness label, not a claim expiry timestamp; never derive one from retrieval. */
export function explainClaimFindings(findings: TruthFinding[], dossier: ResearchDossier): TruthFinding[] {
  const relevant = findings.flatMap(({ claimId }) => claimId ? [claimId] : []);
  const byClaim = new Map(reviewClaimProvenance(relevant, dossier).map(({ claimId, verificationState: _, ...evidence }) => [claimId, evidence]));
  return findings.map((finding) => {
    const evidence = finding.claimId ? byClaim.get(finding.claimId) : undefined;
    return evidence ? { ...finding, evidence } : finding;
  });
}

function reviewClaimProvenance(ids: string[], dossier: ResearchDossier): ReviewClaimProvenance[] {
  const claims = new Map(dossier.claims.map((claim) => [claim.id, claim]));
  const evidence = new Map(dossier.evidence.map((source) => [source.id, source]));
  return [...new Set(ids)].flatMap((claimId) => {
    const claim = claims.get(claimId);
    if (!claim) return [];
    const sources = claim.evidenceIds.flatMap((id) => {
      const row = evidence.get(id);
      if (!row) return [];
      const { sourceUrl, sourceTitle, publishedAt, retrievedAt } = row;
      return [{ sourceUrl, sourceTitle, ...(publishedAt ? { publishedAt } : {}), retrievedAt }];
    });
    return [{ claimId, text: claim.text, freshness: claim.freshness, verificationState: claim.verificationState, sources }];
  });
}
