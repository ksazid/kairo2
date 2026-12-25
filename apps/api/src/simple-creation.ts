import { runWithWeeklyPilotProviderLimits } from "@kairo/worker/agent-runtime";
import { normalizePlannedAssetCount } from "@kairo/domain/campaign";
import { readEditorialBrief } from "@kairo/contracts";
import { createHash, randomUUID } from "node:crypto";
import { ConcurrencyConflictError, DomainValidationError, ResourceNotFoundError } from "@kairo/domain";
import type { ContentChannel, ContentLibraryAssetReference } from "@kairo/domain/campaign";
import { ResearchService, type ResearchRepository } from "@kairo/domain/research-service";
import { CampaignService, type CampaignRepository, type ContentGenerationPort } from "@kairo/domain/campaign-service";
import type { ContentReview } from "@kairo/domain/review";
import type { PutBrandPresenterRequest, SimpleCreationPresenterDto } from "@kairo/contracts/presenter";
import type { IdeaDevelopmentPort } from "./app";
import type { AvatarProvider } from "./avatar-provider";
import { BrandPresenterService, type BrandPresenterStore } from "./brand-presenter";
import { weeklyCarouselAction } from "./weekly-carousel-action";
import { normalizeHomeMediaIds, type HomeMediaRepository } from "./home-media";
import { deterministicHunterCaption, isPendingOrBriefContent, polishHunterCaption } from "./hunter-caption";
import { sanitizeStockAttribution } from "@kairo/domain/media-source";
import { deterministicHunterAngles, deterministicHunterDossier, hunterDevelopmentFallbackEligible } from "./hunter-deterministic-development";

export type SimpleCreationStatus =
  | "queued"
  | "understanding-goal"
  | "researching"
  | "choosing-angle"
  | "building-campaign"
  | "ready"
  | "needs-attention";
export type ContentPreference = "auto" | "carousel" | "reel" | "image" | "video" | "campaign";
export type SimpleCreationCriticStatus = "passed" | "revision-required" | "unavailable";

export interface SimpleCreationCriticSummary {
  status: SimpleCreationCriticStatus;
  reviewId?: string;
  versionId?: string;
  score?: number;
  findings?: Array<{ code: string; severity: "advisory" | "revision"; message: string }>;
}

export interface SimpleCreationReviewPort {
  review(
    accountId: string,
    brandId: string,
    campaignId: string,
    assetId: string,
    input: { expectedVersion: number; brandContextVersion: string; revisionCycle: number },
  ): Promise<ContentReview>;
}

export interface SimpleCreationRequest {
  id: string;
  accountId: string;
  workspaceId: string;
  brandId: string;
  goal: string;
  input?: string;
  source?: string;
  contentPreference: ContentPreference;
  plannedAssetCount?: number;
  presenterId?: string;
  mediaAssetIds?: string[];
  status: SimpleCreationStatus;
  ideaId?: string;
  recommendedAngleId?: string;
  campaignId?: string;
  assetId?: string;
  recommendation?: Record<string, unknown>;
  failureReason?: string;
  retryAfter?: string;
  requestFingerprint?: string;
  weeklyInstagram?: true;
  weeklyRetryUsed?: boolean;
  attempt: number;
  createdAt: string;
  updatedAt: string;
}

export interface SimpleCreationStore extends BrandPresenterStore {
  homeMedia?: Pick<HomeMediaRepository, "requireAssets">;
  create(value: SimpleCreationRequest): Promise<SimpleCreationRequest>;
  get(accountId: string, brandId: string, id: string): Promise<SimpleCreationRequest | null>;
  retryWeeklyInstagram?(accountId: string, brandId: string, id: string): Promise<void>;
  claim(workerId: string, leaseSeconds: number): Promise<SimpleCreationRequest | null>;
  advance(id: string, workerId: string, status: SimpleCreationStatus, patch?: Partial<SimpleCreationRequest>): Promise<void>;
}

export interface StartSimpleCreationInput {
  requestId?: string;
  goal: string;
  input?: string;
  source?: string;
  contentPreference?: ContentPreference;
  plannedAssetCount?: number;
  presenterId?: string;
  mediaAssetIds?: string[];
  /** Existing Brand-scoped Idea to continue. Used by For You to preserve Opportunity lineage. */
  ideaId?: string;
}

