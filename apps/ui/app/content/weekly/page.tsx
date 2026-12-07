import { notFound } from "next/navigation";
import { getSettingsData } from "../../../lib/api";
import { readAuthenticatedPage } from "../../../lib/page-auth";
import { WorkspaceUnavailable } from "../../../components/workspace-unavailable";
import { KairoShell } from "../../kairo-shell";
import { WeeklyReview } from "./weekly-review";

type Params = Promise<{ brand?: string; week?: string }>;

export default async function WeeklyContentPage({ searchParams }: { searchParams: Params }) {
  if (process.env.KAIRO_WEEKLY_INSTAGRAM_PREVIEW !== "1") notFound();
  const { brand, week } = await searchParams;
  const returnTo = `/content/weekly?${new URLSearchParams({ ...(brand ? { brand } : {}), ...(week ? { week } : {}) })}`;
  const data = await readAuthenticatedPage(getSettingsData(brand), returnTo);
  if (!data) return <WorkspaceUnavailable />;
  return <KairoShell active="Content" authenticated brandId={data.brand?.id} brandName={data.brand?.name ?? "Kairo"}>
    <WeeklyReview key={`${data.brand?.id ?? ""}:${week ?? ""}`} brandId={data.brand?.id} week={week}
      accountNames={Object.fromEntries(data.channels.filter(channel => channel.channel === "instagram").map(channel => [channel.id, channel.displayName]))}
      eligibleChannels={data.channels.filter(channel => channel.channel === "instagram" && channel.status === "connected" &&
        channel.capabilities?.includes("publish-carousel")).map(channel => ({ id: channel.id, name: channel.displayName }))}
      fixture={process.env.KAIRO_E2E === "1"}/>
  </KairoShell>;
}
