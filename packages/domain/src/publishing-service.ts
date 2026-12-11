import { automaticPublishingBlock, automaticPublishingMediaBlock, publishingTypeForFormat } from "@kairo/contracts";
import { randomUUID } from "node:crypto";
import type { KairoRepository } from "./index";
import { ConcurrencyConflictError, DomainValidationError, ResourceNotFoundError } from "./index";
import type { CampaignRepository } from "./campaign-service";
import { ReviewService, type ReviewRepository } from "./review-service";
import {
  applyPublishAttempt,
  beginPublishAttempt,
  cancelPublishCommand,
  connectChannelAccount,
  createPublishCommand,
  createPrivateInstagramPublishCommand,
  createVerifiedPublishCommand,
  createPublishedPost,
  reconcilePublishAttempt,
  retryPublishCommand,
  type ChannelAccount,
  type PublishAttempt,
  type PublishCapability,
  type PublishChannel,
  type PublishCommand,
  type PublishContentType,
  type PublishMediaItem,
  type PrivatePublishingMedia,
  type PublishOptions,
  type PublishStatus,
  type PublishedPost,
  type RenderedMediaApproval,
} from "./publishing";

export interface PublishingRepository {
  resumeInstagramPublish?(accountId: string, command: PublishCommand, at: string): Promise<PublishCommand>;
  bindPrivateMedia?(accountId: string, brandId: string, libraryAssetId: string): Promise<PrivatePublishingMedia>;
  resolvePrivateMedia?(accountId: string, brandId: string, ids: string[], scheduledFor: string): Promise<PublishMediaItem[]>;
  saveChannelAccount(accountId: string, channel: ChannelAccount): Promise<ChannelAccount>;
  getChannelAccount(accountId: string, brandId: string, id: string): Promise<ChannelAccount | null>;
  listChannelAccounts(accountId: string, brandId: string): Promise<ChannelAccount[]>;
  saveCommand(accountId: string, command: PublishCommand): Promise<PublishCommand>;
  getCommand(accountId: string, brandId: string, id: string): Promise<PublishCommand | null>;
  getCommandByApproval(accountId: string, brandId: string, approvalId: string): Promise<PublishCommand | null>;
  listCommands(accountId: string, brandId: string, from?: string, to?: string): Promise<PublishCommand[]>;
  rescheduleCommand(accountId: string, before: PublishCommand, after: PublishCommand): Promise<PublishCommand>;
  cancelCommand(accountId: string, brandId: string, id: string, expectedScheduledFor?: string): Promise<PublishCommand>;
  recordDispatch(accountId: string, command: PublishCommand, attempt: PublishAttempt): Promise<PublishAttempt>;
  getLatestAttempt(accountId: string, brandId: string, commandId: string): Promise<PublishAttempt | null>;
  recordOutcome(accountId: string, command: PublishCommand, attempt: PublishAttempt, post?: PublishedPost): Promise<PublishCommand>;
  getRenderedMediaApproval?(accountId: string, brandId: string, assetId: string): Promise<RenderedMediaApproval | null>;
}

export class PublishingService {
  constructor(
    private core: KairoRepository,
    private campaigns: CampaignRepository,
    private reviews: ReviewRepository,
    private publishing: PublishingRepository,
    private now: () => Date = () => new Date(),
    private publishingWorkerEnabled?: boolean,
  ) {}

  async connect(
    accountId: string,
    brandId: string,
    input: { channel: PublishChannel; accountRef: string; displayName: string; credentialRef: string; authMethod?: ChannelAccount["authMethod"]; capabilities: PublishCapability[] },
  ) {
    const brand = await this.core.getBrandForAccount(accountId, brandId);
    if (!brand) throw new ResourceNotFoundError("Brand not found");
    return this.publishing.saveChannelAccount(
      accountId,
      connectChannelAccount({ id: randomUUID(), workspaceId: brand.workspaceId, brandId, connectedAt: this.now().toISOString(), ...input }),
    );
  }

  accounts(accountId: string, brandId: string) {
    return this.publishing.listChannelAccounts(accountId, brandId);
  }

