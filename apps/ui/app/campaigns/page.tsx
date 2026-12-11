import { getContentData } from "../../lib/api";
import { toCampaignItems } from "../../lib/campaigns";
import { readAuthenticatedPage } from "../../lib/page-auth";
import { WorkspaceUnavailable } from "../../components/workspace-unavailable";
import { KairoShell } from "../kairo-shell";
import { CampaignsClient } from "./campaigns-client";

export const metadata = { title: "Campaigns · Kairo" };

type SearchParams = Promise<{ brand?: string; authError?: string; q?: string; status?: string; date?: string; view?: string; page?: string }>;

function initialSearch(params: Record<string, string | undefined>): string {
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) if (value) query.set(key, value);
  const text = query.toString();
  return text ? `?${text}` : "";
}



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
    <CampaignsClient initialCampaigns={campaigns} brandId={data.brandId} initialSearch={initialSearch(params)}/>
  </KairoShell>;
}
