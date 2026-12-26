import { createHash } from "node:crypto";
import { ConcurrencyConflictError, deglueBrandName, displayBrandName, DomainValidationError, evaluateDraftAdmission, stripTestShaLabel } from "@kairo/domain";
import { createContentAsset, createInitialContentVersion, createManualCampaign, type Campaign, type ContentAsset, type ContentVersion, type FirstWeekSelection } from "@kairo/domain/campaign";
import type { CampaignRepository } from "@kairo/domain/campaign-service";
import type { ResearchRepository } from "@kairo/domain/research-service";
import { firstWeekDraftIds, manualDraftIds } from "./first-week-save-contract";
import { normalizeHomeMediaIds, type HomeMediaRepository } from "./home-media";
import { normalizeMediaSource, resolveMediaSource } from "@kairo/domain/media-source";
/* Shape-gate draft gateway (flag-independent safety closure):
   qualifier/claim-price/PII/policy copy never saves;
   structural approval still publishes. */
import { evidenceFirstDraftGateway } from "@kairo/domain/evidence-first";

export interface ManualDraftRepository {
  saveManualDraft(accountId: string, campaign: Campaign, asset: ContentAsset, version: ContentVersion, fingerprint: string, firstWeek?:FirstWeekSelection): Promise<{ campaignId: string; assetId: string }>;
}

export class ManualDraftService {
  constructor(
    private readonly repo: ManualDraftRepository,
    private readonly media: Pick<HomeMediaRepository, "requireAssets">,
    private readonly now = () => new Date(),
    private readonly evidence?: { campaigns: Pick<CampaignRepository, "listCampaigns" | "getCampaign" | "saveAssetWithVersion">; research: Pick<ResearchRepository, "getIdeaBundle"> },
  ) {}

  async listSources(accountId: string, brandId: string) {
    if (!this.evidence) return { sources: [] };
    const recent = (await this.evidence.campaigns.listCampaigns(accountId, brandId))
      .filter(campaign => campaign.ideaId && campaign.supportingClaimIds.length).slice(0, 20);
    const sources = [];
    for (const campaign of recent) {
      sources.push(...await this.currentSources(accountId, brandId, campaign));
    }
    return { sources: sources.slice(0, 40) };
  }

  private async currentSources(accountId: string, brandId: string, campaign: Campaign) {
    if (!this.evidence || !campaign.ideaId || !campaign.researchId) return [];
    const research = (await this.evidence.research.getIdeaBundle(accountId, brandId, campaign.ideaId))?.research;
    // Cross-brand claims rejected at save (fresh f069237).
    if (!research || research.id !== campaign.researchId || research.brandId !== brandId) return [];
    return research.claims.flatMap(claim => {
      if ((claim.brandId && claim.brandId !== brandId) || !campaign.supportingClaimIds.includes(claim.id) || claim.classification !== "fact" ||
          claim.verificationState !== "supported" || claim.freshness !== "fresh" ||
          claim.firstPersonAuthorization !== "not-applicable") return [];
      const links = research.evidence.filter(item => claim.evidenceIds.includes(item.id)).flatMap(item => {
        try {
          const url = new URL(item.sourceUrl);
          if (!["http:", "https:"].includes(url.protocol) || url.username || url.password) return [];
          return [{ title: item.sourceTitle, url: url.href }];
        } catch { return []; }
      });
      return links.length ? [{ campaignId: campaign.id, campaignName: campaign.name, claimId: claim.id, text: claim.text, links }] : [];
    });
  }

