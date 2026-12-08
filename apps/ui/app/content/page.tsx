import weeklyStyles from "./weekly-link.module.css";
import { weeklyBrandVisible } from "../../lib/weekly-pilot";
import Link from "next/link";
import { ManualDraftComposer } from "./manual-draft-composer";
import { getContentData } from "../../lib/api";
import { toContentItems } from "../../lib/content";
import { BrandDirectoryUnavailable, readAuthenticatedPage } from "../../lib/page-auth";
import { WorkspaceUnavailable } from "../../components/workspace-unavailable";
import { KairoShell } from "../kairo-shell";
import { ContentClient } from "./content-client";

type SearchParams = Promise<{ brand?: string; authError?: string }>;

export default async function ContentPage({ searchParams }: { searchParams: SearchParams }) {
  const params = await searchParams;
  const data = await readAuthenticatedPage(getContentData(params.brand), "/content");
  if (data instanceof BrandDirectoryUnavailable) return <WorkspaceUnavailable retryOnSessionTimeout={data.sessionTimeout} />;
  const projected = toContentItems(data.details, data.reviews, data.commands, data.mediaPreviews);
  const items = projected;

  return <KairoShell
    active="Content"
    authenticated={data.authenticated}
    brandId={data.brandId}
    brandName={data.brandName}
    workspaceClassName="content-workspace"
    proTip="Use filters to quickly find content by status, format, or campaign."
    proTipAction="Learn more"
    proTipHref="#content-list"
  >
    {data.brandId && weeklyBrandVisible(data.brandId)
      ? <section className={weeklyStyles.entry} aria-label="Weekly Instagram planning">
        <div><h2>Plan your Instagram week</h2><p>Turn source-backed ideas into up to two private carousel drafts.</p></div>
        <Link className={weeklyStyles.link} href={`/content/weekly?brand=${encodeURIComponent(data.brandId)}`}>
          Weekly Instagram content <span aria-hidden="true">›</span>
        </Link>
      </section> : null}
    {params.authError ? <p className="auth-error" role="alert">{params.authError}</p> : null}
    {data.brandId ? <ManualDraftComposer key={data.brandId} brandId={data.brandId}/> : null}
    <ContentClient initialItems={items} brandId={data.brandId}/>
  </KairoShell>;
}