  async account(accountId: string, brandId: string, channelAccountId: string) {
    const channel = await this.publishing.getChannelAccount(accountId, brandId, channelAccountId);
    if (!channel) throw new ResourceNotFoundError("Channel Account not found");
    return channel;
  }

  executionBlock(channel: PublishChannel, type: PublishContentType) {
    return this.publishingWorkerEnabled === undefined ? undefined : automaticPublishingBlock(channel, type, this.publishingWorkerEnabled);
  }

  private assertExecution(channel: ChannelAccount, type: PublishContentType, format?: string) {
    if (this.publishingWorkerEnabled === undefined) return;
    if (format !== undefined && publishingTypeForFormat(format) !== type) {
      throw new DomainValidationError("Publishing must use the exact format of the saved content version.");
    }
    const blocked = this.executionBlock(channel.channel, type);
    if (blocked) throw new DomainValidationError(blocked);
    if (channel.status !== "connected") throw new DomainValidationError("Reconnect the approved publishing account first.");
    if (!channel.capabilities.includes(capabilityFor(type))) throw new DomainValidationError("The approved account does not allow this publishing format.");
  }

  async checkDistributionFormat(accountId: string, brandId: string, campaignId: string, assetId: string, channel: ChannelAccount, type: PublishContentType) {
    if (this.publishingWorkerEnabled === undefined) return;
    const asset = (await this.campaigns.getCampaign(accountId, brandId, campaignId))?.assets.find(entry => entry.asset.id === assetId)?.asset;
    if (!asset) throw new ResourceNotFoundError("Content Asset not found");
    if (asset.channel !== channel.channel) throw new DomainValidationError("The publishing destination must match the saved content channel.");
    this.assertExecution(channel, type, asset.format);
  }

