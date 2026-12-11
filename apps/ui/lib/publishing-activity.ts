import { contentPreviewHref, type ContentItem } from "./content";
import type { PublishingState } from "./publishing-state";

export type PublishingActivityItem = {
  key: string;
  title: string;
  href: string;
  status: PublishingState | "approval-required" | "connection-reconnect-required";
  label: string;
};

export function publishingActivity(items: ContentItem[], brandId?: string): PublishingActivityItem[] {
  return items.flatMap(item => {
    const command = item.publishCommand;
    if (!command || command.versionId !== item.versionId || item.status === "draft" || item.status === "in-review" || item.status === "approved") return [];
    return [{
      key: command.id ?? `${item.id}:${item.versionId}`,
      title: item.title,
      href: contentPreviewHref(item, brandId),
      status: item.status,
      label: item.statusLabel,
    }];
  }).slice(0, 10);
}
