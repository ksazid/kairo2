import { cookies } from "next/headers";
import type { BrandNotificationsDto } from "@kairo/contracts";
import { NextResponse } from "next/server";
import { getContentData } from "../../../../lib/api";
import { toContentItems } from "../../../../lib/content";
import { publishingActivity } from "../../../../lib/publishing-activity";

const privateResponse = { "Cache-Control": "private, no-store" };

export async function GET(request: Request) {
  const brand = new URL(request.url).searchParams.get("brand");
  if (!brand) return NextResponse.json({ error: "Select a Brand." }, { status: 400, headers: privateResponse });
  try {
    const data = await getContentData(brand);
    if (!data.authenticated || data.brandId !== brand) {
      return NextResponse.json({ error: "Publishing updates unavailable." }, { status: 403, headers: privateResponse });
    }
    if (!data.publishingActivityAvailable) return NextResponse.json({ error: "Publishing updates unavailable." }, { status: 503, headers: privateResponse });
    const items = toContentItems(data.details, data.reviews, data.commands);
    let activity = publishingActivity(items, brand);
    const token = (await cookies()).get("kairo_access_token")?.value;
    if (token) {
      const base = (process.env.KAIRO_API_URL ?? "http://127.0.0.1:4000").replace(/\/$/, "");
      const options = { cache: "no-store" as const, headers: { authorization: `Bearer ${token}` } };
      const [prefs, notices] = await Promise.all([
        fetch(`${base}/api/v1/account/alert-preferences`, options).then(r => r.ok ? r.json() : null).catch(() => null),
        fetch(`${base}/api/v1/brands/${encodeURIComponent(brand)}/notifications`, options).then(r => r.ok ? r.json() as Promise<BrandNotificationsDto> : null).catch(() => null),
      ]);
      if (prefs?.publishingFailed === false) activity = activity.filter(item => item.status !== "failed");
      const alerts = (notices?.items ?? []).flatMap<import("../../../../lib/publishing-activity").PublishingActivityItem>(item => {
        if (item.kind === "connection-reconnect-required") return [{
          key: item.id, title: "Publishing connection needs attention", label: "Reconnect in Settings",
          status: "connection-reconnect-required" as const, href: `/settings?tab=channels&brand=${encodeURIComponent(brand)}`,
        }];
        if (item.kind === "approval-required" && item.context.campaignId && item.context.assetId) return [{
          key: item.id, title: "Content ready for approval", label: "Open the draft to review",
          status: "approval-required" as const, href: `/content/${encodeURIComponent(item.context.campaignId)}/${encodeURIComponent(item.context.assetId)}?brand=${encodeURIComponent(brand)}`,
        }];
        return [];
      });
      return NextResponse.json({ activity: [...activity, ...alerts].slice(0,12) }, { headers: privateResponse });
    }
    return NextResponse.json({ activity }, { headers: privateResponse });
  } catch {
    return NextResponse.json({ error: "Publishing updates unavailable." }, { status: 503, headers: privateResponse });
  }
}