/** Hunter-only photo attach: licensed stock photo-hero for a draft
 * developed from a Hunter opportunity suggestion. Never manual ideas. */
export interface HunterPhotoPort {
  attach(input: { accountId: string; workspaceId: string; brandId: string; title: string; format: string; requestId: string }):
    Promise<{ mediaAssetIds: string[]; attribution: string } | null>;
}

export class SimpleCreationService {
  private research: ResearchService;
  private campaigns: CampaignService;
  private presenters: BrandPresenterService;

  constructor(
    private store: SimpleCreationStore,
    private researchRepo: ResearchRepository,
    campaignRepo: CampaignRepository,
    private developer: IdeaDevelopmentPort,
    private now = () => new Date(),
    avatarProvider?: AvatarProvider,
    contentGenerator?: ContentGenerationPort,
    private brandBrain?: (accountId: string, brandId: string) => Promise<Array<{ fieldKey: string; value: string; state: string }>>,
    private reviewer?: SimpleCreationReviewPort,
    private hunterPhoto?: HunterPhotoPort,
  ) {
    this.research = new ResearchService(researchRepo, now);
    this.campaigns = new CampaignService(campaignRepo, researchRepo, contentGenerator, now, brandBrain);
    this.presenters = avatarProvider ? new BrandPresenterService(store, now, avatarProvider) : new BrandPresenterService(store, now);
  }

  async start(accountId: string, workspaceId: string, brandId: string, raw: StartSimpleCreationInput, context?: "weekly-instagram") {
    const key = optional(raw?.requestId, 36);
    if (key && !/^[\da-f]{8}-[\da-f]{4}-4[\da-f]{3}-[89ab][\da-f]{3}-[\da-f]{12}$/i.test(key)) throw new DomainValidationError("Creation request ID is invalid");
    const goal = text(raw?.goal, "goal", 500);
    const input = optional(raw?.input, 4000);
    const source = optional(raw?.source, 2000);
    const preference = raw?.contentPreference ?? "auto";
    const plannedAssetCount = normalizePlannedAssetCount(raw?.plannedAssetCount);
    if (plannedAssetCount !== undefined && preference !== "campaign") throw new DomainValidationError("Set a planned count only for campaign creation");
    const presenterId = optional(raw?.presenterId, 200);
    const ideaId = optional(raw?.ideaId, 200);
    if (plannedAssetCount !== undefined && ideaId) throw new DomainValidationError("Set the planned count when starting a new campaign from an original idea");
    const mediaAssetIds = normalizeHomeMediaIds(raw?.mediaAssetIds);
    let editorial;
    try { editorial = readEditorialBrief(input); }
    catch (error) { throw new DomainValidationError(error instanceof Error ? error.message : "The editorial brief is invalid."); }
    if (editorial && (ideaId || !source)) {
      throw new DomainValidationError("An editorial brief needs an original idea and a public evidence link");
    }
    if (!( ["auto", "carousel", "reel", "image", "video", "campaign"] as string[]).includes(preference)) {
      throw new DomainValidationError("contentPreference must be auto, carousel, reel, image, video, or campaign");
    }
    if (presenterId && !["auto", "reel", "video"].includes(preference)) {
      throw new DomainValidationError("Presenter is available only for Reel or Video creation");
    }
    if (presenterId) await this.presenters.requireEligible(workspaceId, brandId, presenterId);
    if (mediaAssetIds.length) {
      if (!this.store.homeMedia) throw new DomainValidationError("Brand media is not configured");
      await this.store.homeMedia.requireAssets(accountId, brandId, mediaAssetIds);
    }
    if (ideaId) {
      const bundle = await this.research.getIdea(accountId, brandId, ideaId);
      if (!bundle || bundle.idea.workspaceId !== workspaceId || bundle.idea.brandId !== brandId) {
        throw new ResourceNotFoundError("Idea not found");
      }
      if (context && bundle.idea.source.type !== "opportunity") {
        throw new DomainValidationError("Weekly Instagram requires a Hunter opportunity.");
      }
    }
    if (context && (!key || !ideaId || preference !== "carousel" || editorial || mediaAssetIds.length || presenterId)) {
      throw new DomainValidationError("Weekly Instagram requires an evidence-linked carousel without external media.");
    }
    const at = this.now().toISOString();
    const fingerprint = key ? digest([goal, input, source, preference, plannedAssetCount, presenterId, mediaAssetIds, ideaId,
      ...(context ? [context] : []),
    ]) : undefined;
    const id = key ? `creation-${digest([accountId, workspaceId, brandId, key.toLowerCase()])}` : randomUUID();
    const stored = await this.store.create({
      id, accountId, workspaceId, brandId, goal, ...(fingerprint ? { requestFingerprint: fingerprint } : {}),
      ...(input ? { input } : {}), ...(source ? { source } : {}),
      contentPreference: preference, ...(plannedAssetCount === undefined ? {} : { plannedAssetCount }), ...(presenterId ? { presenterId } : {}),
      ...(mediaAssetIds.length ? { mediaAssetIds } : {}), ...(ideaId ? { ideaId } : {}),
      ...(context ? { weeklyInstagram: true as const } : {}),
      status: "queued", attempt: 0, createdAt: at, updatedAt: at,
    });
    if (fingerprint && stored.requestFingerprint !== fingerprint) throw new ConcurrencyConflictError("This creation already has different details.");
    return stored;
  }