  async schedule(
    accountId: string,
    brandId: string,
    campaignId: string,
    assetId: string,
    input: { channelAccountId: string; contentType: PublishContentType; mediaItems?: PublishMediaItem[]; options?: PublishOptions; scheduledFor?: string; expectedVersion?: number; publishNowFrom?: { commandId: string; scheduledFor: string; status: "scheduled" | "cancelled" } },
  ) {
    const detail = await this.campaigns.getCampaign(accountId, brandId, campaignId);
    if (!detail) throw new ResourceNotFoundError("Campaign not found");
    const entry = detail.assets.find((x) => x.asset.id === assetId);
    if (!entry) throw new ResourceNotFoundError("Content Asset not found");
    const version = entry.versions.at(-1);
    if (!version) throw new ResourceNotFoundError("Content Version not found");
    if (input.expectedVersion !== undefined && entry.asset.currentVersion !== input.expectedVersion) {
      throw new ConcurrencyConflictError("Content Version is stale.");
    }
    const channel = await this.account(accountId, brandId, input.channelAccountId);
    const approval = await this.reviews.getApprovalForDestination(accountId, brandId, assetId, {
      channel: channel.channel,
      accountRef: channel.accountRef,
    });
    if (!approval) throw new ResourceNotFoundError("Content Approval not found for destination");

    const createdAt = this.now().toISOString();
    const immediate = input.scheduledFor === undefined;
    const request = { ...input, scheduledFor: input.scheduledFor ?? createdAt };
    const existing = await this.publishing.getCommandByApproval(accountId, brandId, approval.id);
    if (input.publishNowFrom !== undefined) {
      const expected = input.publishNowFrom;
      const previousTime = calendarTimestamp(expected?.scheduledFor);
      if (!immediate || input.expectedVersion === undefined || !existing ||
          expected.commandId !== existing.id || existing.assetId !== assetId || existing.campaignId !== campaignId ||
          existing.versionId !== version.id || existing.channelAccountId !== channel.id ||
          !["scheduled", "cancelled"].includes(expected.status) || expected.status !== existing.status ||
          existing.attemptCount !== 0 || existing.providerPublishId || existing.publishedUrl || existing.metaContainerId ||
          (existing.status === "scheduled" && Date.parse(existing.scheduledFor) <= Date.parse(createdAt)) ||
          !sameScheduleRequest(existing, { ...request, options: input.options ?? existing.options, scheduledFor: previousTime })) {
        throw new ConcurrencyConflictError("The original publish request changed or is already due. Refresh before publishing.");
      }
      return this.moveUnsentCommand(accountId, brandId, existing, createdAt);
    }
    if (existing) {
      if (existing.status === "cancelled") throw new ConcurrencyConflictError("This schedule was cancelled. Open Calendar to choose a new time.");
      const comparable = immediate && Date.parse(existing.scheduledFor) === Date.parse(existing.createdAt)
        ? { ...request, scheduledFor: existing.scheduledFor }
        : request;
      if (!sameScheduleRequest(existing, comparable)) throw new ConcurrencyConflictError("Destination already has a different publish command");
      return existing;
    }
    if (this.publishingWorkerEnabled !== undefined && entry.asset.channel !== channel.channel) throw new DomainValidationError("The publishing destination must match the saved content channel.");
    this.assertExecution(channel, request.contentType, entry.asset.format);
    const mediaBlock = automaticPublishingMediaBlock(channel.channel, request.contentType,
      (version.libraryAssetRefs ?? []).filter(item => item.kind === "image").map(item => item.mimeType));
    if (mediaBlock) throw new DomainValidationError(mediaBlock);
    const renderedApproval = request.contentType === "carousel"
      ? await this.publishing.getRenderedMediaApproval?.(accountId, brandId, assetId) ?? null
      : null;
    if (request.contentType === "carousel" && !renderedApproval) {
      throw new ResourceNotFoundError("Approved rendered media not found for Content Asset");
    }
    const privateRefs = (version.libraryAssetRefs ?? []).filter(item => (item.kind === "image" || item.kind === "video") && !item.previewRef);
    if (channel.channel === "instagram" && (request.contentType === "image" || request.contentType === "reel") && privateRefs.length && this.publishing.bindPrivateMedia) {
      const attachedMedia = (version.libraryAssetRefs ?? []).filter(item => item.kind === "image" || item.kind === "video");
      if (attachedMedia.length !== 1 || input.mediaItems?.length)
        throw new DomainValidationError("Instagram publishing requires exactly one attached approved private asset.");
      const binding = await this.publishing.bindPrivateMedia(accountId, brandId, privateRefs[0]!.libraryAssetId);
      return this.publishing.saveCommand(accountId, createPrivateInstagramPublishCommand({
        id: randomUUID(), approval, currentVersionId: version.id, channelAccount: channel,
        contentType: request.contentType, options: request.options, scheduledFor: request.scheduledFor, createdAt,
      }, binding));
    }
    // Approved media is locked: client-supplied media must exactly match the
    // approved version's attached public refs, never swap in other media.
    if (input.mediaItems !== undefined) {
      const approvedPublic = (version.libraryAssetRefs ?? [])
        .filter((item) => (item.kind === "image" || item.kind === "video") && (item.previewRef || item.providerRef))
        .map((item) => ({ kind: item.kind as "image" | "video", url: (item.previewRef ?? item.providerRef)! }));
      const carouselRendered = request.contentType === "carousel" && renderedApproval;
      if (!carouselRendered && !sameMedia(approvedPublic, input.mediaItems)) {
        throw new DomainValidationError("Publishing media does not match the approved version. Review the attached media before scheduling.");
      }
      if (carouselRendered && input.mediaItems.length) {
        throw new DomainValidationError("Carousel publishing uses the approved rendered slides; other media cannot be substituted.");
      }
    }
    const privateMedia = !input.mediaItems && privateRefs.length && this.publishing.resolvePrivateMedia
      ? await this.publishing.resolvePrivateMedia(accountId, brandId, privateRefs.map(item => item.libraryAssetId), request.scheduledFor) : [];
    const mediaItems = input.mediaItems ?? [...privateMedia, ...(version.libraryAssetRefs ?? [])
      .filter((item) => (item.kind === "image" || item.kind === "video") && item.previewRef)
      .map((item) => ({ kind: item.kind as "image" | "video", url: item.previewRef! }))];
    const commandInput = {
        id: randomUUID(),
        approval,
        currentVersionId: version.id,
        channelAccount: channel,
        contentType: request.contentType,
        mediaItems,
        options: request.options,
        scheduledFor: request.scheduledFor,
        createdAt,
      };
    return this.publishing.saveCommand(
      accountId,
      renderedApproval ? createVerifiedPublishCommand({ ...commandInput, renderedApproval }) : createPublishCommand(commandInput),
    );
  }

