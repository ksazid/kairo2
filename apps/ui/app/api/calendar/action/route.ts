import { NextResponse } from "next/server";
import { changeCalendarCommand, getContentData, scheduleContentVersion, type PublishCommandView } from "../../../../lib/api";
import { calendarPublishingDestination, calendarPublishType, calendarUtcTimestamp } from "../../../../lib/calendar";

function text(value: unknown): string | undefined {
  return typeof value === "string" && value.trim() && value.length <= 200 ? value.trim() : undefined;
}

function problem(error: string, status = 400) {
  return NextResponse.json({ error }, { status });
}

function publicCommand(command: PublishCommandView) {
  const { id, assetId, versionId, scheduledFor, status, createdAt, attemptCount } = command;
  return { id, assetId, versionId, scheduledFor, status, createdAt, attemptCount };
}

export async function POST(request: Request) {
  const body = await request.json().catch(() => null) as Record<string, unknown> | null;
  const brandId = text(body?.brandId);
  const action = body?.action;
  if (!brandId) return problem("Choose a Brand before updating Calendar.");
  if (action !== "schedule" && action !== "reschedule" && action !== "cancel") return problem("Unsupported Calendar action.");
  const scheduledFor = action === "cancel" ? undefined : calendarUtcTimestamp(body?.scheduledFor);
  if (action !== "cancel" && (!scheduledFor || Date.parse(scheduledFor) <= Date.now())) return problem("Choose a future publishing time (UTC).");

  try {
    let command: PublishCommandView;
    if (action === "schedule") {
      const campaignId = text(body?.campaignId), assetId = text(body?.assetId);
      const expectedVersion = body?.expectedVersion;
      if (!campaignId || !assetId || typeof expectedVersion !== "number" || !Number.isInteger(expectedVersion) || expectedVersion < 1) return problem("Choose a current Content Version.");
      const data = await getContentData(brandId);
      if (!data.authenticated || data.brandId !== brandId) return problem("Sign in and choose this Brand before continuing.", 401);
      const entry = data.details.find(detail => detail.campaign.id === campaignId)?.assets.find(item => item.asset.id === assetId);
      if (!entry || entry.asset.currentVersion !== expectedVersion) return problem("Content Version is stale. Refresh Calendar.", 409);
      const contentType = calendarPublishType(entry.asset.format);
      const destination = calendarPublishingDestination(entry.versions.at(-1)?.id, data.reviews[assetId]?.approval ?? null, entry.asset.channel, contentType, data.channelAccounts);
      if (!destination.account || !contentType) return problem(destination.reason ?? "No publishing destination is available.");
      command = await scheduleContentVersion(brandId, campaignId, assetId, {
        channelAccountId: destination.account.id, contentType, scheduledFor, expectedVersion,
      });
    } else {
      const commandId = text(body?.commandId);
      const expectedScheduledFor = calendarUtcTimestamp(body?.expectedScheduledFor);
      const expectedStatus = body?.expectedStatus;
      if (!commandId || !expectedScheduledFor) return problem("Refresh Calendar and reopen this schedule.");
      if (action === "reschedule" && expectedStatus !== "scheduled" && expectedStatus !== "cancelled") return problem("Only an unsent or cancelled schedule can move.");
      command = await changeCalendarCommand(brandId, commandId, action, {
        expectedScheduledFor, ...(scheduledFor ? { scheduledFor, expectedStatus } : {}),
      });
    }
    const expectedResult = action === "cancel" ? "cancelled" : "scheduled";
    if (!command.id || command.status !== expectedResult) return problem("Kairo could not confirm the requested schedule state. Refresh Calendar.", 409);
    return NextResponse.json({ command: publicCommand(command), message: action === "cancel" ? "Schedule cancelled." : action === "reschedule" ? "Schedule moved." : "Schedule saved." });
  } catch (failure) {
    const message = failure instanceof Error ? failure.message : "Kairo could not update Calendar.";
    return problem(message, /stale|changed|already|no longer|conflict/i.test(message) ? 409 : 400);
  }
}
