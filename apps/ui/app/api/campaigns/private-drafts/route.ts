import { NextResponse } from "next/server";
import { addCampaignPrivateDraft } from "../../../../lib/api";

export async function POST(request: Request) {
  const fields = await request.json().catch(() => null) as Record<string, unknown> | null;
  function text(key: string, maxLength: number): string | undefined {
    const value = typeof fields?.[key] === "string" ? fields[key].trim() : "";
    return value && value.length <= maxLength ? value : undefined;
  }
  const brandId = text("brandId", 200), campaignId = text("campaignId", 200);
  const requestId = text("requestId", 80), format = text("format", 20), topic = text("topic", 120), audience = text("audience", 500);
  const cta = text("cta", 500), content = text("content", 2_200);
  if (!brandId || !campaignId || !requestId || !format || !topic || !audience || !cta || !content) {
    return NextResponse.json({ error: "Complete the draft details before saving." }, { status: 400 });
  }
  try {
    return NextResponse.json(await addCampaignPrivateDraft(brandId, campaignId, { requestId, format, topic, audience, cta, content }), { status: 201, headers: { "cache-control": "private, no-store" } });
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "Kairo could not confirm the save. Retry to check the same draft." }, { status: 400 });
  }
}