  calendar(accountId: string, brandId: string, from?: string, to?: string) {
    return this.publishing.listCommands(accountId, brandId, from, to);
  }

  async begin(accountId: string, brandId: string, commandId: string) {
    const command = await this.requireCommand(accountId, brandId, commandId);
    const attempt = beginPublishAttempt({ id: randomUUID(), command, startedAt: this.now().toISOString() });
    return this.publishing.recordDispatch(accountId, applyPublishAttempt(command, attempt), attempt);
  }

  async reconcile(
    accountId: string,
    brandId: string,
    commandId: string,
    input: { outcome: "published" | "failed" | "unknown"; externalPostId?: string; providerCorrelationId?: string; failureCode?: string },
  ) {
    const command = await this.requireCommand(accountId, brandId, commandId);
    const current = await this.publishing.getLatestAttempt(accountId, brandId, commandId);
    if (!current) throw new ResourceNotFoundError("Publish Attempt not found");
    const attempt = reconcilePublishAttempt({ attempt: current, checkedAt: this.now().toISOString(), ...input });
    const completed = applyPublishAttempt(command, attempt);
    const post = completed.status === "published" ? createPublishedPost({ id: randomUUID(), command: completed, attempt }) : undefined;
    return this.publishing.recordOutcome(accountId, completed, attempt, post);
  }

  /** Safe resolve path for an unknown outcome. Never retries: the user must
   * confirm they checked the destination. Published records the permalink;
   * not-published marks failed so a separate, explicit retry becomes possible. */
  async resolveUnknown(accountId: string, brandId: string, commandId: string,
    input: { outcome?: unknown; confirmedCheckedDestination?: unknown; publishedUrl?: unknown }) {
    if (input?.confirmedCheckedDestination !== true)
      throw new DomainValidationError("Check the destination account first, then confirm what you found. Kairo will not retry an unconfirmed publish.");
    if (input.outcome !== "published" && input.outcome !== "not-published")
      throw new DomainValidationError("Choose whether the post is live on the destination or not there.");
    const command = await this.requireCommand(accountId, brandId, commandId);
    if (command.status !== "unknown")
      throw new ConcurrencyConflictError("This publish outcome is no longer unknown. Refresh before continuing.");
    const current = await this.publishing.getLatestAttempt(accountId, brandId, commandId);
    if (!current) throw new ResourceNotFoundError("Publish Attempt not found");
    let publishedUrl: string | undefined;
    if (input.outcome === "published") {
      if (typeof input.publishedUrl !== "string") throw new DomainValidationError("Paste the live post link so Kairo can record the correct permalink.");
      try { const url = new URL(input.publishedUrl.trim()); if (url.protocol !== "https:" || url.username || url.password) throw new Error(); publishedUrl = url.toString(); }
      catch { throw new DomainValidationError("Paste the live post link as a valid https URL."); }
    }
    const attempt = reconcilePublishAttempt({ attempt: current, checkedAt: this.now().toISOString(),
      outcome: input.outcome === "published" ? "published" : "failed",
      ...(input.outcome === "published" ? { externalPostId: command.providerPublishId ?? publishedUrl! } : { failureCode: "user-confirmed-not-published" }) });
    const completed = { ...applyPublishAttempt(command, attempt), ...(publishedUrl ? { publishedUrl } : {}) };
    const post = completed.status === "published" ? createPublishedPost({ id: randomUUID(), command: completed, attempt }) : undefined;
    return this.publishing.recordOutcome(accountId, completed, attempt, post);
  }

