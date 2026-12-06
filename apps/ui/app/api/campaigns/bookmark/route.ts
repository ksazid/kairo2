import { NextResponse } from "next/server";
import { saveCampaignBookmark } from "../../../../lib/api";

export async function PUT(request: Request) {
  const body: unknown = await request.json().catch(() => null);
  const fields = body && typeof body === "object" ? body as Record<string, unknown> : {};
  const ids = [fields.brandId, fields.campaignId];
  if (!ids.every(id => typeof id === "string" && id.trim().length > 0 && id.length <= 200) || typeof fields.saved !== "boolean") {
    return NextResponse.json({ error: "Choose a campaign and save state." }, { status: 400 });
  }
  try {
    const result = await saveCampaignBookmark((fields.brandId as string).trim(), (fields.campaignId as string).trim(), fields.saved);
    return NextResponse.json(result, { headers: { "cache-control": "private, no-store" } });
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "Kairo could not update this bookmark." }, { status: 400 });
  }
}
