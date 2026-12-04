import { createHash } from "node:crypto";
import { DomainValidationError } from "@kairo/domain";
import { createContentAsset, createInitialContentVersion, createManualCampaign, type Campaign, type ContentAsset, type ContentVersion } from "@kairo/domain/campaign";
import { normalizeHomeMediaIds, type HomeMediaRepository } from "./home-media";

export interface ManualDraftRepository {
  saveManualDraft(accountId: string, campaign: Campaign, asset: ContentAsset, version: ContentVersion, fingerprint: string): Promise<{ campaignId: string; assetId: string }>;
}

export class ManualDraftService {
  constructor(
    private readonly repo: ManualDraftRepository,
    private readonly media: Pick<HomeMediaRepository, "requireAssets">,
    private readonly now = () => new Date(),
  ) {}

  async save(accountId: string, workspaceId: string, brandId: string, raw: Record<string, unknown>) {
    const key = required(raw.requestId, "Draft request ID", 36);
    if (!/^[\da-f]{8}-[\da-f]{4}-4[\da-f]{3}-[89ab][\da-f]{3}-[\da-f]{12}$/i.test(key)) throw new DomainValidationError("Draft request ID is invalid.");
    const title = required(raw.title, "Title", 240);
    const caption = required(raw.caption, "Caption", 50_000);
    const intent = optional(raw.intent, "Editorial intent", 1000);
    const audience = optional(raw.audience, "Audience", 500);
    const cta = optional(raw.cta, "Call to action", 500);
    const format = raw.format;
    if (format !== "image" && format !== "carousel" && format !== "reel") throw new DomainValidationError("Choose an image, carousel, or Reel draft.");
    const mediaIds = normalizeHomeMediaIds(raw.mediaAssetIds);
    const uploads = mediaIds.length ? await this.media.requireAssets(accountId, brandId, mediaIds) : [];
    if (uploads.some(upload => upload.kind !== (format === "reel" ? "video" : "image")) || (format !== "carousel" && uploads.length > 1)) {
      throw new DomainValidationError("Choose artwork that matches this format.");
    }
    const token = digest([accountId, workspaceId, brandId, key.toLowerCase()]);
    const fingerprint = digest([title, caption, intent, audience, cta, format, mediaIds]);
    const createdAt = this.now().toISOString();
    const campaign = createManualCampaign({ id: `manual-${token}`, workspaceId, brandId, name: title, objective: intent || "Owner-written draft", createdAt });
    const asset = createContentAsset({
      id: `asset-${token}`, campaign, channel: "instagram", format, audience: audience || "Not specified", topic: title,
      hookType: "Owner-written", cta: cta || "Not specified", createdAt,
    });
    const version = createInitialContentVersion({
      id: `version-${token}`, asset, content: caption, supportingClaimIds: [], actor: "user", action: "manual-edit", createdAt,
      libraryAssetRefs: uploads.map(media => ({
        libraryId: media.libraryId, libraryAssetId: media.id, libraryName: "Kairo Media", provider: "manual",
        externalId: media.id, name: media.name, kind: media.kind, mimeType: media.mimeType, indexedAt: media.indexedAt,
      })),
    });
    return this.repo.saveManualDraft(accountId, campaign, { ...asset, currentVersion: 1 }, version, fingerprint);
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
