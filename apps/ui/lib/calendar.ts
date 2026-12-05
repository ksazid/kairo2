import { automaticPublishingBlock, publishingCapabilityFor, publishingTypeForFormat, type PublishingFormat } from "@kairo/contracts";
import { zonedWallTime } from "./publishing-time";
import type { ChannelAccountView, ContentReviewStatusView, PublishCommandView } from "./api";
import { contentFallback, type ContentItem } from "./content";
import { isImmediateCommand } from "./publishing-state";

export type CalendarView = "month" | "week" | "list";
export type CalendarChannel = "all" | ContentItem["channel"];

export type CalendarItem = ContentItem & {
  scheduledAt: string | null;
  scheduleIssue?: string;
  publishDestination?: string;
};

const fixtureDates = [
  "2026-08-31T10:00:00Z",
  "2026-09-01T12:00:00Z",
  "2026-09-02T09:00:00Z",
  "2026-09-03T14:00:00Z",
  "2026-09-04T11:00:00Z",
  "2026-09-05T15:00:00Z",
];

export function calendarFallback(): CalendarItem[] {
  const source = contentFallback();
  const expanded = [
    ...source,
    { ...source[1]!, id: "content-five", title: "Three Scenic Stops Worth Saving", channel: "LinkedIn" as const, image: "/malta-drive.webp" },
    { ...source[2]!, id: "content-six", title: "Weekend Car Hire Offer", channel: "Facebook" as const, image: "/malta-car.webp" },
    { ...source[0]!, id: "content-seven", title: "Malta Road Trip Checklist", channel: "Instagram" as const, image: "/car-keys.webp" },
    { ...source[3]!, id: "content-eight", title: "Valletta Travel Tips", channel: "LinkedIn" as const, image: "/malta-harbour.webp" },
    { ...source[1]!, id: "content-nine", title: "Hidden Gems of Gozo", channel: "Facebook" as const, image: "/malta-drive.webp" },
  ];
  return expanded.map((item, index) => ({ ...item, media: [...item.media], scheduledAt: index < 6 ? fixtureDates[index]! : null }));
}

export const calendarPublishType = publishingTypeForFormat;

export function calendarPublishingDestination(versionId: string | undefined, approval: ContentReviewStatusView["approval"], channel: string, contentType: PublishingFormat | undefined, accounts: ChannelAccountView[]): { account?: ChannelAccountView; reason?: string } {
  if (!versionId || !approval?.destination || approval.versionId !== versionId) return { reason: "Review and approve this exact version in Content first." };
  if (channel !== "instagram" && channel !== "facebook") return { reason: "Automatic Calendar publishing is not available for this channel." };
  const block = automaticPublishingBlock(channel, contentType);
  if (!contentType || block) return { reason: block ?? "The saved content format is not supported." };
  const dest = approval.destination;
  const account = accounts.find(candidate => candidate.status === "connected" && candidate.channel === channel && candidate.channel === dest.channel && candidate.accountRef === dest.accountRef);
  if (!account) return { reason: "Connect the approved destination before scheduling." };
  if (!account.capabilities.includes(publishingCapabilityFor(contentType))) return { reason: "The approved destination cannot publish this format." };
  return { account };
}

export function calendarUtcTimestamp(value: unknown): string | undefined {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{3})?Z$/.test(value) || Number.isNaN(Date.parse(value))) return undefined;
  const timestamp = new Date(value).toISOString();
  return timestamp === (value.length === 20 ? value.replace("Z", ".000Z") : value) ? timestamp : undefined;
}

export function toCalendarItems(items: ContentItem[]): CalendarItem[] {
  return items.map(item => {
    const scheduledAt = calendarScheduledAt(item.publishCommand);
    const command = item.publishCommand;
    // Keep signed media and other backend command fields out of Calendar client props.
    const publishCommand = command ? { id: command.id, assetId: command.assetId, versionId: command.versionId,
      scheduledFor: command.scheduledFor, status: command.status, createdAt: command.createdAt, attemptCount: command.attemptCount } : undefined;
    return { ...item, publishCommand, media: [...item.media], scheduledAt };
  });
}

export function calendarScheduledAt(command?: PublishCommandView): string | null {
  return command && ["scheduled", "dispatching"].includes(command.status) && !isImmediateCommand(command)
    ? calendarUtcTimestamp(command.scheduledFor) ?? null : null;
}

export function calendarPublishingActivity(item: CalendarItem): boolean {
  return Boolean(item.publishCommand && !item.scheduledAt);
}

export function calendarCanSchedule(item?: CalendarItem): boolean {
  if (!item || item.scheduleIssue || !item.publishDestination) return false;
  const command = item.publishCommand;
  return !command || Boolean(command.id && command.attemptCount === 0 && ["scheduled","cancelled"].includes(command.status));
}

export function calendarCanCancel(item?: CalendarItem): boolean {
  return Boolean(item?.publishCommand?.id && ["scheduled","manual-required"].includes(item.publishCommand.status));
}

export function normalizeCalendarView(value: string | null | undefined): CalendarView {
  return value === "month" || value === "list" ? value : "week";
}

export function startOfWeek(value: Date): Date {
  const date = new Date(value);
  const day = date.getUTCDay();
  const distance = day === 0 ? -6 : 1 - day;
  date.setUTCDate(date.getUTCDate() + distance);
  date.setUTCHours(0, 0, 0, 0);
  return date;
}

export function weekDays(value: Date): Date[] {
  const start = startOfWeek(value);
  return Array.from({ length: 7 }, (_, index) => {
    const date = new Date(start);
    date.setUTCDate(start.getUTCDate() + index);
    return date;
  });
}

export function monthDays(value: Date): Date[] {
  const first = new Date(Date.UTC(value.getUTCFullYear(), value.getUTCMonth(), 1));
  const start = startOfWeek(first);
  return Array.from({ length: 42 }, (_, index) => {
    const date = new Date(start);
    date.setUTCDate(start.getUTCDate() + index);
    return date;
  });
}

export function shiftAnchor(value: Date, view: CalendarView, direction: -1 | 1): Date {
  const next = new Date(value);
  if (view === "month") {
    next.setUTCDate(1);
    next.setUTCMonth(next.getUTCMonth() + direction);
  }
  else next.setUTCDate(next.getUTCDate() + (7 * direction));
  return next;
}

export function filterCalendarItems(items: CalendarItem[], channel: CalendarChannel, campaign: string): CalendarItem[] {
  return items.filter((item) => (channel === "all" || item.channel === channel) && (campaign === "all" || item.campaignId === campaign));
}

export function itemsForDay(items: CalendarItem[], date: Date, zone = "UTC"): CalendarItem[] {
  const key = dateKey(date);
  return items.filter((item) => item.scheduledAt && zonedWallTime(item.scheduledAt, zone).slice(0, 10) === key).sort((a, b) => (a.scheduledAt ?? "").localeCompare(b.scheduledAt ?? ""));
}

export function dateKey(value: Date): string {
  return value.toISOString().slice(0, 10);
}

export function rangeLabel(value: Date, view: CalendarView): string {
  if (view === "month") return new Intl.DateTimeFormat("en", { month: "long", year: "numeric", timeZone: "UTC" }).format(value);
  const days = weekDays(value);
  const start = days[0]!;
  const end = days[6]!;
  const startLabel = new Intl.DateTimeFormat("en", { month: "short", day: "numeric", timeZone: "UTC" }).format(start);
  const endLabel = new Intl.DateTimeFormat("en", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" }).format(end);
  return `${startLabel} – ${endLabel}`;
}
