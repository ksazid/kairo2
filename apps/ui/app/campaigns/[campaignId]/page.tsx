import { notFound } from "next/navigation";
import { getContentData } from "../../../lib/api";
import { toCampaignItems } from "../../../lib/campaigns";
import { BrandDirectoryUnavailable, readAuthenticatedPage } from "../../../lib/page-auth";
import { WorkspaceUnavailable } from "../../../components/workspace-unavailable";
import { KairoShell } from "../../kairo-shell";
import { CampaignPreviewClient } from "./campaign-preview-client";

type Params = Promise<{ campaignId: string }>;
type SearchParams = Promise<{ brand?: string }>;

export default async function CampaignPreviewPage({ params, searchParams }: { params: Params; searchParams: SearchParams }) {
  const [{ campaignId }, query] = await Promise.all([params, searchParams]);
  const data = await readAuthenticatedPage(getContentData(query.brand), `/campaigns/${encodeURIComponent(campaignId)}`);
  if (data instanceof BrandDirectoryUnavailable) return <WorkspaceUnavailable retryOnSessionTimeout={data.sessionTimeout} />;
  const projected = toCampaignItems(data.details, data.reviews, data.commands, data.mediaPreviews);
  const campaigns = projected;
  const campaign = campaigns.find((candidate) => candidate.id === campaignId);
  if (!campaign) notFound();
  const campaignsHref = data.brandId ? `/campaigns?brand=${encodeURIComponent(data.brandId)}` : "/campaigns";

  return <KairoShell
    active="Campaigns"
    authenticated={data.authenticated}
    brandId={data.brandId}
    brandName={data.brandName}
    workspaceClassName="campaign-preview-workspace"
    proTip="Great campaigns start with a clear objective and consistent message across channels."
    proTipAction="Learn more"
    proTipHref="#campaign-overview"
  >
    <CampaignPreviewClient key={`${data.brandId}:${campaignId}`} campaign={campaign} initialSaved={data.details.find(detail => detail.campaign.id === campaignId)?.saved} brandId={data.brandId} authenticated={data.authenticated} campaignsHref={campaignsHref}/>
  </KairoShell>;
}
