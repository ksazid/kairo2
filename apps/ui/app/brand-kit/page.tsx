import { getBrandBrainData } from "../../lib/brand-brain-api";
import { BrandDirectoryUnavailable, readAuthenticatedPage } from "../../lib/page-auth";
import { WorkspaceUnavailable } from "../../components/workspace-unavailable";
import { KairoShell } from "../kairo-shell";
import header from "../settings/settings-page-header.module.css";
import { BrandKitClient } from "./brand-kit-client";

type SearchParams = Promise<{ brand?: string }>;

export default async function BrandKitPage({ searchParams }: { searchParams: SearchParams }) {
  const { brand } = await searchParams;
  const returnTo = brand ? `/brand-kit?brand=${encodeURIComponent(brand)}` : "/brand-kit";
  const data = await readAuthenticatedPage(getBrandBrainData(brand), returnTo);
  if (data instanceof BrandDirectoryUnavailable) return <WorkspaceUnavailable retryOnSessionTimeout={data.sessionTimeout} />;
  return <KairoShell active="Brand Kit" authenticated={data.authenticated}
    brandId={data.brandId} brandName={data.brandName} workspaceClassName="settings-avatar-workspace"
    proTip="Review details brought over from onboarding before applying them to Brand DNA."
    proTipAction="Review Brand Kit" proTipHref="#brand-kit">
    <div className={header.settingsPage}>
      <header className={header.pageHeader}><h1>Brand Kit</h1><p>Manage your brand’s identity, voice, visuals, and content rules.</p></header>
      <BrandKitClient key={data.brandId ?? "none"} brandId={data.brandId} brandName={data.brandName} activation={data.activation}/>
    </div>
  </KairoShell>;
}