  getByRequestId(accountId: string, workspaceId: string, brandId: string, requestId: string) {
    if (!/^[\da-f]{8}-[\da-f]{4}-4[\da-f]{3}-[89ab][\da-f]{3}-[\da-f]{12}$/i.test(requestId)) throw new DomainValidationError("Creation request ID is invalid");
    return this.get(accountId, brandId, `creation-${digest([accountId, workspaceId, brandId, requestId.toLowerCase()])}`);
  }

  async get(accountId: string, brandId: string, id: string) {
    const value = await this.store.get(accountId, brandId, id);
    if (!value) throw new ResourceNotFoundError("Creation request not found");
    const presenter = value.presenterId ? await this.store.getPresenter(value.workspaceId, value.brandId) : null;
    return publicView(value, presenter && presenter.id === value.presenterId ? { id: presenter.id, displayName: presenter.displayName, mode: presenter.mode } : undefined);
  }

  async retryWeeklyInstagram(accountId: string, brandId: string, creationId: string) {
    await this.store.retryWeeklyInstagram?.(accountId, brandId, creationId);
    return this.get(accountId, brandId, creationId);
  }

  getPresenter(workspaceId: string, brandId: string) { return this.presenters.get(workspaceId, brandId); }
  savePresenter(workspaceId: string, brandId: string, input: PutBrandPresenterRequest) { return this.presenters.save(workspaceId, brandId, input); }

  async runOnce(workerId: string) {
    const job = await this.store.claim(workerId, 900);
    if (!job) return false;
    return job.weeklyInstagram
      ? runWithWeeklyPilotProviderLimits(() => this.runClaimed(job, workerId))
      : this.runClaimed(job, workerId);
  }

