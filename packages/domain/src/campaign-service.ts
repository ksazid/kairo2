import { createHash, randomUUID } from "node:crypto";
import { readEditorialBriefFromPremise, type EditorialDraftScope } from "@kairo/contracts";
import { editorialComplianceFindings } from "./editorial-compliance";
import { ConcurrencyConflictError, DomainValidationError, ResourceNotFoundError } from "./index";
import type { ResearchRepository } from "./research-service";
import { appendContentVersion, createCampaign, createContentAsset, createInitialContentVersion, normalizeLibraryAssetRefs, type Campaign, type ContentAsset, type ContentChannel, type ContentLibraryAssetReference, type ContentVersion, type MediaSource } from "./campaign";
import { contentWithoutStockAttribution, resolveMediaSource } from "./media-source";
import type { ContentAssetLibraryRepository } from "./content-asset-library";
import { assertVideoProjectScope, parseVideoProject, type VideoProject } from "./video-project";

export interface CampaignDetail { campaign: Campaign; saved?: boolean; assets: Array<{ asset: ContentAsset; versions: ContentVersion[] }> }
export interface CampaignRepository {
  saveCampaign(accountId: string, campaign: Campaign): Promise<Campaign>;
  listCampaigns(accountId: string, brandId: string): Promise<Campaign[]>;
  getCampaign(accountId: string, brandId: string, campaignId: string): Promise<CampaignDetail | null>;
  setCampaignSaved?(accountId: string, brandId: string, campaignId: string, saved: boolean): Promise<boolean>;
  saveAssetWithVersion(accountId: string, asset: ContentAsset, version: ContentVersion): Promise<CampaignDetail>;
  appendVersion(accountId: string, brandId: string, campaignId: string, assetId: string, expectedVersion: number, build: (asset: ContentAsset, parent: ContentVersion) => ContentVersion): Promise<CampaignDetail>;
  archiveDuplicateAssets?(accountId: string, brandId: string, keepAssetId: string, archiveAssetIds: string[]): Promise<{ keptAssetId: string; archivedAssetIds: string[]; skipped: Array<{ assetId: string; reason: string }> }>;
  archiveAsset?(accountId: string, brandId: string, assetId: string): Promise<{ assetId: string; status: "archived" }>;
}
export type GenerateContentAction = "initial-draft"|"alternative"|"simplify"|"expand"|"adjust-depth"|"strengthen-opening"|"regenerate-section";
export interface ContentGenerationPort { generate(input:{workspaceId:string;brandId:string;brandContextVersion:string;campaign:Campaign;asset:ContentAsset;parent:ContentVersion;action:GenerateContentAction;section?:string;editorial?:EditorialDraftScope;claims:Array<{id:string;text:string;classification:string;verificationState:string}>;brandBrain?:Array<{fieldKey:string;value:string;state:string}>}):Promise<ContentVersion> }

export function validateBrandDnaForGeneration(fields: readonly { fieldKey: string; value: string; state: string }[], format?: string): void {
  const active = new Map(fields.filter((field) => field.state !== "stale" && field.value.trim()).map((field) => [field.fieldKey, field.value.trim()]));
  const required = ["audience.primary", "voice.tone", "content.pillars", "content.preferred-topics"];
  if (["carousel", "reel", "video"].includes((format ?? "").toLowerCase())) required.push("content.visual-direction");
  const missing = required.filter((key) => !active.has(key));
  if (missing.length) { const labels: Record<string,string> = {"audience.primary":"Primary audience","voice.tone":"Voice tone","content.pillars":"Content pillars","content.preferred-topics":"Preferred topics","content.visual-direction":"Visual direction"}; throw new DomainValidationError("Brand voice & facts are not ready to generate content yet. Add: " + missing.map(k=>labels[k]?`${labels[k]} (${k})`:k).join(", ") + "."); }
}

