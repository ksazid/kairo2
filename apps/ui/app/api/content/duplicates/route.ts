import { NextResponse } from "next/server";
import { keepOneDuplicate } from "../../../../lib/api";

export async function POST(request: Request) {
  const body = await request.json().catch(() => null) as Record<string, unknown> | null;
  const brandId = typeof body?.brandId === "string" ? body.brandId.trim() : "";
  const keepAssetId = typeof body?.keepAssetId === "string" ? body.keepAssetId.trim() : "";
  const archiveAssetIds = Array.isArray(body?.archiveAssetIds) ? body.archiveAssetIds.filter((x): x is string => typeof x === "string" && Boolean(x.trim())).slice(0, 20) : [];
  if (!brandId || !keepAssetId || !archiveAssetIds.length || body?.confirmed !== true)
    return NextResponse.json({ error: "Confirm which copy to keep before archiving the others." }, { status: 400 });
  try {
    const result = await keepOneDuplicate(brandId, keepAssetId, archiveAssetIds);
    return NextResponse.json(result, { headers: { "cache-control": "private, no-store" } });
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "Kairo could not archive the duplicate copies." }, { status: 400 });
  }
}