  private async runClaimed(job: SimpleCreationRequest, workerId: string): Promise<boolean> {
    try {
      // Only a new or explicitly requeued weekly item may start provider work.
      // An expired lease can expose an in-progress item with an unknown outcome.
      if (job.weeklyInstagram && job.status !== "queued") {
        await this.store.advance(job.id, workerId, "needs-attention", {
          failureReason: "Weekly preparation was interrupted. Open the saved draft to check what finished.",
        });
        return true;
      }
      await this.store.advance(job.id, workerId, "understanding-goal");
      const brandContextVersion = `${job.brandId}@current`;
      const editorial = readEditorialBrief(job.input);
      let ideaId = job.ideaId;
      if (!ideaId) {
        const premise = [job.goal, job.input && `Input: ${job.input}`, job.source && `Source: ${job.source}`].filter(Boolean).join("\n\n");
        const idea = await this.research.createUserIdea(job.accountId, job.workspaceId, job.brandId, { title: editorial?.topic.slice(0, 120) ?? creationTitle(job, 120), premise });
        ideaId = idea.id;
        await this.store.advance(job.id, workerId, "researching", { ideaId });
      }
      let bundle = await this.research.getIdea(job.accountId, job.brandId, ideaId);
      if (!bundle) throw new Error("Created Idea was not found");
      let hunterDeterministic = false;
      if (!bundle.research || bundle.angles.length < 2) {
        await this.store.advance(job.id, workerId, "researching", { ideaId });
        try {
          await this.developer.develop({ accountId: job.accountId, workspaceId: job.workspaceId, brandId: job.brandId, brandContextVersion, idea: bundle.idea });
        } catch (error) {
          // Hunter suggestions only, never weekly (evidence-linked) or
          // manual ideas: provider unavailable / insufficient sources at
          // the researcher step must complete deterministically instead
          // of retrying pending and never reaching the caption fallback.
          if (bundle.idea.source.type !== "opportunity" || job.weeklyInstagram
              || !hunterDevelopmentFallbackEligible(error)
              || !this.researchRepo.saveResearchDossier || !this.researchRepo.saveCandidateAngles) throw error;
          hunterDeterministic = true;
        }
        bundle = await this.research.getIdea(job.accountId, job.brandId, ideaId);
        if (hunterDeterministic && bundle && (!bundle.research || bundle.angles.length < 2)) {
          if (!bundle.research) {
            await this.researchRepo.saveResearchDossier!(job.accountId, deterministicHunterDossier({
              workspaceId: job.workspaceId, brandId: job.brandId, idea: bundle.idea, createdAt: this.now().toISOString(),
            }));
          }
          if (bundle.angles.length < 2) {
            await this.researchRepo.saveCandidateAngles!(job.accountId, deterministicHunterAngles({
              workspaceId: job.workspaceId, brandId: job.brandId, idea: bundle.idea, format: job.contentPreference,
            }));
          }
          bundle = await this.research.getIdea(job.accountId, job.brandId, ideaId);
        }
      }
      if (!bundle?.research || !bundle.angles.length) throw new Error("Research did not produce a recommendation");
      await this.store.advance(job.id, workerId, "choosing-angle", { ideaId });
      const matchesFormat = (angle: typeof bundle.angles[number]) => ["auto", "campaign"].includes(job.contentPreference) || formatMatches(angle.recommendedFormat, job.contentPreference);
      const preferred = bundle.angles.find((angle) => angle.id === job.recommendedAngleId) ?? (editorial ? bundle.angles.find((angle) => matchesFormat(angle) && supportedChannel(angle.recommendedChannel) === "instagram") : undefined) ??
        bundle.angles.find(matchesFormat) ?? bundle.angles[0]!;
      if (!job.campaignId && preferred.status !== "selected") await this.research.selectAngle(job.accountId, job.brandId, ideaId, preferred.id, preferred.version);
      await this.store.advance(job.id, workerId, "building-campaign", { ideaId, recommendedAngleId: preferred.id });
      const existingCampaign = job.campaignId ? undefined : (await this.campaigns.list(job.accountId, job.brandId)).find((item) => item.ideaId === ideaId && item.angleId === preferred.id);
      const campaign = job.campaignId ? await this.campaigns.get(job.accountId, job.brandId, job.campaignId) : existingCampaign ?? (await this.campaigns.createFromSelectedAngle(job.accountId, job.brandId, ideaId, { name: editorial ? `${editorial.brief.theme}: ${editorial.topic}`.slice(0, 160) : creationTitle(job, 160), objective: editorial?.brief.useCase ?? preferred.objective, plannedAssetCount: job.contentPreference === "campaign" ? job.plannedAssetCount : 1 }));
      if (!campaign) throw new Error("Campaign was not found");
      const campaignId = "campaign" in campaign ? campaign.campaign.id : campaign.id;
      await this.store.advance(job.id, workerId, "building-campaign", { campaignId });
      const format = ["auto", "campaign"].includes(job.contentPreference) ? normalizedFormat(preferred.recommendedFormat) : job.contentPreference;
      let assetId = job.assetId;
      let critic: SimpleCreationCriticSummary | undefined;
      if (job.contentPreference !== "campaign") {
        let media = job.mediaAssetIds?.length && this.store.homeMedia ? await this.store.homeMedia.requireAssets(job.accountId, job.brandId, job.mediaAssetIds) : [];
        // Hunter suggestions only: a draft developed from a Hunter
        // opportunity gets a licensed photo-hero attached, never a
        // text-concept placeholder. Manual/user ideas are untouched.
        let hunterAttribution = "";
        if (!media.length && this.hunterPhoto && this.store.homeMedia
            && bundle.idea.source.type === "opportunity") { // all formats: reel/video get photo-hero cover asset
          const attached = await this.hunterPhoto.attach({
            accountId: job.accountId, workspaceId: job.workspaceId, brandId: job.brandId,
            title: bundle.idea.title, format, requestId: job.id,
          }).catch(() => null);
          if (attached?.mediaAssetIds.length) {
            media = await this.store.homeMedia.requireAssets(job.accountId, job.brandId, attached.mediaAssetIds);
            hunterAttribution = sanitizeStockAttribution(attached.attribution);
          }
        }
        // Truth-gated draft locality: confirmed geography only.
        const brainFields = await this.brandBrain?.(job.accountId, job.brandId).catch(() => undefined);
        const geo = brainFields?.find((f) => f.fieldKey === "identity.geography" && f.state === "confirmed")?.value;
        const confirmedLocality = geo ? geo.replace(/^Malta \(multiple locations:.*\)$/i, "Malta").split(",").slice(0, 2).join(",").trim() : undefined;
        const captionSector = brainFields?.find((f) => f.fieldKey === "identity.sector-pack-id" && f.state === "confirmed")?.value;
        const seeded = await this.campaigns.prepareGeneratedAsset(job.accountId, job.brandId, campaignId, {
          assetId: assetId ?? `seed-${job.id}`,
          channel: editorial || job.weeklyInstagram ? "instagram" : supportedChannel(preferred.recommendedChannel),
          format,
          audience: editorial?.brief.audience ?? preferred.audience,
          topic: bundle.idea.title,
          hookType: preferred.hookDirection.slice(0, 120) || "opening",
          cta: editorial?.brief.callToAction ?? (job.weeklyInstagram && format === "carousel"
            ? weeklyCarouselAction(bundle.idea.title, bundle.research.claims, preferred.supportingClaimIds)
            : "Learn more"),
          seedContent: editorial ? "Draft generation pending."
            : bundle.idea.source.type === "opportunity" && !job.weeklyInstagram
              ? deterministicHunterCaption({ title: bundle.idea.title, attribution: hunterAttribution || undefined, locality: confirmedLocality, sector: captionSector })
              : creationSeed(bundle.idea.premise) + (hunterAttribution ? `\n\nSample imagery · ${hunterAttribution}` : ""),
          libraryAssetRefs: media.map((item): ContentLibraryAssetReference => ({
            libraryId: item.libraryId,
            libraryAssetId: item.id,
            libraryName: "Kairo Media",
            provider: "manual",
            externalId: item.id,
            name: item.name,
            kind: item.kind,
            mimeType: item.mimeType,
            source: item.source,
            indexedAt: item.indexedAt,
          })),
          /* Structured provenance recomputed from refs in
             prepareGeneratedAsset (QA e78a852 B.1): Hunter stock
             is the template-composite claim; owner/AI media refs
             decide themselves, AI wins mixed. Caption line stays
             as public attribution only. */
          ...(hunterAttribution
            ? { mediaSource: "stock" as const, mediaAttribution: hunterAttribution }
            : {}),
        });
        assetId = seeded.id;
        await this.store.advance(job.id, workerId, "building-campaign", { assetId });
        // The latest version may already have been written before a job went away,
        // or the owner may have edited the saved seed. Never overwrite either.
        const isHunterDraft = bundle.idea.source.type === "opportunity" && !job.weeklyInstagram;
        if (seeded.currentVersion !== 1 && isHunterDraft) {
          // Pending-draft recovery: a retry that finds the saved draft
          // still holding brief/pending text replaces it deterministically
          // instead of skipping generation and leaving it visible.
          const detail = await this.campaigns.get(job.accountId, job.brandId, campaignId).catch(() => null);
          const entry = detail && "assets" in detail ? detail.assets.find((item) => item.asset.id === assetId) : undefined;
          const latest = entry?.versions.at(-1);
          if (latest && isPendingOrBriefContent(latest.content)) {
            await this.campaigns.appendManualEdit(job.accountId, job.brandId, campaignId, assetId, {
              expectedVersion: seeded.currentVersion,
              content: deterministicHunterCaption({ title: bundle.idea.title, attribution: hunterAttribution || undefined, locality: confirmedLocality, sector: captionSector }),
            });
            critic = { status: "unavailable" };
          }
        }
        if (seeded.currentVersion === 1) {
          const isHunter = bundle.idea.source.type === "opportunity" && !job.weeklyInstagram;
          const captionInput = { title: bundle.idea.title, audience: preferred.audience, cta: "Learn more", attribution: hunterAttribution || undefined, locality: confirmedLocality, sector: captionSector };
          try {
            const generated = await this.campaigns.generateVersion(job.accountId, job.brandId, campaignId, assetId, {
              expectedVersion: 1, action: "initial-draft", brandContextVersion,
            });
            let asset = generated.assets.find((item) => item.asset.id === assetId)?.asset;
            if (!asset) throw new Error("Generated Content Asset was not found");
            if (isHunter) {
              const current = generated.assets.find((item) => item.asset.id === assetId)?.versions.at(-1);
              if (current) {
                const polished = polishHunterCaption(current.content, captionInput);
                if (polished !== current.content.trim()) {
                  const edited = await this.campaigns.appendManualEdit(job.accountId, job.brandId, campaignId, assetId, {
                    expectedVersion: asset.currentVersion, content: polished,
                  });
                  asset = edited.assets.find((item) => item.asset.id === assetId)?.asset ?? asset;
                }
              }
            } else if (hunterAttribution) {
              const current = generated.assets.find((item) => item.asset.id === assetId)?.versions.at(-1);
              if (current && !current.content.includes(hunterAttribution)) {
                const edited = await this.campaigns.appendManualEdit(job.accountId, job.brandId, campaignId, assetId, {
                  expectedVersion: asset.currentVersion,
                  content: `${current.content.trim()}\n\nSample imagery · ${hunterAttribution}`,
                });
                asset = edited.assets.find((item) => item.asset.id === assetId)?.asset ?? asset;
              }
            }
            critic = await this.evaluateCritic(job.accountId, job.brandId, campaignId, assetId, asset.currentVersion, brandContextVersion);
          } catch (error) {
            // Provider unavailable must not leave a Hunter draft as a creative
            // brief: deterministic polished caption, attribution preserved.
            if (!isHunter) throw error;
            await this.campaigns.appendManualEdit(job.accountId, job.brandId, campaignId, assetId, {
              expectedVersion: 1, content: deterministicHunterCaption(captionInput),
            });
            critic = { status: "unavailable" };
          }
        }
      }
      const recommendation = {
        title: preferred.title, framing: preferred.framing, format, channel: editorial || job.weeklyInstagram ? "instagram" : preferred.recommendedChannel,
        reason: preferred.expectedValue, supportingClaimIds: preferred.supportingClaimIds,
        alternatives: bundle.angles.filter((angle) => angle.id !== preferred.id).slice(0, 2).map((angle) => ({ id: angle.id, title: angle.title, framing: angle.framing, format: angle.recommendedFormat, channel: angle.recommendedChannel, reason: angle.expectedValue })),
        ...(critic ? { critic } : {}),
      };
      await this.store.advance(job.id, workerId, "ready", { ideaId, recommendedAngleId: preferred.id, campaignId, ...(assetId ? { assetId } : {}), recommendation });
      return true;
    } catch (error) {
      const transient = transientCreationFailure(error);
      // Weekly preparation must not silently repeat a provider request after
      // an uncertain outcome. Preserve the job for an explicit item retry.
      if (transient && job.attempt < 3 && !job.weeklyInstagram) {
        const retryAfter = new Date(this.now().getTime() + (job.attempt <= 1 ? 15_000 : 45_000)).toISOString();
        await this.store.advance(job.id, workerId, "queued", { retryAfter });
      } else {
        await this.store.advance(job.id, workerId, "needs-attention", {
          failureReason: transient ? "The AI provider is still unavailable. Open your saved draft if one was created, or save your own caption without AI." : safeError(error),
        });
      }
      return true;
    }
  }