  async retry(accountId: string, brandId: string, commandId: string) {
    const command = await this.requireCommand(accountId, brandId, commandId);
    const retried = retryPublishCommand(command, this.now().toISOString());
    if (this.publishingWorkerEnabled !== undefined) this.assertExecution(await this.account(accountId, brandId, command.channelAccountId), command.contentType);
    return this.publishing.saveCommand(accountId, retried);
  }

  async resumeInstagramPublish(accountId: string, brandId: string, commandId: string, input: { campaignId: string; assetId: string; expectedVersion: number }, format: "reel" | "carousel") {
    const command = await this.requireCommand(accountId, brandId, commandId);
    if (!input || input.expectedVersion !== command.version || input.assetId !== command.assetId || input.campaignId !== command.campaignId)
      throw new ConcurrencyConflictError("Content Version is stale. Refresh before resuming.");
    if (command.channel !== "instagram" || command.contentType !== format || !this.publishing.resumeInstagramPublish)
      throw new DomainValidationError("This request cannot be resumed for this Instagram format.");
    this.assertExecution(await this.account(accountId, brandId, command.channelAccountId), format);
    return this.publishing.resumeInstagramPublish(accountId, command, this.now().toISOString());
  }

  async reschedule(accountId: string, brandId: string, commandId: string, input: { scheduledFor: string; expectedScheduledFor: string; expectedStatus: "scheduled" | "cancelled" }) {
    const nextTime = calendarTimestamp(input?.scheduledFor);
    const previousTime = calendarTimestamp(input?.expectedScheduledFor);
    const now = this.now().getTime();
    if (Date.parse(nextTime) <= now) throw new DomainValidationError("Choose a future publishing time.");
    if (input?.expectedStatus !== "scheduled" && input?.expectedStatus !== "cancelled") throw new DomainValidationError("A pending or cancelled schedule is required.");
    const before = await this.requireCommand(accountId, brandId, commandId);
    if (before.status !== input.expectedStatus || Date.parse(before.scheduledFor) !== Date.parse(previousTime) || before.attemptCount !== 0) {
      throw new ConcurrencyConflictError("Schedule changed or was already dispatched. Refresh Calendar.");
    }
    return this.moveUnsentCommand(accountId, brandId, before, nextTime);
  }

