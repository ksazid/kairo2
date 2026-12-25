import { createHash } from "node:crypto";
import { automaticPublishingBlock, automaticPublishingMediaBlock, publishingCapabilityFor, publishingTypeForFormat } from "@kairo/contracts";
import { NextResponse } from "next/server";
import { appendedContentVersion } from "../../../../lib/content-preview";
import { addCampaignPrivateDraft, approveContentVersion, contentClaimRecoveryOptions, generateContentImage, getContentData, linkExternalInstagramPost, recoverContentClaim, resolveUnknownPublish, resumeInstagramPublish, reviewContentVersion, saveContentVersion, scheduleContentVersion, selectContentLibraryAssets } from "../../../../lib/api";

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
      const data = await getContentData(brandId, { campaignId, assetId });
      if (!data.authenticated || data.brandId !== brandId) return problem("Sign in and choose this Brand before generating media.", 401);
      const entry = data.details.find((detail) => detail.campaign.id === campaignId)?.assets.find((candidate) => candidate.asset.id === assetId);
      const parent = entry?.versions.find((version) => version.version === expectedVersion);
      if (!entry || !parent || entry.asset.currentVersion !== expectedVersion) return problem("Content Version is stale.", 409);
      /* Loop24 Slice D: Generate AI (missing media or labelled
         stock replacement) is pre-approval only, mirroring
         remove-draft-image. An approved/locked version's photo
         is never swapped by generation. */
      if (!data.publishingActivityAvailable || !data.reviews[assetId]) return problem("Kairo could not verify that this draft is unlocked. Try again.", 503);
      if (data.reviews[assetId]?.approval?.versionId === parent.id || data.commands.some((command) => command.assetId === assetId && command.versionId === parent.id)) {
        return problem("This version is locked. Its existing media cannot be changed.", 409);
      }
      const generated = await generateContentImage(brandId, campaignId, assetId, expectedVersion);
      return NextResponse.json({ message: "AI image generated and saved to this Brand’s media library. It is labelled AI image, not your photo. Review it and run readiness again before approving.", version: generated.contentVersion });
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


    if (action === "resolve-unknown") {
      const commandId = text(body?.commandId, 200);
      const outcome = body?.outcome;
      if (!commandId || (outcome !== "published" && outcome !== "not-published") || body?.confirmedCheckedDestination !== true)
        return problem("Check the destination account first, then confirm whether the post is live there.");
      const publishedUrl = text(body?.publishedUrl, 500) || undefined;
      const command = await resolveUnknownPublish(brandId, commandId, { outcome, confirmedCheckedDestination: true, ...(publishedUrl ? { publishedUrl } : {}) });
      return NextResponse.json({ command, message: outcome === "published" ? "Recorded as live with the link you checked. Nothing was sent again." : "Recorded as not published. You can now retry explicitly if you still want to publish." });
    }

    if (action === "recover-format") {
      // Recovery for a version whose saved format (or an explicit provider
      // rejection) leaves it unpublishable: copy caption + attached media
      // into a new draft in a supported Instagram format. The original
      // version, its approval and any failed command stay untouched, and
      // nothing is approved or published. The deterministic request ID
      // makes a retry return the same corrected copy, never a second one.
      const data = await getContentData(brandId);
      if (!data.authenticated || data.brandId !== brandId) return problem("Sign in and choose this Brand before continuing.", 401);
      const entry = data.details.find((detail) => detail.campaign.id === campaignId)?.assets.find((candidate) => candidate.asset.id === assetId);
      const current = entry?.versions.find((version) => version.version === expectedVersion);
      if (!entry || !current || entry.asset.currentVersion !== expectedVersion) return problem("Content Version is stale.", 409);
      if (entry.asset.channel !== "instagram") return problem("Corrected copies are available for Instagram content. Create a new draft in a supported format for this channel.");
      const formatBlock = automaticPublishingBlock("instagram", publishingTypeForFormat(entry.asset.format));
      const command = data.commands.filter((candidate) => candidate.assetId === assetId && candidate.versionId === current.id)
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt))[0];
      const explicitRejection = command?.status === "failed" && /^provider-http-4\d\d(?:-meta-\d+(?:-\d+)?)?$/.test(command.failureReason ?? "");
      if (!formatBlock && !explicitRejection) return problem("This version does not need format recovery.");
      if (command && !explicitRejection) return problem("This version already has a publishing request, so Kairo will not create a second copy. Check the destination first.", 409);
      const refs = (current.libraryAssetRefs ?? []).filter((ref) => ref.kind === "image" || ref.kind === "video");
      const images = refs.filter((ref) => ref.kind === "image");
      const videos = refs.filter((ref) => ref.kind === "video");
      const format = videos.length === 1 && images.length === 0 ? "reel"
        : images.length >= 2 && videos.length === 0 ? "carousel"
        : videos.length === 0 && images.length <= 1 ? "image" : undefined;
      if (!format) return problem("This version mixes media Kairo cannot copy into one Instagram format. Create a new draft and attach one image, one video, or 2–10 images.");
      const caption = captionFrom(current.content);
      if (!caption) return problem("This version has no caption to copy.");
      if (caption.length > 2_200) return problem("Shorten the caption to 2,200 characters or fewer before creating a corrected copy.");
      const requestId = `recover-${createHash("sha256").update(JSON.stringify([brandId, campaignId, assetId, current.id, command?.id ?? "format"])).digest("hex").slice(0, 40)}`;
      const created = await addCampaignPrivateDraft(brandId, campaignId, {
        requestId, format,
        topic: entry.asset.topic.slice(0, 500) || "Recovered post",
        audience: entry.asset.audience.slice(0, 500) || "Not specified",
        cta: entry.asset.cta.slice(0, 500) || "Learn more",
        content: caption,
      });
      const mediaIds = refs.map((ref) => ref.libraryAssetId).filter((id): id is string => Boolean(id));
      let mediaAttached = mediaIds.length === 0;
      if (mediaIds.length) {
        try {
          await selectContentLibraryAssets(brandId, campaignId, created.assetId, 1, mediaIds);
          mediaAttached = true;
        } catch {
          // A retry may find the media already attached at version 2.
          const refreshed = await getContentData(brandId);
          const copy = refreshed.details.find((detail) => detail.campaign.id === campaignId)?.assets.find((candidate) => candidate.asset.id === created.assetId);
          const attached = copy?.versions.at(-1)?.libraryAssetRefs ?? [];
          mediaAttached = mediaIds.every((id) => attached.some((ref) => ref.libraryAssetId === id));
        }
      }
      return NextResponse.json({
        destination: `/content/${encodeURIComponent(campaignId)}/${encodeURIComponent(created.assetId)}?brand=${encodeURIComponent(brandId)}`,
        message: mediaAttached
          ? "Corrected copy created with the same caption and media. Review it before approving; nothing was published."
          : "Corrected copy created, but its media could not be re-attached. Attach the image or video from the Brand library before approving; nothing was published.",
      });
    }

    const data = await getContentData(brandId);
    if (!data.authenticated || data.brandId !== brandId) return problem("Sign in and choose this Brand before continuing.", 401);
    const entry = data.details.find((detail) => detail.campaign.id === campaignId)?.assets.find((candidate) => candidate.asset.id === assetId);
    if (!entry || entry.asset.currentVersion !== expectedVersion) return problem("Content Version is stale.", 409);
    const accountId = text(body?.channelAccountId, 200);
    const account = data.channelAccounts.find((candidate) => candidate.id === accountId && candidate.status === "connected" && candidate.channel === entry.asset.channel);
    if (!account) return problem("Choose a connected destination matching this content channel.");

    if (action === "approve") {
      // The same preflight as schedule/publish, before locking: approving a
      // format, media type or destination that cannot publish traps the
      // version with Publish and Schedule disabled. LinkedIn/manual
      // approvals remain available for manual use.
      if (account.channel === "instagram" || account.channel === "facebook") {
        const contentType = publishingTypeForFormat(entry.asset.format);
        const blocked = automaticPublishingBlock(account.channel, contentType);
        if (blocked || !contentType) return problem(blocked ? `${blocked} Create a corrected copy in a supported format instead of approving this version.` : "This draft format cannot be published.");
        const mediaBlock = automaticPublishingMediaBlock(account.channel, contentType,
          (entry.versions.find((version) => version.version === expectedVersion)?.libraryAssetRefs ?? [])
            .filter((ref) => ref.kind === "image").map((ref) => ref.mimeType));
        if (mediaBlock) return problem(mediaBlock);
        if (!account.capabilities.includes(publishingCapabilityFor(contentType))) return problem(`${account.displayName} does not allow this publishing format. Choose a destination that does before approving.`);
      }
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

function captionFrom(content: string) {
  try {
    const parsed = JSON.parse(content) as Record<string, unknown>;
    for (const key of ["caption", "copy", "text", "body", "description"]) {
      if (typeof parsed[key] === "string" && parsed[key].trim()) return parsed[key].trim();
    }
  } catch {}
  return content.trim();
}
