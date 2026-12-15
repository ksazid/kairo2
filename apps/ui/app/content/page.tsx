import weeklyStyles from "./weekly-link.module.css";
import { weeklyBrandVisible } from "../../lib/weekly-pilot";
import Link from "next/link";
import { ManualDraftComposer } from "./manual-draft-composer";
import { getContentData } from "../../lib/api";
import { toContentItems } from "../../lib/content";
import { readAuthenticatedPage } from "../../lib/page-auth";
import { WorkspaceUnavailable } from "../../components/workspace-unavailable";
import { KairoShell } from "../kairo-shell";
import { ContentClient } from "./content-client";
import { parseStudioInitial } from "../../lib/template-studio";
import { getBrandBrainActivation } from "../../lib/brand-brain-api";

export const metadata = { title: "Content · Kairo" };

type SearchParams = Promise<{ brand?: string; authError?: string; q?: string; bucket?: string; format?: string; view?: string; page?: string; create?: string; idea?: string; link?: string; template?: string; headline?: string; caption?: string; cta?: string; style?: string; replace?: string }>;

function initialSearch(params: Record<string, string | undefined>): string {
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) if (value) query.set(key, value);
  const text = query.toString();
  return text ? `?${text}` : "";
}



export default async function ContentPage({ searchParams }: { searchParams: SearchParams }) {
  const params = await searchParams;
  const data = await readAuthenticatedPage(getContentData(params.brand), "/content");
  if (!data) return <WorkspaceUnavailable />;
  const projected = toContentItems(data.details, data.reviews, data.commands, data.mediaPreviews, data.channelAccounts, data.carouselPreviews);
  const activation = data.authenticated && data.brandId
    ? await getBrandBrainActivation(data.brandId).catch(() => undefined) : undefined;
  const dnaFields = (activation?.brain ?? []).map((f) => ({ fieldKey: f.fieldKey, value: f.value, state: f.state }));
  const items = projected;

  return <KairoShell
    active="Content"
    authenticated={data.authenticated}
    brandId={data.brandId}
    brandName={data.brandName}
    workspaceClassName="content-workspace"
  >
    {data.brandId && weeklyBrandVisible(data.brandId)
      ? <section className={weeklyStyles.entry} aria-label="Weekly Instagram planning">
        <div><h2>Plan your Instagram week</h2><p>Turn source-backed ideas into up to two private carousel drafts.</p></div>
        <Link className={weeklyStyles.link} href={`/content/weekly?brand=${encodeURIComponent(data.brandId)}`}>
          Weekly Instagram content <span aria-hidden="true">›</span>
        </Link>
      </section> : null}
    {params.authError ? <p className="auth-error" role="alert">{params.authError}</p> : null}
    {data.brandId ? <ManualDraftComposer key={data.brandId} brandId={data.brandId} initialOpen={Boolean(params.create)} label={params.create ? "Standard editor — write or confirm audience, offer and limits" : undefined} initial={{ title: params.idea ?? "", intent: params.link ? `Source link: ${params.link}` : "", format: (["image","reel","carousel"].includes(params.create??"") ? params.create : "image") as "image"|"reel"|"carousel" }}/> : null}
    <ContentClient dnaFields={dnaFields} initialItems={items} brandId={data.brandId} brandName={data.brandName} loadErrors={data.loadErrors} initialSearch={initialSearch(params)} createFormat={params.create} studioInitial={parseStudioInitial(params)}/>
  </KairoShell>;
}
