import { describeDiscoveryReadiness } from "../../lib/discovery-readiness";
import { getBrandBrainData } from "../../lib/brand-brain-api";
import { requirePageAuthentication } from "../../lib/page-auth";
import { KairoShell } from "../kairo-shell";
import { BrandBrainClient } from "./brand-brain-client";

type SearchParams = Promise<{ brand?: string; authError?: string; setup?: string; section?: string }>;

export default async function BrandBrainPage({ searchParams }: { searchParams: SearchParams }) {
  const params = await searchParams;
  const data = requirePageAuthentication(await getBrandBrainData(params.brand), "/brand");
  const readiness = describeDiscoveryReadiness({ ...data, pathname: "/brand" });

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
    <BrandBrainClient key={`${data.brandId ?? "none"}:${params.section ?? "overview"}`} brandId={data.brandId} activation={data.activation} initialTab={params.section === "dna" ? "dna" : "overview"}/>
  </KairoShell>;
}
