import { automaticPublishingBlock, publishingCapabilityFor, publishingTypeForFormat } from "@kairo/contracts";
import { NextResponse } from "next/server";
import { appendedContentVersion } from "../../../../lib/content-preview";
import { approveContentVersion, contentClaimRecoveryOptions, generateContentImage, getContentData, linkExternalInstagramPost, recoverContentClaim, resumeInstagramPublish, reviewContentVersion, saveContentVersion, scheduleContentVersion, selectContentLibraryAssets } from "../../../../lib/api";

export async function POST(request: Request) {
  const body = await request.json().catch(() => null) as Record<string, unknown> | null;
  const action = text(body?.action, 30);
  const brandId = text(body?.brandId, 200);
  const campaignId = text(body?.campaignId, 200);
  const assetId = text(body?.assetId, 200);
  const expectedVersion = positiveInteger(body?.expectedVersion);
  if (!brandId || !campaignId || !assetId || !expectedVersion) return problem("Brand, campaign, asset and current version are required.");

  try {
    if (action === "save") {
      if (typeof body?.content !== "string" || body.content.length > 100_000) return problem("Content must be 100,000 characters or fewer.");
      const content = body.content;
      if (!content.trim()) return problem("Content cannot be empty.");
      const detail = await saveContentVersion(brandId, campaignId, assetId, { expectedVersion, content });
      const version = appendedContentVersion(detail, campaignId, assetId, expectedVersion);
      return NextResponse.json({ message: version ? `Version ${version} saved.` : "Content saved.", version });
    }

    if (action === "claim-recovery-options") {
      const recovery = await contentClaimRecoveryOptions(brandId, campaignId, assetId, expectedVersion);
      return NextResponse.json({ recovery }, { headers: { "cache-control": "private, no-store" } });
    }
    if (action === "recover-claim") {
      const mode = body?.mode;
      const claimId = text(body?.claimId, 200);
      if (mode !== "remove" && (mode !== "replace" || !claimId)) return problem("Choose how to recover this claim.");
      const detail = await recoverContentClaim(brandId, campaignId, assetId, { expectedVersion, mode, ...(mode === "replace" ? { claimId } : {}) });
      const version = appendedContentVersion(detail, campaignId, assetId, expectedVersion);
      return NextResponse.json({ message: "Recovery draft saved as a new version. Review the new copy before approval.", version });
    }

    if (action === "review") {
      const review = await reviewContentVersion(brandId, campaignId, assetId, expectedVersion);
      return NextResponse.json({ message: review?.status === "passed" ? "Readiness review passed." : "Review completed with required changes.", review });
    }

    if (action === "remove-draft-image") {
      const data = await getContentData(brandId, { campaignId, assetId });
      if (!data.authenticated || data.brandId !== brandId) return problem("Sign in and choose this Brand before updating media.", 401);
      const entry = data.details.find(detail => detail.campaign.id === campaignId)?.assets.find(candidate => candidate.asset.id === assetId);
      const parent = entry?.versions.find(version => version.version === expectedVersion);
      if (!entry || !parent || entry.asset.currentVersion !== expectedVersion) return problem("Content Version is stale.", 409);
      if (!data.publishingActivityAvailable || !data.reviews[assetId]) return problem("Kairo could not verify that this draft is unlocked. Try again.", 503);
      if (data.reviews[assetId]?.approval?.versionId === parent.id || data.commands.some(command => command.assetId === assetId && command.versionId === parent.id)) {
        return problem("This version is locked. Its existing media cannot be changed.", 409);
      }
      const refs = parent.libraryAssetRefs ?? [];
      if (entry.asset.format.toLowerCase() !== "image" || !["instagram", "facebook"].includes(entry.asset.channel) ||
          !refs.some(ref => ref.kind === "image" && ref.libraryAssetId)) return problem("This draft has no removable image.");
      const remaining = refs.filter(ref => ref.kind !== "image");
      if (remaining.some(ref => !ref.libraryAssetId)) return problem("Kairo could not verify the other attachments. No media was removed.", 409);
      const detail = await selectContentLibraryAssets(brandId, campaignId, assetId, expectedVersion, remaining.map(ref => ref.libraryAssetId!));
      const version = appendedContentVersion(detail, campaignId, assetId, expectedVersion);
      return NextResponse.json({ message: "Image removed from this draft. It remains in the Brand media library.", version });
    }

    if (action === "generate-image") {
      const data = await getContentData(brandId);
      if (!data.authenticated || data.brandId !== brandId) return problem("Sign in and choose this Brand before generating media.", 401);
      const entry = data.details.find((detail) => detail.campaign.id === campaignId)?.assets.find((candidate) => candidate.asset.id === assetId);
      if (!entry || entry.asset.currentVersion !== expectedVersion) return problem("Content Version is stale.", 409);
      const generated = await generateContentImage(brandId, campaignId, assetId, expectedVersion);
      return NextResponse.json({ message: "Kairo generated an image and saved it to this Brand’s media library. Review it and run readiness again.", version: generated.contentVersion });
    }

    if (action === "link-external-reel") {
      const publishedUrl = text(body?.publishedUrl, 300);
      const channelAccountId = text(body?.channelAccountId, 200) || undefined;
      const result = await linkExternalInstagramPost(brandId, campaignId, assetId, { publishedUrl, channelAccountId, expectedVersion });
      return NextResponse.json({ message: "Existing Instagram Reel linked. Metrics are not yet synced.", ...result });
    }

    if (action === "resume-instagram-reel" || action === "resume-instagram-carousel") {
      const commandId = text(body?.commandId, 200);
      if (!commandId) return problem("The original Instagram publishing request is required.");
      const reel = action === "resume-instagram-reel";
      const command = await resumeInstagramPublish(brandId, commandId, { campaignId, assetId, expectedVersion }, reel ? "reel" : "carousel");
      return NextResponse.json({ command, message: reel ? "Queued a check of the original Instagram upload. It is not live yet." : "Queued the previously approved carousel for one more attempt. It is not live yet." });
    }

    const data = await getContentData(brandId);
    if (!data.authenticated || data.brandId !== brandId) return problem("Sign in and choose this Brand before continuing.", 401);
    const entry = data.details.find((detail) => detail.campaign.id === campaignId)?.assets.find((candidate) => candidate.asset.id === assetId);
    if (!entry || entry.asset.currentVersion !== expectedVersion) return problem("Content Version is stale.", 409);
    const accountId = text(body?.channelAccountId, 200);
    const account = data.channelAccounts.find((candidate) => candidate.id === accountId && candidate.status === "connected" && candidate.channel === entry.asset.channel);
    if (!account) return problem("Choose a connected destination matching this content channel.");

    if (action === "approve") {
      await approveContentVersion(brandId, campaignId, assetId, { expectedVersion, destination: account });
      return NextResponse.json({ message: `Version ${expectedVersion} approved and locked for ${account.displayName}.` });
    }

    if (action === "schedule" || action === "publish-now") {
      const contentType = publishingTypeForFormat(entry.asset.format);
      const blocked = automaticPublishingBlock(account.channel, contentType);
      if (blocked || !contentType) return problem(blocked ?? "This draft format cannot be published.");
      if (!account.capabilities.includes(publishingCapabilityFor(contentType))) return problem(`${account.displayName} does not allow this publishing format.`);
      const scheduledFor = action === "schedule" ? timestamp(body?.scheduledFor) : undefined;
      if (action === "schedule" && (!scheduledFor || Date.parse(scheduledFor) <= Date.now())) return problem("Choose a future publishing time.");
      const previous = body?.publishNowFrom as { commandId?: unknown; scheduledFor?: unknown; status?: unknown } | undefined;
      let publishNowFrom: Parameters<typeof scheduleContentVersion>[3]["publishNowFrom"];
      if (previous !== undefined) {
        const commandId = text(previous?.commandId, 200);
        const originalTime = timestamp(previous?.scheduledFor);
        const status = previous?.status;
        if (action !== "publish-now" || !commandId || !originalTime || (status !== "scheduled" && status !== "cancelled")) {
          return problem("The exact unsent publish request is required.");
        }
        publishNowFrom = { commandId, scheduledFor: originalTime, status };
      }
      const command = await scheduleContentVersion(brandId, campaignId, assetId, { channelAccountId: account.id, contentType, expectedVersion,
        ...(scheduledFor ? { scheduledFor } : {}), ...(publishNowFrom ? { publishNowFrom } : {}) });
      if (action === "publish-now") return NextResponse.json({ message: command.status === "scheduled" ? "Queued for immediate publishing. Kairo will show the result here." : "This content already has a publishing result.", command });
      return NextResponse.json({ message: `Scheduled for ${new Date(command.scheduledFor).toLocaleString("en", { timeZone: "UTC" })} UTC.`, command });
    }

    return problem("Unsupported content action.");
  } catch (error) {
    const message = error instanceof Error ? error.message : "Kairo could not update this content.";
    return problem(message, /stale|conflict/i.test(message) ? 409 : 400);
  }
}

function problem(error: string, status = 400) {
  return NextResponse.json({ error }, { status });
}

function text(value: unknown, max: number, trim = true) {
  if (typeof value !== "string") return "";
  const normalized = trim ? value.trim() : value;
  return normalized.slice(0, max);
}

function positiveInteger(value: unknown) {
  return Number.isInteger(value) && (value as number) > 0 ? value as number : undefined;
}

function timestamp(value: unknown) {
  if (typeof value !== "string" || Number.isNaN(Date.parse(value))) return undefined;
  return new Date(value).toISOString();
}