export class CampaignService {
  constructor(private readonly campaigns: CampaignRepository, private readonly research: ResearchRepository, private readonly generator?:ContentGenerationPort, private readonly now: () => Date = () => new Date(), private readonly brandBrain?: (accountId:string, brandId:string) => Promise<Array<{fieldKey:string;value:string;state:string}>>) {}
  async createFromSelectedAngle(accountId: string, brandId: string, ideaId: string, input: { name: string; objective: string; plannedAssetCount?: number }): Promise<Campaign> {
    const bundle = await this.research.getIdeaBundle(accountId, brandId, ideaId);
    if (!bundle?.research) throw new ResourceNotFoundError("Research-ready Idea not found");
    const angle = bundle.angles.find((item) => item.status === "selected");
    if (!angle) throw new DomainValidationError("Campaign requires a selected Angle");
    return this.campaigns.saveCampaign(accountId, createCampaign({ id: randomUUID(), name: input.name, objective: input.objective, plannedAssetCount: input.plannedAssetCount, createdAt: this.now().toISOString(), lineage: { workspaceId: bundle.idea.workspaceId, brandId, ideaId, researchId: bundle.research.id, angleId: angle.id, angleStatus: angle.status, supportingClaimIds: angle.supportingClaimIds } }));
  }
  list(accountId: string, brandId: string): Promise<Campaign[]> { return this.campaigns.listCampaigns(accountId, brandId); }
  async keepOneDuplicate(accountId: string, brandId: string, input: { keepAssetId?: unknown; archiveAssetIds?: unknown; confirmed?: unknown }) {
    if (input?.confirmed !== true) throw new DomainValidationError("Confirm which copy to keep before archiving the others.");
    const keep = typeof input.keepAssetId === "string" ? input.keepAssetId.trim() : "";
    const archive = Array.isArray(input.archiveAssetIds) ? [...new Set(input.archiveAssetIds.filter((x): x is string => typeof x === "string" && Boolean(x.trim())).map(x => x.trim()))] : [];
    if (!keep || !archive.length || archive.length > 20 || archive.includes(keep)) throw new DomainValidationError("Choose one copy to keep and at least one other copy to archive.");
    if (!this.campaigns.archiveDuplicateAssets) throw new DomainValidationError("Archiving duplicates is not configured.");
    return this.campaigns.archiveDuplicateAssets(accountId, brandId, keep, archive);
  }
  async archiveDraft(accountId: string, brandId: string, assetId: string, input: { confirmed?: unknown }) {
    if (input?.confirmed !== true) throw new DomainValidationError("Confirm archiving this draft first. Archiving hides it from Posts; nothing is published or deleted.");
    const id = typeof assetId === "string" ? assetId.trim() : "";
    if (!id) throw new DomainValidationError("Choose a draft to archive.");
    if (!this.campaigns.archiveAsset) throw new DomainValidationError("Archiving drafts is not configured.");
    return this.campaigns.archiveAsset(accountId, brandId, id);
  }
  get(accountId: string, brandId: string, campaignId: string): Promise<CampaignDetail | null> { return this.campaigns.getCampaign(accountId, brandId, campaignId); }
  async setSaved(accountId: string, brandId: string, campaignId: string, saved: boolean): Promise<boolean> {
    if (!this.campaigns.setCampaignSaved) throw new DomainValidationError("Saving campaigns is not configured.");
    return this.campaigns.setCampaignSaved(accountId, brandId, campaignId, saved);
  }
  async createAsset(accountId: string, brandId: string, campaignId: string, input: { channel: ContentChannel; format: string; audience: string; topic: string; hookType: string; cta: string; content: string; libraryAssetRefs?: ContentLibraryAssetReference[]; mediaSource?: MediaSource; mediaAttribution?: string }): Promise<CampaignDetail> {
    const detail = await this.campaigns.getCampaign(accountId, brandId, campaignId);
    if (!detail) throw new ResourceNotFoundError("Campaign not found");
    if (videoProjectOrNull(input.content)) throw new DomainValidationError("Create the Reel Content Asset first, then initialize its Video Project in Video Studio");
    const asset = createContentAsset({ id: randomUUID(), campaign: detail.campaign, channel: input.channel, format: input.format, audience: input.audience, topic: input.topic, hookType: input.hookType, cta: input.cta, createdAt: this.now().toISOString() });
    /* Server-authoritative mediaSource (QA e78a852 B.1):
       client-supplied mediaSource/mediaAttribution are STRIPPED
       here — a caller labelling stock "owner" must not persist.
       Provenance is recomputed from the library refs in the
       version constructor (AI mixed wins; owner/brand only from
       genuine refs; document/template/unknown/zero refs =>
       "none"). Caption text never creates provenance.
       OLD PATHS DISABLED: input.mediaSource trusted verbatim;
       refs carried no provenance at all (undefined). */
    const version = createInitialContentVersion({ id: randomUUID(), asset, content: input.content, supportingClaimIds: detail.campaign.supportingClaimIds, actor: "user", action: "manual-edit", createdAt: this.now().toISOString(), libraryAssetRefs: normalizeLibraryAssetRefs(input.libraryAssetRefs ?? []) });
    return this.campaigns.saveAssetWithVersion(accountId, { ...asset, currentVersion: 1 }, version);
  }
  async addPrivateDraft(accountId: string, brandId: string, campaignId: string, input: { requestId: string; format: string; topic: string; audience: string; cta: string; content: string }): Promise<{ assetId: string }> {
    if (!input || typeof input.requestId !== "string" || !/^[a-z0-9-]{16,80}$/i.test(input.requestId)) throw new DomainValidationError("Draft request ID is invalid.");
    if (!["image", "carousel", "reel"].includes(input.format)) throw new DomainValidationError("Choose an Instagram format.");
    if (typeof input.content !== "string" || input.content.trim().length > 2_200 || videoProjectOrNull(input.content)) throw new DomainValidationError("Enter a plain Instagram caption of up to 2,200 characters.");
    const detail = await this.campaigns.getCampaign(accountId, brandId, campaignId);
    if (!detail) throw new ResourceNotFoundError("Campaign not found");
    const digest = (values: string[]) => createHash("sha256").update(JSON.stringify(values)).digest("hex");
    const assetId = `campaign-draft-${digest([accountId, detail.campaign.workspaceId, brandId, campaignId, input.requestId])}`;
    const createdAt = this.now().toISOString();
    const asset = createContentAsset({ id: assetId, campaign: detail.campaign, channel: "instagram", format: input.format, audience: input.audience, topic: input.topic, hookType: "campaign-draft", cta: input.cta, createdAt });
    const firstVersionId = `draft-version-${digest([assetId, asset.format, asset.audience, asset.topic, asset.cta, input.content.trim()])}`;
    const version = createInitialContentVersion({ id: firstVersionId, asset, content: input.content, supportingClaimIds: detail.campaign.supportingClaimIds, actor: "user", action: "manual-edit", createdAt });
    function alreadySaved(current: CampaignDetail | null): boolean {
      const match = current?.assets.find(entry => entry.asset.id === assetId);
      if (!match) return false;
      if (match.versions[0]?.id !== firstVersionId) throw new ConcurrencyConflictError("This request already saved different draft details. Reopen the campaign before adding another draft.");
      return true;
    }
    if (!alreadySaved(detail)) {
      try {
        await this.campaigns.saveAssetWithVersion(accountId, { ...asset, currentVersion: 1 }, version);
      } catch (error) {
        // A concurrent retry, or a read failure after commit, must not create
        // another asset. Confirm it only if the original payload matches.
        if (!alreadySaved(await this.campaigns.getCampaign(accountId, brandId, campaignId))) throw error;
      }
    }
    return { assetId };
  }
  async prepareGeneratedAsset(accountId: string, brandId: string, campaignId: string, input: { channel: ContentChannel; format: string; audience: string; topic: string; hookType: string; cta: string; seedContent: string; assetId?: string; libraryAssetRefs?: ContentLibraryAssetReference[]; mediaSource?: MediaSource; mediaAttribution?: string }): Promise<ContentAsset> {
    if (!this.generator) throw new DomainValidationError("Content generation is not configured");
    const detail = await this.campaigns.getCampaign(accountId, brandId, campaignId);
    if (!detail) throw new ResourceNotFoundError("Campaign not found");
    const existing = input.assetId ? detail.assets.find(({ asset }) => asset.id === input.assetId)?.asset : undefined;
    if (existing) return existing;
    if (videoProjectOrNull(input.seedContent)) throw new DomainValidationError("Generated content seed must be plain content");
    const asset = createContentAsset({
      id: input.assetId ?? randomUUID(),
      campaign: detail.campaign,
      channel: input.channel,
      format: input.format,
      audience: input.audience,
      topic: input.topic,
      hookType: input.hookType,
      cta: input.cta,
      createdAt: this.now().toISOString(),
    });
    const version = createInitialContentVersion({
      id: randomUUID(),
      asset,
      content: input.seedContent,
      supportingClaimIds: detail.campaign.supportingClaimIds,
      actor: "user",
      action: "manual-edit",
      createdAt: this.now().toISOString(),
      libraryAssetRefs: normalizeLibraryAssetRefs(input.libraryAssetRefs ?? []),
      mediaSource: input.mediaSource, mediaAttribution: input.mediaAttribution,
    });
    /* Server-internal seeding: the claimed source is only the
       template-composite claim (e.g. Hunter stock artwork). The
       version constructor recomputes from refs, so mixed claims
       cannot hide AI and owner/stock claims cannot override
       genuine refs (QA e78a852 B.1). OLD PATH DISABLED: shape
       validation threw or trusted the claim over mixed refs. */
    const seeded = { ...asset, currentVersion: 1 };
    await this.campaigns.saveAssetWithVersion(accountId, seeded, version);
    return seeded;
  }
  appendManualEdit(accountId: string, brandId: string, campaignId: string, assetId: string, input: { expectedVersion: number; content: string }): Promise<CampaignDetail> {
    if (!Number.isInteger(input.expectedVersion) || input.expectedVersion < 1) throw new DomainValidationError("expectedVersion must be a positive integer");
    return this.campaigns.appendVersion(accountId, brandId, campaignId, assetId, input.expectedVersion, (asset, parent) => {
      const parentProject = videoProjectOrNull(parent.content);
      const nextProject = videoProjectOrNull(input.content);
      if (parentProject) {
        assertProjectForAsset(parentProject, asset);
        if (!nextProject) throw new DomainValidationError("Structured Reel Video Projects must be edited through Video Studio");
      }
      if (nextProject) assertProjectForAsset(nextProject, asset);
      return appendContentVersion({ id: randomUUID(), asset, parent, expectedVersion: input.expectedVersion, content: input.content, supportingClaimIds: parent.supportingClaimIds, actor: "user", action: "manual-edit", createdAt: this.now().toISOString() });
    });
  }
  async generateVersion(accountId:string,brandId:string,campaignId:string,assetId:string,input:{expectedVersion:number;action:GenerateContentAction;section?:string;brandContextVersion:string}):Promise<CampaignDetail>{
    if(!this.generator)throw new DomainValidationError("Content generation is not configured");
    if(!Number.isInteger(input.expectedVersion)||input.expectedVersion<1)throw new DomainValidationError("expectedVersion must be a positive integer");
    const detail=await this.campaigns.getCampaign(accountId,brandId,campaignId);if(!detail)throw new ResourceNotFoundError("Campaign not found");
    const bundle=detail.campaign.ideaId ? await this.research.getIdeaBundle(accountId,brandId,detail.campaign.ideaId) : null;
    if(detail.campaign.ideaId && !bundle?.research)throw new ResourceNotFoundError("Campaign Research not found");
    const research=bundle?.research;
    const entry=detail.assets.find(item=>item.asset.id===assetId);if(!entry)throw new ResourceNotFoundError("Content Asset not found");if(entry.asset.currentVersion!==input.expectedVersion)throw new ConcurrencyConflictError("Content Version is stale");const parent=entry.versions.at(-1);if(!parent)throw new ResourceNotFoundError("Content Version not found");
    const parentProject=videoProjectOrNull(parent.content);if(parentProject){assertProjectForAsset(parentProject,entry.asset);throw new DomainValidationError("Structured Reel Video Projects must be edited through Video Studio; generic AI transformations are not timeline-aware")}
    const brandBrain = this.brandBrain ? await this.brandBrain(accountId, brandId) : undefined;
    if (brandBrain) validateBrandDnaForGeneration(brandBrain, entry.asset.format);
    const editorial = bundle ? readEditorialBriefFromPremise(bundle.idea.premise) : undefined;
    const generated=await this.generator.generate({workspaceId:detail.campaign.workspaceId,brandId,brandContextVersion:input.brandContextVersion,campaign:detail.campaign,asset:entry.asset,parent,action:input.action,...(input.section?{section:input.section}:{}),...(editorial ? { editorial } : {}),claims:(research?.claims ?? []).map(c=>({id:c.id,text:c.text,classification:c.classification,verificationState:c.verificationState})),...(brandBrain ? {brandBrain} : {})});
    const violations = editorialComplianceFindings(editorial, generated.content);
    if (violations.length) throw new DomainValidationError(violations[0]!.message);
    const inheritedRefs=normalizeLibraryAssetRefs(parent.libraryAssetRefs??[]);const inherited={...generated,libraryAssetRefs:inheritedRefs,...resolveMediaSource({mediaSource:parent.mediaSource,mediaAttribution:parent.mediaAttribution,content:parent.content,refs:inheritedRefs})};
    return this.campaigns.appendVersion(accountId,brandId,campaignId,assetId,input.expectedVersion,()=>inherited);
  }
}

