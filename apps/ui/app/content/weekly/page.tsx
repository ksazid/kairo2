import { weeklyBrandVisible, weeklyFixture, weeklyPilot } from "../../../lib/weekly-pilot";
import { notFound } from "next/navigation";
import { getSettingsData } from "../../../lib/api";
import { BrandDirectoryUnavailable, readAuthenticatedPage } from "../../../lib/page-auth";
import { WorkspaceUnavailable } from "../../../components/workspace-unavailable";
import { KairoShell } from "../../kairo-shell";
import { WeeklyReview } from "./weekly-review";

type Params = Promise<{ brand?: string; week?: string }>;

export default async function WeeklyContentPage({ searchParams }: { searchParams: Params }) {
  const pilot = weeklyPilot();
  const fixture = weeklyFixture();
  if (!fixture && !pilot) notFound();
  const { brand, week } = await searchParams;
  const returnTo = `/content/weekly?${new URLSearchParams({ ...(brand ? { brand } : {}), ...(week ? { week } : {}) })}`;
  const data = await readAuthenticatedPage(getSettingsData(brand), returnTo);
  if (data instanceof BrandDirectoryUnavailable) return <WorkspaceUnavailable retryOnSessionTimeout={data.sessionTimeout} />;
  if (!weeklyBrandVisible(data.brand?.id) || (pilot && (data.brand?.workspaceId !== pilot.workspaceId ||
    (brand && brand !== pilot.brandId) || (week && week !== pilot.weekOf)))) notFound();
  return <KairoShell active="Content" authenticated brandId={data.brand?.id} brandName={data.brand?.name ?? "Kairo"}>
    <WeeklyReview key={`${data.brand?.id ?? ""}:${week ?? ""}`} brandId={data.brand?.id} week={pilot?.weekOf ?? week} fixedTimeZone={pilot?.timeZone}
      accountNames={Object.fromEntries(data.channels.filter(channel => channel.channel === "instagram").map(channel => [channel.id, channel.displayName]))}
      eligibleChannels={data.channels.filter(channel => channel.channel === "instagram" && channel.status === "connected" &&
        channel.capabilities?.includes("publish-carousel") && (!pilot || channel.id === pilot.channelAccountId)).map(channel => ({ id: channel.id, name: channel.displayName }))}
      fixture={fixture}/>
  </KairoShell>;
}
