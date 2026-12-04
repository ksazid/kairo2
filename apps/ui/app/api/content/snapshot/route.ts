import { NextResponse } from "next/server";
import { getContentData } from "../../../../lib/api";
import { projectContentPreview } from "../../../../lib/content-preview";

const headers = { "cache-control": "private, no-store" };

export async function GET(request: Request) {
  const params = new URL(request.url).searchParams;
  const brandId = params.get("brandId")?.trim();
  const campaignId = params.get("campaignId")?.trim();
  const assetId = params.get("assetId")?.trim();
  if (![brandId, campaignId, assetId].every((id) => id && id.length <= 200) || !brandId || !campaignId || !assetId) {
    return NextResponse.json({ error: "Choose a Brand and content item." }, { status: 400, headers });
  }
  try {
    const data = await getContentData(brandId, { campaignId, assetId });
    if (!data.authenticated || data.brandId !== brandId) {
      return NextResponse.json({ error: "Sign in and choose this Brand before continuing." }, { status: 401, headers });
    }
    const snapshot = projectContentPreview(data, campaignId, assetId);
    return snapshot ? NextResponse.json(snapshot, { headers }) :
      NextResponse.json({ error: "The current content version could not be loaded." }, { status: 404, headers });
  } catch {
    return NextResponse.json({ error: "The current content version could not be loaded. Try again." }, { status: 502, headers });
  }
}
