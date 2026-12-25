import { getBrandBrainData } from "../../lib/brand-brain-api";
import { readAuthenticatedPage } from "../../lib/page-auth";
import { WorkspaceUnavailable } from "../../components/workspace-unavailable";
import { KairoShell } from "../kairo-shell";
import { FlowBClient } from "./flow-b-client";

export const metadata = { title: "Set up · Kairo" };
type SearchParams = Promise<{ brand?: string; setup?: string }>;

/** Flow B front door after signup. Existing pages stay as the full app. */
export default async function SetupPage({ searchParams }: { searchParams: SearchParams }) {
  const params = await searchParams;
  const data = await readAuthenticatedPage(getBrandBrainData(params.brand), "/setup");
  if (!data) return <WorkspaceUnavailable/>;
  return <KairoShell active="Home" authenticated={data.authenticated} brandId={data.brandId} brandName={data.brandName}>
    {params.setup === "created-needs-enrichment" && data.brandId
      ? <p role="status">Kairo could not finish reading your link — the site may block automated reading with a bot check. Confirm what it found below, add details manually, or <a href={`/brand?brand=${encodeURIComponent(data.brandId)}&section=sources&setup=created-needs-enrichment`}>retry reading / review the source</a>.</p>
      : null}
    {/* Brand-keyed (fresh7457r2): switching brand remounts, so
        confirmed values/notice from brand A can never render or
        generate drafts for brand B. OLD PATH DISABLED: unkeyed
        client kept useState(initial) across brand switches. */}
    <FlowBClient key={data.brandId ?? "no-brand"} brandId={data.brandId} brandName={data.brandName} fields={data.activation?.brain ?? []} instagram={data.instagram} draftPlan={data.activation?.draftPlan}/>
  </KairoShell>;
}
