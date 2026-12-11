import type { PublishCommandView } from "./api";

export type PublishingState = PublishCommandView["status"] | "pending";

export const publishingLabels: Record<PublishingState, string> = {
  pending: "Queued for publishing",
  scheduled: "Scheduled",
  dispatching: "Publishing",
  published: "Published",
  failed: "Publishing failed",
  unknown: "Awaiting confirmation",
  "manual-required": "Publishing needs attention",
  cancelled: "Publishing cancelled",
};

export function isImmediateCommand(command: PublishCommandView): boolean {
  // The domain stores Publish now with scheduledFor equal to its creation instant.
  return Number.isFinite(Date.parse(command.createdAt))
    && Date.parse(command.scheduledFor) === Date.parse(command.createdAt);
}

export function publishingState(command?: PublishCommandView): PublishingState | undefined {
  if (!command) return undefined;
  if (command.status === "scheduled" && isImmediateCommand(command)) return "pending";
  return command.status;
}

export function publishingStatusLabel(command?: PublishCommandView): string | undefined {
  const state = publishingState(command);
  return state ? publishingLabels[state] : undefined;
}

export function choosePublishCommand(
  commands: readonly PublishCommandView[], assetId: string, versionId?: string,
): PublishCommandView | undefined {
  if (!versionId) return undefined;
  const exact = commands.filter(command => command.assetId === assetId && command.versionId === versionId)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt) || (b.id ?? "").localeCompare(a.id ?? ""));
  // The backend writes a successful attempt/receipt atomically with this status.
  // A later failure does not undo a confirmed delivery for this same version.
  return exact.find(command => command.status === "published") ?? exact[0];
}

export function reconcilePublishCommand(
  current: PublishCommandView | undefined, incoming: PublishCommandView | undefined,
  assetId: string, versionId?: string,
): PublishCommandView | undefined {
  if (!incoming?.id || !versionId || incoming.assetId !== assetId || incoming.versionId !== versionId) return current;
  if (!current) return incoming;
  if (current.id !== incoming.id || current.versionId !== versionId || current.assetId !== assetId) return current;
  if (current.status === "published") {
    return incoming.status === "published" && !current.publishedUrl && incoming.publishedUrl ? incoming : current;
  }
  const attempt = current.attemptCount ?? 0;
  const nextAttempt = incoming.attemptCount ?? 0;
  if (nextAttempt < attempt) return current;
  // A refresh started before Publish now may still carry the old, cancelled slot.
  if (current.status === "scheduled" && incoming.status === "cancelled" &&
      Date.parse(current.scheduledFor) !== Date.parse(incoming.scheduledFor)) return current;
  if (nextAttempt === attempt && incoming.status !== "published") {
    if (["failed", "cancelled", "manual-required"].includes(current.status)) return current;
    if (current.status === "unknown" && ["scheduled", "dispatching"].includes(incoming.status)) return current;
    if (current.status === "dispatching" && incoming.status === "scheduled") return current;
  }
  return incoming;
}

export type PublishNotice = { commandId: string; versionId: string; message: string };

export function activePublishNotice(notice: PublishNotice | undefined, command?: PublishCommandView): PublishNotice | undefined {
  if (!notice || !command || command.id !== notice.commandId || command.versionId !== notice.versionId) return undefined;
  return command.status === "scheduled" || command.status === "dispatching" ? notice : undefined;
}

/**
 * Plain-English, actionable reading of a provider failure code.
 * Only codes for an explicit `failed` outcome reach here: the provider
 * rejected the request, so this attempt did not publish and fixing the
 * cause before a fresh attempt cannot duplicate this post. `unknown`
 * outcomes keep their separate check-the-account guidance.
 */
export function providerFailureExplanation(failureCode: string | undefined, channel: string): string | undefined {
  const match = failureCode?.match(/^provider-http-(\d{3})(?:-meta-(\d+)(?:-(\d+))?)?$/);
  if (!match) return undefined;
  const http = Number(match[1]);
  const meta = match[2] === undefined ? undefined : Number(match[2]);
  if (meta === 190 || http === 401) {
    return `${channel} rejected the connection (its access token is no longer valid). This attempt did not publish. Reconnect the account in Settings, then create a fresh attempt — do not resend until it is reconnected.`;
  }
  if (meta === 200 || meta === 10 || http === 403) {
    return `${channel} refused permission for this post. This attempt did not publish. Reconnect the account in Settings and accept the publishing permissions, then create a fresh attempt.`;
  }
  if (http === 429 || meta === 4 || meta === 17 || meta === 613) {
    return `${channel} rate-limited this attempt, so it did not publish. Wait before trying again; resending immediately will be refused again.`;
  }
  if (http >= 500) {
    return `${channel} had a server problem before confirming this post. Check the account first; if it is not there, a fresh attempt is safe.`;
  }
  if (http === 400) {
    return `${channel} rejected this post's media or caption, so it did not publish. For a single image, use a JPEG within Instagram's size and aspect-ratio limits, check the caption, then create a corrected copy — resending the same version will be rejected again.`;
  }
  return `${channel} rejected this attempt (HTTP ${http}), so it did not publish. Fix the cause shown by the code below before creating a fresh attempt.`;
}