  private async moveUnsentCommand(accountId: string, brandId: string, before: PublishCommand, nextTime: string) {
    const detail = await this.campaigns.getCampaign(accountId, brandId, before.campaignId);
    const entry = detail?.assets.find(x => x.asset.id === before.assetId);
    const version = entry?.versions.at(-1);
    if (!version || version.id !== before.versionId || entry?.asset.currentVersion !== before.version) {
      throw new ConcurrencyConflictError("Content Version is stale. Review the current version before scheduling.");
    }
    const channel = await this.account(accountId, brandId, before.channelAccountId);
    this.assertExecution(channel, before.contentType, entry?.asset.format);
    if (channel.status !== "connected" || channel.channel === "manual" || !channel.capabilities.includes(capabilityFor(before.contentType))) {
      throw new DomainValidationError("Reconnect the approved publishing destination before scheduling.");
    }
    const approval = await this.reviews.getApprovalForDestination(accountId, brandId, before.assetId, {
      channel: channel.channel, accountRef: channel.accountRef,
    });
    if (!approval || approval.id !== before.approvalId || approval.versionId !== before.versionId) {
      throw new ConcurrencyConflictError("The publishing approval changed. Review the current version.");
    }
    const commandInput = { id: before.id, approval, currentVersionId: version.id, channelAccount: channel,
      contentType: before.contentType, mediaItems: before.mediaItems, options: before.options, scheduledFor: nextTime, createdAt: before.createdAt };
    let after: PublishCommand;
    if (before.contentType === "carousel") {
      const rendered = await this.publishing.getRenderedMediaApproval?.(accountId, brandId, before.assetId);
      if (!rendered || rendered.assetVersionId !== before.approvedAssetVersionId || rendered.mediaFingerprint !== before.approvedMediaFingerprint) {
        throw new ConcurrencyConflictError("The approved carousel render changed. Review it before scheduling.");
      }
      after = createVerifiedPublishCommand({ ...commandInput, renderedApproval: rendered });
    } else {
      const refs = (version.libraryAssetRefs ?? []).filter(item => item.kind === "image" || item.kind === "video");
      const privateRefs = refs.filter(item => !item.previewRef);
      if (before.channel === "instagram" && (before.contentType === "image" || before.contentType === "reel") && privateRefs.length && this.publishing.bindPrivateMedia) {
        if (refs.length !== 1)
          throw new DomainValidationError("Instagram publishing requires exactly one attached approved private asset.");
        const id = privateRefs[0]!.libraryAssetId;
        const binding = await this.publishing.bindPrivateMedia(accountId, brandId, id);
        if (before.approvedAssetVersionId && before.approvedAssetVersionId !== before.versionId && !before.mediaItems?.length) {
          if (before.approvedAssetVersionId !== binding.assetId || before.approvedMediaFingerprint !== binding.fingerprint)
            throw new ConcurrencyConflictError("The original media does not match this approved version. Review the media before scheduling.");
        } else {
          // A legacy schedule kept a signed URL rather than an ID. Verify object identity before upgrading it.
          const fresh = await this.publishing.resolvePrivateMedia?.(accountId, brandId, [id], new Date(this.now().getTime() + 5_000).toISOString());
          if (before.mediaItems?.length !== 1 || fresh?.length !== 1 || !samePrivateObject(before.mediaItems[0], fresh[0]!))
            throw new ConcurrencyConflictError("The original media does not match this approved version. Review the media before scheduling.");
        }
        after = createPrivateInstagramPublishCommand({ ...commandInput, mediaItems: [] }, binding);
        return this.publishing.rescheduleCommand(accountId, before, after);
      }
      if (privateRefs.length > 0) {
        if (!this.publishing.resolvePrivateMedia) throw new DomainValidationError("Private media is unavailable for rescheduling.");
        const fresh = await this.publishing.resolvePrivateMedia(accountId, brandId, privateRefs.map(ref => ref.libraryAssetId), nextTime);
        const old = before.mediaItems ?? [];
        const publicRefs = refs.filter(ref => ref.previewRef).map(ref => ({ kind: ref.kind as "image" | "video", url: ref.previewRef! }));
        if (fresh.length !== privateRefs.length || old.length !== fresh.length + publicRefs.length ||
          !fresh.every((item, index) => samePrivateObject(old[index], item)) ||
          !sameMedia(old.slice(fresh.length), publicRefs)) {
          throw new ConcurrencyConflictError("The original media does not match this approved version. Review the media before scheduling.");
        }
        commandInput.mediaItems = [...fresh, ...publicRefs];
      } else if (before.mediaItems?.some(item => new URL(item.url).searchParams.has("X-Amz-Signature"))) {
        throw new DomainValidationError("Kairo cannot renew this media link. Review and attach it again before scheduling.");
      }
      if (before.channel === "instagram" && before.approvedAssetVersionId && before.approvedAssetVersionId !== before.versionId && !before.mediaItems?.length) {
        throw new ConcurrencyConflictError("The original media does not match this approved version. Review the media before scheduling.");
      }
      after = createPublishCommand(commandInput);
    }
    return this.publishing.rescheduleCommand(accountId, before, after);
  }

  async cancel(accountId: string, brandId: string, commandId: string, expectedScheduledFor?: string) {
    const command = await this.requireCommand(accountId, brandId, commandId);
    const expected = expectedScheduledFor === undefined ? undefined : calendarTimestamp(expectedScheduledFor);
    if (expected !== undefined && Date.parse(command.scheduledFor) !== Date.parse(expected)) throw new ConcurrencyConflictError("Schedule changed. Refresh Calendar.");
    if (command.status !== "cancelled") cancelPublishCommand(command);
    return this.publishing.cancelCommand(accountId, brandId, commandId, expected);
  }

  private async requireCommand(accountId: string, brandId: string, id: string) {
    const command = await this.publishing.getCommand(accountId, brandId, id);
    if (!command) throw new ResourceNotFoundError("Publish Command not found");
    return command;
  }
}

