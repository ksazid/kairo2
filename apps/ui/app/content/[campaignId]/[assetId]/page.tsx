import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, Facebook, Grid2X2, Instagram, Linkedin, PlaySquare } from "lucide-react";
import { getContentData, getExternalInstagramPostLink } from "../../../../lib/api";
import { publishingStatusLabel } from "../../../../lib/content";
import { projectContentPreview } from "../../../../lib/content-preview";
import { BrandDirectoryUnavailable, readAuthenticatedPage } from "../../../../lib/page-auth";
import { WorkspaceUnavailable } from "../../../../components/workspace-unavailable";
import { KairoShell } from "../../../kairo-shell";
import { ContentPreviewClient } from "./content-preview-client";

type Params = Promise<{ campaignId: string; assetId: string }>;
type SearchParams = Promise<{ brand?: string }>;

export default async function ContentPreviewPage({ params, searchParams }: { params: Params; searchParams: SearchParams }) {
  const [{ campaignId, assetId }, query] = await Promise.all([params, searchParams]);
  const data = await readAuthenticatedPage(getContentData(query.brand, { campaignId, assetId }), `/content/${encodeURIComponent(campaignId)}/${encodeURIComponent(assetId)}`);
  if (data instanceof BrandDirectoryUnavailable) return <WorkspaceUnavailable retryOnSessionTimeout={data.sessionTimeout} />;
  const snapshot = projectContentPreview(data, campaignId, assetId);
  if (!snapshot) notFound();
  const { item, actionContext } = snapshot;
  const contentHref = data.brandId ? `/content?brand=${encodeURIComponent(data.brandId)}` : "/content";
  const ChannelIcon = item.channel === "Facebook" ? Facebook : item.channel === "LinkedIn" ? Linkedin : Instagram;
  const FormatIcon = item.format === "carousel" ? Grid2X2 : item.format === "reel" ? PlaySquare : undefined;
  const externalPost = data.brandId && item.channel === "Instagram" && item.format === "reel" ? await getExternalInstagramPostLink(data.brandId, campaignId, assetId) : null;

  return <KairoShell active="Content" authenticated={data.authenticated} brandId={data.brandId} brandName={data.brandName} workspaceClassName="content-preview-workspace" proTip="Review the visual, caption and destination before approving content." proTipAction="Back to Content" proTipHref={contentHref}>
    <Link className="content-preview-back" href={contentHref}><ArrowLeft aria-hidden="true"/>Back to Content</Link>
    <header className="content-preview-header">
      <div><h1>{item.title}</h1><p>{item.summary}</p><div className="content-preview-meta"><span><ChannelIcon aria-hidden="true"/>{item.channel}</span><span>{FormatIcon ? <FormatIcon aria-hidden="true"/> : null}{item.formatLabel}</span><span className={`content-status status-${item.status}`}><i/>{publishingStatusLabel(item.publishCommand) ?? item.statusLabel}</span><small>Last updated {formatDate(item.updatedAt)} by Kairo</small></div></div>
      {data.authenticated ? <a href="#caption-editor">Edit in preview</a> : <Link href="/">Create content</Link>}
    </header>
    <ContentPreviewClient key={`${data.brandId ?? "preview"}:${campaignId}:${assetId}`} item={item} brandName={data.brandName} authenticated={data.authenticated} externalPost={externalPost} actionContext={actionContext}/>
  </KairoShell>;
}

function formatDate(value: string) {
  return new Intl.DateTimeFormat("en", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" }).format(new Date(value));
}
