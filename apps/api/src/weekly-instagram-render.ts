import { DomainValidationError, ResourceNotFoundError } from "@kairo/domain";
import type { ResearchRepository } from "@kairo/domain/research-service";
import type { CampaignRepository } from "@kairo/domain/campaign-service";
import type { CarouselRenderService } from "./carousel-render-service";
import type { PgCarouselStudioStore } from "./carousel-studio-postgres";
import { planWeeklyCarousel, type WeeklySlideClaim } from "./weekly-carousel-plan";
import type { RenderTarget, WeeklyRenderAttempts } from "./weekly-instagram-render-attempts";

type Scope = { accountId: string; brandId: string };
type Draft = { campaignId: string; assetId: string; batchId: string; itemKey: string };
type Review = Awaited<ReturnType<PgCarouselStudioStore["getReview"]>>;

export class WeeklyInstagramRender {
  constructor(
    private readonly campaigns: Pick<CampaignRepository, "getCampaign">,
    private readonly research: Pick<ResearchRepository, "getIdeaBundle">,
    private readonly studio: Pick<PgCarouselStudioStore, "getReview" | "bootstrap">,
    private readonly renderer: Pick<CarouselRenderService, "render">,
    private readonly attempts: WeeklyRenderAttempts,
  ) {}

  async inspect(scope: Scope, draft: Draft) {
    const content = await this.currentCaption(scope, draft);
    if (!content) return { state: "slides-need-attention" as const, canRender: false, reason: "A current caption with supporting claims is required." };
    if (!content.qualifies) return { state: "slides-need-attention" as const, canRender: false,
      caption: content.caption, contentVersionId: content.id, reason: "The caption still needs supporting claims." };
    const review = await this.getReview(scope, draft);
    if (!review || review.contentVersionId !== content.id) {
      return { state: "caption-ready" as const, canRender: true, caption: content.caption, contentVersionId: content.id };
    }
    const media = readyMedia(review);
    const base = { caption: content.caption, contentVersionId: content.id, evidence: content.evidence };
    if (media) return { ...base, state: "media-ready" as const, canRender: false, ...media };
    const attempt = await this.attempts.read(target(draft, review));
    if (attempt.active) return { ...base, state: "rendering-slides" as const, canRender: false };
    if (attempt.attempts) return { ...base, state: "slides-need-attention" as const, canRender: attempt.attempts < 2,
      reason: attempt.attempts < 2 ? "Slides did not finish. Retry this item." : "Slides still need attention. Open the draft to edit it." };
    return { ...base, state: "caption-ready" as const, canRender: true };
  }

  async render(scope: Scope, draft: Draft, expectedContentVersionId: string) {
    const observed = await this.inspect(scope, draft);
    if (observed.contentVersionId !== expectedContentVersionId) {
      throw new DomainValidationError("The caption changed. Reload before preparing its slides.");
    }
    if (!observed.canRender) return observed;
    let review = await this.getReview(scope, draft);
    if (!review) {
      // Re-read qualified content before preparing a project. No provider or approval
      // state is changed; the store rechecks the exact caption on the write path.
      const content = await this.currentCaption(scope, draft);
      if (!content?.qualifies || content.id !== expectedContentVersionId) {
        throw new DomainValidationError("The caption changed. Reload before preparing its slides.");
      }
      review = await this.studio.bootstrap(scope.accountId, scope.brandId, draft.campaignId, draft.assetId, "kairo-editorial-v1", {
        contentVersionId: content.id, project: planWeeklyCarousel(content),
      });
    }
    if (review.contentVersionId !== expectedContentVersionId) throw new DomainValidationError("The caption changed. Reload before preparing its slides.");
    const key = target(draft, review);
    const lease = await this.attempts.reserve(key);
    if (!lease) return this.inspect(scope, draft);
    try {
      // A render may have landed just before a worker lost its response.
      const current = await this.getReview(scope, draft);
      if (current?.contentVersionId !== expectedContentVersionId || current.assetVersion !== review.assetVersion) {
        throw new DomainValidationError("The caption or slides changed. Reload their current version.");
      }
      if (!readyMedia(current)) {
        await this.renderer.render(scope.accountId, scope.brandId, current.id, current.assetVersion);
      }
    } catch (error) {
      // Do not leak storage/provider details; a failed write is reconciled from the store below.
      if (error instanceof DomainValidationError && /changed\. Reload/.test(error.message)) throw error;
    } finally {
      await this.attempts.finish(key, lease);
    }
    return this.inspect(scope, draft);
  }

  private async currentCaption(scope: Scope, draft: Draft) {
    const detail = await this.campaigns.getCampaign(scope.accountId, scope.brandId, draft.campaignId);
    const item = detail?.assets.find(value => value.asset.id === draft.assetId);
    if (!item || item.asset.channel !== "instagram" || item.asset.format !== "carousel") return null;
    const version = item.versions.find(version => version.version === item.asset.currentVersion);
    if (!version?.content.trim()) return null;
    const bundle = detail?.campaign.ideaId
      ? await this.research.getIdeaBundle(scope.accountId, scope.brandId, detail.campaign.ideaId) : null;
    const dossier = bundle?.research;
    const supported = new Map((dossier?.claims ?? [])
      .filter(claim => claim.verificationState === "supported" && claim.freshness !== "stale")
      .map(claim => [claim.id, claim]));
    const references = new Map((dossier?.evidence ?? []).map(reference => [reference.id, reference]));
    const evidence = new Map<string, { title: string; url: string }>();
    const claims: WeeklySlideClaim[] = [];
    const qualifies = dossier?.id === detail?.campaign.researchId && version.supportingClaimIds.length > 0 &&
      [...new Set(version.supportingClaimIds)].every(id => {
        const claim = supported.get(id);
        const sources = (claim?.evidenceIds ?? []).map(ref => references.get(ref)).filter(ref => ref !== undefined);
        if (!claim || !sources[0]) return false;
        for (const source of sources) evidence.set(source.sourceUrl, { title: source.sourceTitle, url: source.sourceUrl });
        claims.push({ id, text: claim.text, sourceTitle: sources[0].sourceTitle });
        return true;
      });
    return { id: version.id, caption: version.content, topic: item.asset.topic, action: item.asset.cta,
      claims, qualifies, evidence: [...evidence.values()] };
  }

  private async getReview(scope: Scope, draft: Draft): Promise<Review | null> {
    try { return await this.studio.getReview(scope.accountId, scope.brandId, draft.campaignId, draft.assetId); }
    catch (error) { if (error instanceof ResourceNotFoundError) return null; throw error; }
  }
}

function target(draft: Draft, review: Review): RenderTarget {
  return { batchId: draft.batchId, itemKey: draft.itemKey, projectId: review.id, revision: review.assetVersion };
}

function readyMedia(review: Review) {
  const hasBlocker = (findings: Array<{ severity?: string }>) =>
    findings.some(finding => finding?.severity === "blocking" || finding?.severity === "error");
  if (!(review.status === "ready" || review.status === "approved") || !review.renderVersionId ||
      review.slides.length < 2 || review.slides.length > 10 || hasBlocker(review.qualityFindings) ||
      review.slides.some(slide => !slide.renderedUrl || hasBlocker(slide.qualityFindings))) return null;
  return { renderVersionId: review.renderVersionId, slides: review.slides.map(slide => ({
    position: slide.position, headline: slide.headline, imageUrl: slide.renderedUrl,
  })) };
}