export type DistributionDestinationInput = {
  assetId: string;
  expectedVersion: number;
  channelAccountId: string;
  contentType: PublishContentType;
  mediaItems?: PublishMediaItem[];
  options?: PublishOptions;
};

export type DistributionDestinationStatus = PublishStatus | "unsupported" | "reconnect-required" | "rejected";

export type DistributionDestinationResult = {
  assetId: string;
  channelAccountId: string;
  status: DistributionDestinationStatus;
  channel?: PublishChannel;
  accountRef?: string;
  commandId?: string;
  reason?: string;
};

export type DistributionResult = {
  campaignId: string;
  scheduledFor: string;
  destinations: DistributionDestinationResult[];
};

export class PublishingGateway {
  constructor(private reviews: ReviewService, private publishing: PublishingService) {}

  async distribute(
    accountId: string,
    brandId: string,
    campaignId: string,
    input: { scheduledFor: string; destinations: DistributionDestinationInput[] },
  ): Promise<DistributionResult> {
    if (!input || typeof input !== "object") throw new DomainValidationError("distribution request is required");
    if (typeof input.scheduledFor !== "string" || Number.isNaN(Date.parse(input.scheduledFor))) {
      throw new DomainValidationError("scheduledFor must be a valid timestamp");
    }
    if (!Array.isArray(input.destinations) || input.destinations.length < 1 || input.destinations.length > 20) {
      throw new DomainValidationError("destinations must contain between 1 and 20 items");
    }

    const seen = new Set<string>();
    const destinations: DistributionDestinationResult[] = [];
    const rawDestinations = input.destinations as unknown[];
    for (let index = 0; index < rawDestinations.length; index += 1) {
      const destination = distributionDestination(rawDestinations[index], index);
      const key = `${destination.assetId}:${destination.channelAccountId}`;
      if (seen.has(key)) {
        destinations.push({ assetId: destination.assetId, channelAccountId: destination.channelAccountId, status: "rejected", reason: "Duplicate destination" });
        continue;
      }
      seen.add(key);

      let channel: ChannelAccount;
      try {
        channel = await this.publishing.account(accountId, brandId, destination.channelAccountId);
      } catch (error) {
        if (error instanceof ResourceNotFoundError) {
          destinations.push({ assetId: destination.assetId, channelAccountId: destination.channelAccountId, status: "rejected", reason: "Destination unavailable" });
          continue;
        }
        throw error;
      }

      const safe = { assetId: destination.assetId, channelAccountId: destination.channelAccountId, channel: channel.channel, accountRef: channel.accountRef };
      if (channel.status === "reconnect-required") {
        destinations.push({ ...safe, status: "reconnect-required", reason: "Channel account must be reconnected" });
        continue;
      }
      if (channel.status === "disabled") {
        destinations.push({ ...safe, status: "rejected", reason: "Channel account is disabled" });
        continue;
      }
      const blocked = this.publishing.executionBlock(channel.channel, destination.contentType);
      if (blocked) {
        destinations.push({ ...safe, status: "unsupported", reason: blocked });
        continue;
      }
      if (channel.channel !== "manual" && !channel.capabilities.includes(capabilityFor(destination.contentType))) {
        destinations.push({ ...safe, status: "unsupported", reason: `${destination.contentType} is not supported by this destination` });
        continue;
      }

      try {
        await this.publishing.checkDistributionFormat(accountId, brandId, campaignId, destination.assetId, channel, destination.contentType);
        await this.reviews.approve(accountId, brandId, campaignId, destination.assetId, {
          expectedVersion: destination.expectedVersion,
          destination: { channel: channel.channel, accountRef: channel.accountRef },
        });
        const command = await this.publishing.schedule(accountId, brandId, campaignId, destination.assetId, {
          channelAccountId: destination.channelAccountId,
          contentType: destination.contentType,
          mediaItems: destination.mediaItems,
          options: destination.options,
          scheduledFor: input.scheduledFor,
          expectedVersion: destination.expectedVersion,
        });
        destinations.push({ ...safe, status: command.status, commandId: command.id });
      } catch (error) {
        destinations.push({ ...safe, status: "rejected", reason: safeReason(error) });
      }
    }

    return { campaignId, scheduledFor: input.scheduledFor, destinations };
  }
}

