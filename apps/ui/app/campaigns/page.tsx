import { getContentData } from "../../lib/api";
import { toCampaignItems } from "../../lib/campaigns";
import { readAuthenticatedPage } from "../../lib/page-auth";
import { WorkspaceUnavailable } from "../../components/workspace-unavailable";
import { KairoShell } from "../kairo-shell";
import { CampaignsClient } from "./campaigns-client";

export const metadata = { title: "Campaigns · Kairo" };

type SearchParams = Promise<{ brand?: string; authError?: string }>;

export default async function CampaignsPage({ searchParams }: { searchParams: SearchParams }) {
  const params = await searchParams;
  const data = await readAuthenticatedPage(getContentData(params.brand), "/campaigns");
  if (!data) return <WorkspaceUnavailable />;
  const projected = toCampaignItems(data.details, data.reviews, data.commands, data.mediaPreviews, data.carouselPreviews);
  const campaigns = projected;

  return <KairoShell
    active="Campaigns"
    authenticated={data.authenticated}
    brandId={data.brandId}
    brandName={data.brandName}
    workspaceClassName="campaigns-workspace"
  >
    {params.authError ? <p className="auth-error" role="alert">{params.authError}</p> : null}
    <CampaignsClient initialCampaigns={campaigns} brandId={data.brandId}/>
  </KairoShell>;
}
