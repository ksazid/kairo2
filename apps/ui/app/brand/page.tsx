import Link from "next/link";
import { describeDiscoveryReadiness } from "../../lib/discovery-readiness";
import { getBrandBrainData } from "../../lib/brand-brain-api";
import { BrandDirectoryUnavailable, readAuthenticatedPage } from "../../lib/page-auth";
import { WorkspaceUnavailable } from "../../components/workspace-unavailable";
import { KairoShell } from "../kairo-shell";
import { BrandBrainClient } from "./brand-brain-client";

type SearchParams = Promise<{ brand?: string; authError?: string; setup?: string; section?: string; review?: string }>;

export default async function BrandBrainPage({ searchParams }: { searchParams: SearchParams }) {
  const params = await searchParams;
  const data = await readAuthenticatedPage(getBrandBrainData(params.brand, params.setup === "created-needs-enrichment" && params.section === "sources"), "/brand");
  if (data instanceof BrandDirectoryUnavailable) return <WorkspaceUnavailable retryOnSessionTimeout={data.sessionTimeout} />;
  const readiness = describeDiscoveryReadiness({ ...data, pathname: "/brand" });
  const sectorReview = data.authenticated && Boolean(data.brandId) && params.brand === data.brandId
    && params.section === "dna" && params.review === "sector";
  const openSector = sectorReview && readiness.needsSector === true;
  const setupResult = data.authenticated && Boolean(data.brandId) && params.brand === data.brandId
    && (params.setup === "created" || params.setup === "created-needs-enrichment");
  const incomplete = setupResult && params.setup === "created-needs-enrichment";
  const setupBrand = encodeURIComponent(data.brandId ?? "");
  const sourcesHref = `/brand?brand=${setupBrand}&section=sources&setup=created-needs-enrichment`;
  const sourceRecovery = incomplete && params.section === "sources" && data.activation
    ? unsavedPublicSource(data.publicSourceUrl, data.activation.sources.map(source => source.sourceUrl))
    : undefined;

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
    {setupResult ? <section className="kairo-data-mode-notice discovery-readiness-notice" aria-label="Brand setup result">
      <div role="status"><strong>{data.brandName} was added.</strong>
        <p>{incomplete ? "Kairo could not finish analysing your link. You can review or replace the source without creating the brand again."
          : readiness.canRun ? "You’re ready to look for ideas."
          : readiness.needsSector ? "Review the suggested sector before looking for ideas."
          : readiness.detail}</p></div>
      {incomplete ? (params.section !== "sources" ? <Link href={sourcesHref}>Review sources</Link> : null)
        : readiness.canRun ? <Link href={`/discover?brand=${setupBrand}`}>Find ideas</Link>
        : readiness.action?.reload ? <Link href={`/brand?brand=${setupBrand}&setup=created`}>Try again</Link>
        : readiness.action ? <Link href={readiness.action.href}>{readiness.needsSector ? "Review one thing" : readiness.action.label}</Link> : null}
    </section> : null}
    <BrandBrainClient key={`${data.brandId ?? "none"}:${params.section ?? "overview"}:${sectorReview}`} brandId={data.brandId} activation={data.activation} openSector={openSector} sectorReview={sectorReview} sourceRecovery={sourceRecovery} onboardingSources={setupResult && params.section === "sources"} recoveringSource={Boolean(incomplete && params.section === "sources")} initialTab={params.section === "dna" ? "dna" : params.section === "sources" ? "sources" : "overview"}/>
  </KairoShell>;
}

function unsavedPublicSource(value: string | undefined, stored: Array<string | undefined>) {
  function normalize(input?: string) {
    if (!input) return undefined;
    try {
      const url = new URL(input);
      if (!["http:", "https:"].includes(url.protocol) || url.username || url.password) return undefined;
      url.hash = "";
      return url.href;
    } catch { return undefined; }
  }
  const normalized = normalize(value);
  return normalized && !stored.some(source => normalize(source) === normalized) ? normalized : undefined;
}