  private async evaluateCritic(
    accountId: string,
    brandId: string,
    campaignId: string,
    assetId: string,
    expectedVersion: number,
    brandContextVersion: string,
  ): Promise<SimpleCreationCriticSummary> {
    if (!this.reviewer) return { status: "unavailable" };
    try {
      const review = await this.reviewer.review(accountId, brandId, campaignId, assetId, {
        expectedVersion,
        brandContextVersion,
        revisionCycle: 0,
      });
      return {
        status: review.status === "passed" ? "passed" : "revision-required",
        reviewId: review.id,
        versionId: review.versionId,
        ...(review.critic ? { score: review.critic.score, findings: review.critic.findings } : {}),
      };
    } catch {
      return { status: "unavailable" };
    }
  }
}

function publicView(value: SimpleCreationRequest, presenter?: SimpleCreationPresenterDto) {
  return {
    id: value.id, status: value.status, progress: { stage: value.status, message: value.status === "queued" && value.retryAfter ? "The AI provider is temporarily unavailable. Kairo will retry this same creation." : messages[value.status] },
    contentPreference: value.contentPreference, mediaAssetIds: value.mediaAssetIds ?? [],
    ...(presenter ? { presenter } : {}), ...(value.recommendation ? { recommendation: value.recommendation } : {}),
    ...(value.campaignId ? { campaignId: value.campaignId } : {}), ...(value.assetId ? { assetId: value.assetId } : {}),
    ...(value.status === "needs-attention" ? { canRetry: Boolean(value.weeklyInstagram && !value.weeklyRetryUsed), failureReason: value.failureReason ?? "Creation could not be completed" } : {}),
    createdAt: value.createdAt, updatedAt: value.updatedAt,
  };
}
const messages: Record<SimpleCreationStatus, string> = {
  queued: "Getting your creation ready", "understanding-goal": "Understanding your idea", researching: "Finding useful evidence",
  "choosing-angle": "Choosing the strongest direction", "building-campaign": "Generating your content", ready: "Your content is ready",
  "needs-attention": "We could not finish this creation yet",
};
function formatMatches(value: string, preference: ContentPreference) { const normalized = normalizedFormat(value); return normalized === preference || (preference === "video" && normalized === "reel") || (preference === "reel" && normalized === "video"); }
function normalizedFormat(value: string): Exclude<ContentPreference, "auto" | "campaign"> { const normalized = value.trim().toLowerCase(); if (normalized.includes("carousel")) return "carousel"; if (normalized.includes("reel") || normalized.includes("short")) return "reel"; if (normalized.includes("video")) return "video"; return "image"; }
function supportedChannel(value: string): ContentChannel { const normalized = value.trim().toLowerCase(); if (normalized.includes("linkedin")) return "linkedin"; if (normalized.includes("instagram")) return "instagram"; if (normalized.includes("facebook")) return "facebook"; return "manual"; }
function creationTitle(job: Pick<SimpleCreationRequest, "goal" | "input">, max: number) { return (job.input?.trim() || job.goal).slice(0, max); }
function creationSeed(premise: string) { return `Creative brief:\n${premise.trim()}`.slice(0, 50_000); }
function text(value: unknown, name: string, max: number) { const normalized = typeof value === "string" ? value.trim() : ""; if (!normalized) throw new DomainValidationError(`${name} is required`); if (normalized.length > max) throw new DomainValidationError(`${name} is too long`); return normalized; }
function optional(value: unknown, max: number) { if (value == null) return undefined; const normalized = typeof value === "string" ? value.trim() : ""; if (normalized.length > max) throw new DomainValidationError("Input is too long"); return normalized || undefined; }
function safeError(error: unknown) { return error instanceof Error ? error.message.slice(0, 500) : "Creation failed"; }

function digest(values: unknown[]) { return createHash("sha256").update(JSON.stringify(values)).digest("hex"); }

export function transientCreationFailure(error: unknown): boolean {
  if (!(error instanceof Error) || error instanceof DomainValidationError || error instanceof ConcurrencyConflictError || error instanceof ResourceNotFoundError) return false;
  const details = error as Error & { status?: number; statusCode?: number; kind?: string; providerCode?: string; code?: string };
  if (details.providerCode === "quota-exhausted" || details.providerCode === "model-unavailable") return false;
  const status = details.status ?? details.statusCode;
  const candidates = [408, 429, 500, 502, 503, 504];
  if (typeof status === "number") return candidates.includes(status);
  return ["TimeoutError", "AbortError"].includes(error.name)
    || details.code === "model_gateway_error" && ["upstream", "timeout", "rate-limited"].includes(details.kind ?? "")
    || /Hermes (?:invocation timed out|bridge returned (?:429|50[0234]))/i.test(error.message)
    || /(?:provider|service|gateway|request|api|completion).{0,80}(?:\b429\b|\b50[0234]\b|rate[- ]limit|timed?\s*out|timeout|overloaded|temporarily unavailable)/i.test(error.message);
}
