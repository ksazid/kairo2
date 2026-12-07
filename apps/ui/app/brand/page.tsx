import { describeDiscoveryReadiness } from "../../lib/discovery-readiness";
import { getBrandBrainData } from "../../lib/brand-brain-api";
import { readAuthenticatedPage } from "../../lib/page-auth";
import { WorkspaceUnavailable } from "../../components/workspace-unavailable";
import { KairoShell } from "../kairo-shell";
import { BrandBrainClient } from "./brand-brain-client";

type SearchParams = Promise<{ brand?: string; authError?: string; setup?: string; section?: string; review?: string }>;

export default async function BrandBrainPage({ searchParams }: { searchParams: SearchParams }) {
  const params = await searchParams;
  const data = await readAuthenticatedPage(getBrandBrainData(params.brand), "/brand");
  if (!data) return <WorkspaceUnavailable />;
  const readiness = describeDiscoveryReadiness({ ...data, pathname: "/brand" });
  const sectorReview = data.authenticated && Boolean(data.brandId) && params.brand === data.brandId
    && params.section === "dna" && params.review === "sector";
  const openSector = sectorReview && readiness.needsSector === true;

  return <KairoShell
    active="Brain"
    authenticated={data.authenticated}
    brandId={data.brandId}
    brandName={data.brandName}
    workspaceClassName="brand-brain-workspace"
    proTip="Confirm high-impact Brand context so Discovery Intelligence stays relevant."
    proTipAction="Review Brand DNA"
    proTipHref="#brand-brain"
    discoveryReadiness={readiness}
  >
    {params.authError ? <p className="auth-error" role="alert">{params.authError}</p> : null}
    {params.setup === "created-needs-enrichment" && data.brandId ? <p role="status">Your Brand was saved, but Kairo could not finish analysing the source. Review or add sources in Brand Brain before running Discovery.</p> : null}
    <BrandBrainClient key={`${data.brandId ?? "none"}:${params.section ?? "overview"}:${sectorReview}`} brandId={data.brandId} activation={data.activation} openSector={openSector} sectorReview={sectorReview} initialTab={params.section === "dna" ? "dna" : "overview"}/>
  </KairoShell>;
}
