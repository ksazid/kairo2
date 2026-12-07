import { createHash } from "node:crypto";
import { ConcurrencyConflictError, DomainValidationError } from "@kairo/domain";
import type { WeeklyInstagramTopic, WeeklyInstagramTopicSelection } from "@kairo/domain/weekly-instagram-topics";

export interface WeeklyInstagramBatchInput {
  runId: string;
  weekOf: string;
  timeZone: string;
  channelAccountId: string;
}

export type WeeklyInstagramBatchItem = WeeklyInstagramTopic & {
  creationRequestId: string;
  state: "planned";
};

export interface WeeklyInstagramBatch extends WeeklyInstagramBatchInput {
  id: string;
  items: WeeklyInstagramBatchItem[];
  degradedSourceCount: number;
  createdAt: string;
}

export interface WeeklyInstagramBatchRepository {
  get(accountId: string, brandId: string, weekOf: string): Promise<WeeklyInstagramBatch | null>;
  put(accountId: string, scope: { workspaceId: string; brandId: string }, plan: WeeklyInstagramBatchInput,
    selection: WeeklyInstagramTopicSelection): Promise<WeeklyInstagramBatch>;
}

export function readWeeklyInstagramBatchInput(value: Partial<WeeklyInstagramBatchInput> | undefined): WeeklyInstagramBatchInput {
  const runId = required(value?.runId, "Research run");
  const channelAccountId = required(value?.channelAccountId, "Instagram account");
  const timeZone = required(value?.timeZone, "Time zone");
  const weekOf = readWeeklyInstagramWeek(value?.weekOf);
  let normalizedTimeZone: string;
  try {
    normalizedTimeZone = new Intl.DateTimeFormat("en", { timeZone }).resolvedOptions().timeZone;
  } catch {
    throw new DomainValidationError("Choose a valid time zone.");
  }
  return { runId, channelAccountId, weekOf, timeZone: normalizedTimeZone };
}

export function readWeeklyInstagramWeek(value: unknown): string {
  const weekOf = required(value, "Week");
  const start = new Date(`${weekOf}T00:00:00.000Z`);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(weekOf) || weekOf.startsWith("0000") ||
      !Number.isFinite(start.getTime()) || start.toISOString().slice(0, 10) !== weekOf || start.getUTCDay() !== 1) {
    throw new DomainValidationError("Choose the Monday that starts the week.");
  }
  return weekOf;
}

export function plannedItems(batchId: string, input: WeeklyInstagramBatchInput, selection: WeeklyInstagramTopicSelection): WeeklyInstagramBatchItem[] {
  if (selection.runId !== input.runId || !["topics-selected", "partial-selection"].includes(selection.state) ||
      selection.topics.length < 1 || selection.topics.length > 2 ||
      new Set(selection.topics.map(topic => topic.opportunityId)).size !== selection.topics.length) {
    throw new DomainValidationError("This research did not produce topics for a weekly batch.");
  }
  return selection.topics.map(topic => ({
    ...topic, state: "planned",
    creationRequestId: itemCreationId(batchId, topic.opportunityId),
  }));
}

export function requireMatchingBatch(existing: WeeklyInstagramBatch, input: WeeklyInstagramBatchInput): WeeklyInstagramBatch {
  if (existing.runId !== input.runId || existing.channelAccountId !== input.channelAccountId || existing.timeZone !== input.timeZone) {
    throw new ConcurrencyConflictError("A different Instagram plan is already saved for this week. Open that plan instead.");
  }
  return existing;
}

function itemCreationId(batchId: string, opportunityId: string): string {
  const hex = createHash("sha256").update(JSON.stringify([batchId, opportunityId])).digest("hex");
  // The existing creation entry point accepts UUIDv4-shaped idempotency keys.
  const variant = (8 + (parseInt(hex[16]!, 16) & 3)).toString(16);
  return `${hex.slice(0,8)}-${hex.slice(8,12)}-4${hex.slice(13,16)}-${variant}${hex.slice(17,20)}-${hex.slice(20,32)}`;
}

function required(value: unknown, label: string): string {
  if (typeof value !== "string" || !value.trim() || value.length > 200) throw new DomainValidationError(`${label} is required.`);
  return value.trim();
}