export class ContentAssetSelectionService {
  constructor(
    private readonly campaigns: CampaignRepository,
    private readonly libraries: ContentAssetLibraryRepository,
    private readonly now: () => Date = () => new Date(),
    private readonly id: () => string = randomUUID,
  ) {}

  async select(accountId: string, brandId: string, campaignId: string, assetId: string, input: { expectedVersion: number; libraryAssetIds: string[] }): Promise<CampaignDetail> {
    if (!Number.isInteger(input.expectedVersion) || input.expectedVersion < 1) throw new DomainValidationError("expectedVersion must be a positive integer");
    const ids = selectionIds(input.libraryAssetIds);
    const detail = await this.campaigns.getCampaign(accountId, brandId, campaignId);
    if (!detail) throw new ResourceNotFoundError("Campaign not found");
    const entry = detail.assets.find((item) => item.asset.id === assetId);
    if (!entry) throw new ResourceNotFoundError("Content Asset not found");
    if (entry.asset.currentVersion !== input.expectedVersion) throw new ConcurrencyConflictError("Content Version is stale");
    const current = entry.versions.at(-1);
    if (!current || current.version !== input.expectedVersion) throw new ResourceNotFoundError("Content Version not found");

    const references = await this.resolveReferences(accountId, brandId, detail.campaign.workspaceId, ids, current.libraryAssetRefs ?? []);
    if (JSON.stringify(current.libraryAssetRefs ?? []) === JSON.stringify(references)) throw new DomainValidationError("Selected production assets are unchanged");
    /* Provenance recomputed from the REMAINING refs (QA
       e78a852 B.2/B.3): AI wins mixed, genuine owner/brand refs
       select owner/brand, unknown/document/video subsets derive
       nothing, detach-all persists explicit "none". The parent
       source is only the template-composite claim, honoured
       while that artwork remains. OLD PATHS DISABLED: new-media
       heuristics preserved parent stock/AI over any subset;
       detach left NULL and the caption line resurrected. */
    const selected = resolveMediaSource({
      mediaSource: current.mediaSource,
      mediaAttribution: current.mediaAttribution,
      content: current.content,
      refs: references,
    });
    const selectedSource = selected.mediaSource ?? "none";

    return this.campaigns.appendVersion(accountId, brandId, campaignId, assetId, input.expectedVersion, (asset, parent) => appendContentVersion({
      id: this.id(),
      asset,
      parent,
      expectedVersion: input.expectedVersion,
      // Replacing/detaching media strips stale label lines in the
      // same version so caption and structured source agree.
      content: selectedSource === "stock"
        ? parent.content
        : contentWithoutStockAttribution(parent.content),
      mediaSource: selectedSource,
      ...(selectedSource === "stock" && selected.mediaAttribution
        ? { mediaAttribution: selected.mediaAttribution } : {}),
      supportingClaimIds: parent.supportingClaimIds,
      actor: "user",
      action: "asset-selection",
      createdAt: this.now().toISOString(),
      libraryAssetRefs: references,
    }));
  }