function distributionDestination(value: unknown, index: number): DistributionDestinationInput {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new DomainValidationError(`destinations[${index}] must be an object`);
  const raw = value as Record<string, unknown>;
  const assetId = requiredText(raw.assetId, `destinations[${index}].assetId`);
  const channelAccountId = requiredText(raw.channelAccountId, `destinations[${index}].channelAccountId`);
  if (!Number.isInteger(raw.expectedVersion) || (raw.expectedVersion as number) < 1) throw new DomainValidationError(`destinations[${index}].expectedVersion must be a positive integer`);
  if (typeof raw.contentType !== "string" || !["text", "image", "video", "carousel", "reel"].includes(raw.contentType)) {
    throw new DomainValidationError(`destinations[${index}].contentType is not supported`);
  }
  return {
    assetId,
    channelAccountId,
    expectedVersion: raw.expectedVersion as number,
    contentType: raw.contentType as PublishContentType,
    ...(raw.mediaItems === undefined ? {} : { mediaItems: raw.mediaItems as PublishMediaItem[] }),
    ...(raw.options === undefined ? {} : { options: raw.options as PublishOptions }),
  };
}

function requiredText(value: unknown, field: string): string {
  if (typeof value !== "string" || !value.trim()) throw new DomainValidationError(`${field} is required`);
  return value.trim();
}

function capabilityFor(contentType: PublishContentType): PublishCapability {
  return contentType === "reel" ? "publish-reel" : (`publish-${contentType}` as PublishCapability);
}

function sameScheduleRequest(
  command: PublishCommand,
  input: { channelAccountId: string; contentType: PublishContentType; mediaItems?: PublishMediaItem[]; options?: PublishOptions; scheduledFor: string },
): boolean {
  if (command.channelAccountId !== input.channelAccountId || command.contentType !== input.contentType) return false;
  if (Number.isNaN(Date.parse(input.scheduledFor)) || Date.parse(command.scheduledFor) !== Date.parse(input.scheduledFor)) return false;
  if (input.mediaItems !== undefined && !sameMedia(command.mediaItems ?? [], input.mediaItems)) return false;
  return command.options?.instagram?.shareToFeed === input.options?.instagram?.shareToFeed;
}

function sameMedia(current: PublishMediaItem[], requested: PublishMediaItem[]): boolean {
  if (current.length !== requested.length) return false;
  for (let index = 0; index < current.length; index += 1) {
    const a = current[index];
    const b = requested[index];
    if (!a || !b || a.kind !== b.kind) return false;
    let normalized: string;
    try {
      normalized = new URL(b.url).toString();
    } catch {
      return false;
    }
    if (a.url !== normalized) return false;
  }
  return true;
}

function safeReason(error: unknown): string {
  if (error instanceof ConcurrencyConflictError) return "Destination already has a different publish command or the content version changed";
  if (error instanceof ResourceNotFoundError) return "Content, approval or destination is unavailable";
  if (error instanceof DomainValidationError) return error.message;
  throw error;
}

function calendarTimestamp(value: unknown): string {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{3})?Z$/.test(value) || Number.isNaN(Date.parse(value))) {
    throw new DomainValidationError("A valid UTC calendar timestamp is required.");
  }
  const normalized = new Date(value).toISOString();
  if (normalized !== (value.length === 20 ? value.replace("Z", ".000Z") : value)) throw new DomainValidationError("A valid UTC calendar timestamp is required.");
  return normalized;
}

function samePrivateObject(before: PublishMediaItem | undefined, after: PublishMediaItem): boolean {
  if (!before || before.kind !== after.kind) return false;
  try {
    const a = new URL(before.url), b = new URL(after.url);
    return a.protocol === "https:" && a.origin === b.origin && a.pathname === b.pathname &&
      a.searchParams.has("X-Amz-Signature") && b.searchParams.has("X-Amz-Signature");
  } catch { return false; }
}
