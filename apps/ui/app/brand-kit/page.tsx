import { getBrandBrainData } from "../../lib/brand-brain-api";
import { readAuthenticatedPage } from "../../lib/page-auth";
import { WorkspaceUnavailable } from "../../components/workspace-unavailable";
import { KairoShell } from "../kairo-shell";
import header from "../settings/settings-page-header.module.css";
import { BrandKitClient } from "./brand-kit-client";

export const metadata = { title: "Brand Kit · Kairo" };

type SearchParams = Promise<{ brand?: string }>;

export default async function BrandKitPage({ searchParams }: { searchParams: SearchParams }) {
  const { brand } = await searchParams;
  const returnTo = brand ? `/brand-kit?brand=${encodeURIComponent(brand)}` : "/brand-kit";
  const data = await readAuthenticatedPage(getBrandBrainData(brand), returnTo);
  if (!data) return <WorkspaceUnavailable />;
  return <KairoShell active="Brand Kit" authenticated={data.authenticated}
    brandId={data.brandId} brandName={data.brandName} workspaceClassName="settings-avatar-workspace">
    <div className={header.settingsPage}>
      <header className={header.pageHeader}><h1>Brand Kit</h1><p>Your brand’s identity, voice, visuals and content rules</p></header>
      <BrandKitClient key={data.brandId ?? "none"} brandId={data.brandId} brandName={data.brandName} activation={data.activation}/>
    </div>
  </KairoShell>;
}
