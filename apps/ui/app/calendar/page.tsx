import { getContentData } from "../../lib/api";
import { calendarPublishType, calendarPublishingDestination, toCalendarItems } from "../../lib/calendar";
import { toContentItems } from "../../lib/content";
import { BrandDirectoryUnavailable, readAuthenticatedPage } from "../../lib/page-auth";
import { WorkspaceUnavailable } from "../../components/workspace-unavailable";
import { KairoShell } from "../kairo-shell";
import { CalendarClient } from "./calendar-client";

type SearchParams = Promise<{ brand?: string; authError?: string }>;

export default async function CalendarPage({ searchParams }: { searchParams: SearchParams }) {
  const params = await searchParams;
  const data = await readAuthenticatedPage(getContentData(params.brand), "/calendar");
  if (data instanceof BrandDirectoryUnavailable) return <WorkspaceUnavailable retryOnSessionTimeout={data.sessionTimeout} />;
  const projected = toContentItems(data.details, data.reviews, data.commands, data.mediaPreviews);
  const byAsset = new Map(data.details.flatMap(detail => detail.assets).map(entry => [entry.asset.id, entry]));
  const items = toCalendarItems(projected).map(item => {
    const entry = byAsset.get(item.id);
    const destination = calendarPublishingDestination(entry?.versions.at(-1)?.id, data.reviews[item.id]?.approval ?? null, item.rawChannel, calendarPublishType(entry?.asset.format ?? ""), data.channelAccounts);
    return { ...item, ...(destination.account ? { publishDestination: destination.account.displayName } : { scheduleIssue: destination.reason }) };
  });

  return <KairoShell
    active="Calendar"
    authenticated={data.authenticated}
    brandId={data.brandId}
    brandName={data.brandName}
    workspaceClassName="calendar-workspace"
    proTip="Open an approved item to pick a time and save it to the publishing queue."
    proTipAction="View scheduling guide"
    proTipHref="#calendar-board"
  >
    {params.authError ? <p className="auth-error" role="alert">{params.authError}</p> : null}
    <CalendarClient initialItems={items} brandId={data.brandId} initialNow={new Date().toISOString()}/>
  </KairoShell>;
}