  private async resolveReferences(accountId: string, brandId: string, workspaceId: string, ids: string[], currentRefs: ContentLibraryAssetReference[]): Promise<ContentLibraryAssetReference[]> {
    if (!ids.length) return [];
    const trustedCurrent = new Map(currentRefs.map((reference) => [reference.libraryAssetId, reference]));
    const newIds = ids.filter((id) => !trustedCurrent.has(id));
    if (!newIds.length) return normalizeLibraryAssetRefs(ids.map((id) => trustedCurrent.get(id)!));

    const [assets, libraries] = await Promise.all([
      this.libraries.getAssetsByIds ? this.libraries.getAssetsByIds(accountId, brandId, newIds) : this.libraries.listAssets(accountId, brandId),
      this.libraries.listLibraries(accountId, brandId),
    ]);
    const assetMap = new Map(assets.filter((item) => newIds.includes(item.id)).map((item) => [item.id, item]));
    const libraryMap = new Map(libraries.map((item) => [item.id, item]));
    const resolved = new Map<string, ContentLibraryAssetReference>();
    for (const id of newIds) {
      const item = assetMap.get(id);
      if (!item || item.brandId !== brandId || item.workspaceId !== workspaceId) throw new ResourceNotFoundError("Content Asset Library item not found");
      const library = libraryMap.get(item.libraryId);
      if (!library || library.brandId !== brandId || library.workspaceId !== workspaceId) throw new ResourceNotFoundError("Content Asset Library item not found");
      resolved.set(id, {
        libraryId: library.id,
        libraryAssetId: item.id,
        libraryName: library.name,
        provider: library.provider,
        externalId: item.externalId,
        name: item.name,
        kind: item.kind,
        mimeType: item.mimeType,
        ...(item.source ? { source: item.source } : {}),
        ...(item.providerRef ? { providerRef: item.providerRef } : {}),
        ...(item.previewRef ? { previewRef: item.previewRef } : {}),
        indexedAt: item.indexedAt,
      });
    }
    return normalizeLibraryAssetRefs(ids.map((id) => trustedCurrent.get(id) ?? resolved.get(id)!));
  }
}

function selectionIds(value: unknown): string[] {
  if (!Array.isArray(value)) throw new DomainValidationError("libraryAssetIds must be a list");
  if (value.length > 12) throw new DomainValidationError("Select at most 12 production assets");
  const ids = value.map((item) => {
    if (typeof item !== "string" || !item.trim()) throw new DomainValidationError("libraryAssetIds contains an invalid asset id");
    const normalized = item.trim();
    if (normalized.length > 600) throw new DomainValidationError("libraryAssetIds contains an asset id that is too long");
    return normalized;
  });
  if (new Set(ids).size !== ids.length) throw new DomainValidationError("libraryAssetIds must not contain duplicates");
  return ids;
}
function videoProjectOrNull(content:string):VideoProject|null{try{return parseVideoProject(content)}catch{return null}}
function assertProjectForAsset(project:VideoProject,asset:ContentAsset):VideoProject{if(asset.format.trim().toLowerCase()!=="reel")throw new DomainValidationError("Video Project content requires a Reel Content Asset");return assertVideoProjectScope(project,{workspaceId:asset.workspaceId,brandId:asset.brandId,campaignId:asset.campaignId,assetId:asset.id})}
