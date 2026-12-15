import { NextResponse } from "next/server";
import { archiveDraft } from "../../../../lib/api";

export async function POST(request: Request) {
  const body = await request.json().catch(() => null) as Record<string, unknown> | null;
  const brandId = typeof body?.brandId === "string" ? body.brandId.trim() : "";
  const assetId = typeof body?.assetId === "string" ? body.assetId.trim() : "";
  if (!brandId || !assetId || body?.confirmed !== true)
    return NextResponse.json({ error: "Confirm archiving this draft first." }, { status: 400 });
  try {
    const result = await archiveDraft(brandId, assetId);
    return NextResponse.json(result, { headers: { "cache-control": "private, no-store" } });
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "Kairo could not archive this draft." }, { status: 400 });
  }
}
