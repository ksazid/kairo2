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