  async save(accountId: string, workspaceId: string, brandId: string, raw: Record<string, unknown>, firstWeek?:FirstWeekSelection) {
    const key = required(raw.requestId, "Draft request ID", 36);
    if (!/^[\da-f]{8}-[\da-f]{4}-4[\da-f]{3}-[89ab][\da-f]{3}-[\da-f]{12}$/i.test(key)) throw new DomainValidationError("Draft request ID is invalid.");
    // Save layer strips proof labels / glued names (fresh f069237):
    // a caption arriving with "TEST <sha> Sector - Name" is stored
    // clean, never persisted verbatim. OLD PATH DISABLED
    // 2026-12-22: title/caption stored as sent.
    let title = deglueBrandName(stripTestShaLabel(required(raw.title, "Title", 240)));
    let caption = deglueBrandName(stripTestShaLabel(required(raw.caption, "Caption", 50_000)));
    if (!title || !caption) throw new DomainValidationError("Title and caption are required.");
    /* Pre-save admission eval at the draft save gate (fresh
       f069237): per-slot score/verdict/reasons; block (blocked
       claim, price garble, cross-brand) never saves, deterministic
       repairs apply, receipt persists in the draft intent.
       OLD PATH DISABLED 2026-12-22: caption saved as sent. */
    // Foreign proper-name gate (fresh7457r2): brandName +
    // confirmed geography/text are server-set by the route
    // (simple-creation-routes overwrites any client __* values
    // from the persisted brand/fields), so a Kempinski draft
    // carrying "Ta' Cenc" blocks at save while own-name/locality
    // copy admits. OLD PATH DISABLED 2026-12-23: admission ran
    // without identity context; contaminated drafts saved clean
    // and only UI freePosts input filtering stood in the way.
    const admission = evaluateDraftAdmission(
      { title, caption, cta: typeof raw.cta === "string" ? raw.cta : undefined },
      { brandId,
        brandName: typeof raw.__brandName === "string"
          ? displayBrandName(raw.__brandName) || undefined : undefined,
        confirmedText: typeof raw.__confirmedText === "string" && raw.__confirmedText.trim()
          ? raw.__confirmedText : undefined,
        geography: typeof raw.__geography === "string" ? raw.__geography : undefined,
        sectorPack: typeof raw.__sectorPack === "string" ? raw.__sectorPack : undefined,
        // Own/Places identity allowlist (proof 8311d8a): server-set
        // by simple-creation-routes from persisted identity fields
        // (client __* overwritten there); bounded strings only.
        allowlist: Array.isArray(raw.__allowlist)
          ? raw.__allowlist.filter((v): v is string =>
              typeof v === "string" && v.trim().length >= 3 && v.length <= 120).slice(0, 12)
          : undefined,
        domainToken: typeof raw.__domainToken === "string" && raw.__domainToken.trim()
          ? raw.__domainToken.trim() : undefined });
    if (raw.__exactFirstWeek === true &&
        (admission.verdict !== "admit" || title !== raw.title || caption !== raw.caption)) {
      throw new DomainValidationError("First-week preview changed during admission. Refresh and retry.");
    }
    if (admission.verdict === "block") {
      const reasons = admission.slots.filter((slot) => slot.verdict === "block")
        .flatMap((slot) => slot.reasons).join(", ");
      throw new DomainValidationError(
        `Draft did not pass the admission eval (${reasons || "junk copy"}). Remove the claim/garble and save again.`);
    }
    /* Shape-gate closure (flag-independent, like the
       confirmation split): qualifier-clause, claim+price
       combined, PII, future/mention/cessation/governance copy
       never saves as a draft, whatever flag state the resolver
       is in. Structural publish approval remains separate. */
    {
      const gateway = evidenceFirstDraftGateway({
        title, caption,
        cta: typeof raw.cta === "string" ? raw.cta : undefined,
      });
      if (!gateway.ok) {
        throw new DomainValidationError(
          `Draft did not pass the truth gateway (${gateway.reasons.join(", ")}). Remove it and save again.`);
      }
    }
    let repairedCta: string | undefined;
    for (const slot of admission.slots) {
      if (slot.verdict !== "repair" || slot.repairedValue === undefined) continue;
      if (slot.fieldKey === "content.headline") title = slot.repairedValue;
      if (slot.fieldKey === "content.caption") caption = slot.repairedValue;
      // CTA slot (identity.contact): repair applies too (proof
      // a879 foreign-token suppression). OLD PATH: CTA repair
      // computed then discarded, raw CTA stored.
      if (slot.fieldKey === "identity.contact") repairedCta = slot.repairedValue;
    }
    // Receipt persists on repair/ask-owner; a clean admit leaves
    // the owner's objective verbatim.
    // TEST/proof label stripped from intent/audience too
    // (fresh7457r2 strip leak). OLD PATH DISABLED: stored as sent.
    const intent = stripTestShaLabel((admission.verdict === "admit"
      ? optional(raw.intent, "Editorial intent", 1000)
      : `${optional(raw.intent, "Editorial intent", 800)} [${admission.receipt}]`.trim()).slice(0, 1000));
    const audience = stripTestShaLabel(optional(raw.audience, "Audience", 500));
    const cta = stripTestShaLabel(repairedCta ?? optional(raw.cta, "Call to action", 500));
    const format = raw.format;
    if (format !== "image" && format !== "carousel" && format !== "reel") throw new DomainValidationError("Choose an image, carousel, or Reel draft.");
    const sourceCampaignId = optional(raw.sourceCampaignId, "Source campaign", 200);
    const claimId = optional(raw.claimId, "Supporting claim", 200);
    const sourced = Boolean(sourceCampaignId || claimId);
    if (sourced && (format !== "carousel" || !sourceCampaignId || !claimId || !this.evidence)) {
      throw new DomainValidationError("Choose evidence from a campaign for this carousel.");
    }
    if (sourced && caption.length > 2200) throw new DomainValidationError("Enter an Instagram caption of up to 2,200 characters.");
    const mediaIds = normalizeHomeMediaIds(raw.mediaAssetIds);
    const {token}=(firstWeek?firstWeekDraftIds:manualDraftIds)(accountId,workspaceId,brandId,key);
    /* OLD PATH DISABLED: fingerprint included mediaIds + raw
       caption, so a retry whose render outcome differed from the
       first attempt (deadline text-save vs rendered artwork, stock
       attribution line appended) conflicted as "already saved with
       different details" instead of returning the same draft
       (Pillars save fail-first/retry). Copy identity only. */
    const captionIdentity = caption.replace(/\n*Sample imagery ·[^\n]*$/i, "").trim();
    // Admission receipt is save metadata, not copy identity: a
    // repair (e.g. sample-credit strip on rendered retry) must
    // fingerprint identically to the clean text save.
    const intentIdentity = intent.replace(/\s*\[[^\]]*admission[^\]]*\]\s*$/i, "").trim();
    const fingerprint = digest([title, captionIdentity, intentIdentity, audience, cta, format, ...(sourced ? [sourceCampaignId, claimId] : [])]);
    const createdAt = this.now().toISOString();
    const evidence = sourced ? this.evidence : undefined;
    const assetId = `asset-${token}`;
    const versionId = sourced ? `version-${digest([assetId, fingerprint])}` : `version-${token}`;
    const detail = evidence ? await evidence.campaigns.getCampaign(accountId, brandId, sourceCampaignId) : null;
    const campaign = detail?.campaign ?? createManualCampaign({ id: `manual-${token}`, workspaceId, brandId, name: title, objective: intent || "Owner-written draft", createdAt });
    function alreadySaved(current: typeof detail) {
      const match = current?.assets.find(entry => entry.asset.id === assetId);
      if (!match) return false;
      if (match.versions[0]?.id !== versionId) throw new ConcurrencyConflictError("This draft was already saved with different details.");
      return true;
    }
    if (evidence) {
      if (!detail || campaign.workspaceId !== workspaceId || campaign.brandId !== brandId) {
        throw new DomainValidationError("That source campaign is unavailable for this Brand.");
      }
      if (alreadySaved(detail)) return { campaignId: campaign.id, assetId };
      if (!(await this.currentSources(accountId, brandId, campaign)).some(source => source.claimId === claimId)) {
        throw new DomainValidationError("That evidence is unavailable or no longer current. Choose another source.");
      }
    }
    const uploads = mediaIds.length ? await this.media.requireAssets(accountId, brandId, mediaIds) : [];
    if (uploads.some(upload => upload.kind !== (format === "reel" ? "video" : "image")) || (format !== "carousel" && uploads.length > 1)) {
      throw new DomainValidationError("Choose artwork that matches this format.");
    }
    const asset = createContentAsset({
      id: assetId, campaign: sourced ? { ...campaign, supportingClaimIds: [claimId] } : campaign, channel: "instagram", format, audience: audience || "Not specified", topic: title,
      hookType: "Owner-written", cta: cta || "Not specified", createdAt,
    });
    /* Structured media provenance recomputed from the persisted
       uploads (QA e78a852 B.1): server-set __mediaSource is only
       the template-composite claim. AI uploads win mixed media,
       genuine owner uploads beat a stock/brand/ai claim, unknown
       uploads are never owner, zero uploads is "none" whatever
       the caption claims. Client-sent mediaSource is ignored
       (route strips __* unless server-set). OLD PATH DISABLED:
       claimed stock/brand/ai overrode AI/owner uploads. */
    // Claimed "GenAI" canonicalises to ai (QA 4e9ec08).
    const claimed = normalizeMediaSource(raw.__mediaSource)
      ?? (raw.__mediaSource === null ? "none" as const : undefined);
    const resolvedMedia = resolveMediaSource({
      mediaSource: claimed,
      mediaAttribution: typeof raw.__mediaAttribution === "string"
        ? raw.__mediaAttribution : undefined,
      caption,
      refs: uploads.map((upload) => ({ id: upload.id, name: upload.name,
        kind: upload.kind, source: upload.source, provider: "manual" })),
    });
    const mediaSource = resolvedMedia.mediaSource ?? "none";
    if(firstWeek && (firstWeek.requestId!==key || raw.__exactFirstWeek!==true || mediaIds.length!==1))throw new DomainValidationError("Invalid first-week save");
    const version = createInitialContentVersion({
      id: versionId, asset, content: caption, supportingClaimIds: asset.supportingClaimIds, actor: "user", action: "manual-edit", createdAt,
      mediaSource,
      ...(firstWeek?{provenance:{runtime:"first-week-v1",provider:"satori",latencyMs:0,firstWeek}}:{}),
      ...(mediaSource === "stock" && resolvedMedia.mediaAttribution
        ? { mediaAttribution: resolvedMedia.mediaAttribution } : {}),
      libraryAssetRefs: uploads.map(media => ({
        libraryId: media.libraryId, libraryAssetId: media.id, libraryName: "Kairo Media", provider: "manual",
        externalId: media.id, name: media.name, kind: media.kind, mimeType: media.mimeType, source: media.source, indexedAt: media.indexedAt,
      })),
    });
    if (evidence) {
      try {
        await evidence.campaigns.saveAssetWithVersion(accountId, { ...asset, currentVersion: 1 }, version);
      } catch (error) {
        if (!alreadySaved(await evidence.campaigns.getCampaign(accountId, brandId, sourceCampaignId))) throw error;
      }
      return { campaignId: campaign.id, assetId };
    }
    return this.repo.saveManualDraft(accountId, campaign, { ...asset, currentVersion: 1 }, version, fingerprint, firstWeek);
  }
}
function digest(values: unknown[]) { return createHash("sha256").update(JSON.stringify(values)).digest("hex"); }
function required(raw: unknown, label: string, max: number) {
  const value = optional(raw, label, max);
  if (!value) throw new DomainValidationError(`${label} is required.`);
  return value;
}
function optional(raw: unknown, label: string, max: number) {
  if (raw === undefined) return "";
  if (typeof raw !== "string" || raw.length > max) throw new DomainValidationError(`${label} must be no more than ${max} characters.`);
  return raw.trim();
}
