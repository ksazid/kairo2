import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { appendedContentVersion } from "../../../../lib/content-preview";
import { mediaSourceFromPersistedRecord } from "@kairo/domain/media-source";

const apiBase = (process.env.KAIRO_API_URL ?? "http://127.0.0.1:4000").replace(/\/$/, "");

export async function GET(request: Request) {
  const brandId = new URL(request.url).searchParams.get("brandId")?.trim();
  const kind = new URL(request.url).searchParams.get("kind") === "video" ? "video" : "image";
  if (!brandId) return NextResponse.json({ error: "Choose a Brand first." }, { status: 400 });
  const token = (await cookies()).get("kairo_access_token")?.value;
  if (!token) return NextResponse.json({ error: "Sign in to select production media." }, { status: 401 });
  try {
    const headers = { authorization: `Bearer ${token}` };
    const [librariesResponse, assetsResponse, uploadsResponse] = await Promise.all([
      fetch(`${apiBase}/api/v1/brands/${encodeURIComponent(brandId)}/content-asset-libraries`, { headers, cache: "no-store" }),
      fetch(`${apiBase}/api/v1/brands/${encodeURIComponent(brandId)}/content-assets?kind=${kind}`, { headers, cache: "no-store" }),
      fetch(`${apiBase}/api/v1/brands/${encodeURIComponent(brandId)}/home-media`, { headers, cache: "no-store" }),
    ]);
    if (!librariesResponse.ok || !assetsResponse.ok) throw new Error("Kairo could not load the Brand media library.");
    const [libraries, assets, uploads] = await Promise.all([
      librariesResponse.json() as Promise<Array<{ id: string; name: string; status: string; provider: string }>>,
      assetsResponse.json() as Promise<Array<LibraryAsset>>,
      uploadsResponse.ok ? uploadsResponse.json() as Promise<Array<{ id: string; previewUrl: string; source?: string; name?: string; kind?: string }>> : Promise.resolve([]),
    ]);
    const previews = new Map(uploads.map((item) => [item.id, item.previewUrl]));
    const uploadById = new Map(uploads.map((item) => [item.id, item]));
    const providerByLibrary = new Map(libraries.map((library) => [library.id, library.provider]));
    /* Server-computed provenance for the Studio picker (QA
       e78a852 B.2): home-media source is authority, Drive
       provider is owner authority, unknown is "none" — the
       picker must never default an unlabelled photo to
       "Your photo". OLD PATH DISABLED: assets carried no
       mediaSource, Studio assumed owner. */
    return NextResponse.json({ libraries, assets: assets.map((asset) => {
      const upload = uploadById.get(asset.id);
      const mediaSource = mediaSourceFromPersistedRecord({
        id: asset.id, name: upload?.name ?? asset.name,
        kind: upload?.kind ?? asset.kind,
        source: upload?.source ?? asset.source,
        provider: providerByLibrary.get(asset.libraryId),
      });
      return { ...asset, previewRef: previews.get(asset.id) ?? asset.previewRef,
        privateMedia: previews.has(asset.id), mediaSource };
    }), uploadsAvailable: uploadsResponse.ok });
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "Kairo could not load media." }, { status: 502 });
  }
}

export async function POST(request: Request) {
  const body = await request.json().catch(() => null) as Record<string, unknown> | null;
  const brandId = typeof body?.brandId === "string" ? body.brandId.trim() : "";
  const action = typeof body?.action === "string" ? body.action : "attach";
  const token = (await cookies()).get("kairo_access_token")?.value;
  if (!brandId) return NextResponse.json({ error: "Choose a Brand first." }, { status: 400 });
  if (!token) return NextResponse.json({ error: "Sign in to manage production media." }, { status: 401 });
  if (action === "beginUpload") {
    const name = typeof body?.name === "string" ? body.name.trim() : "";
    const mimeType = typeof body?.mimeType === "string" ? body.mimeType : "";
    const sizeBytes = body?.sizeBytes;
    const image = ["image/jpeg", "image/png", "image/webp"].includes(mimeType) && Number(sizeBytes) <= 25 * 1024 * 1024;
    const video = mimeType === "video/mp4" && Number(sizeBytes) <= 512 * 1024 * 1024;
    if (!name || name.length > 240 || !Number.isInteger(sizeBytes) || Number(sizeBytes) < 1 || (!image && !video)) {
      return NextResponse.json({ error: "Choose a JPEG, PNG or WebP image up to 25 MB, or an MP4 video up to 512 MB." }, { status: 400 });
    }
    return proxyHomeMedia(brandId, "/uploads", token, { method: "POST", body: JSON.stringify({ name, mimeType, sizeBytes }) });
  }
  if (action === "completeUpload") {
    const mediaAssetId = typeof body?.mediaAssetId === "string" ? body.mediaAssetId.trim() : "";
    if (!mediaAssetId) return NextResponse.json({ error: "The uploaded media asset is required." }, { status: 400 });
    return proxyHomeMedia(brandId, `/uploads/${encodeURIComponent(mediaAssetId)}/complete`, token, { method: "POST", body: "{}" });
  }
  const campaignId = typeof body?.campaignId === "string" ? body.campaignId.trim() : "";
  const assetId = typeof body?.assetId === "string" ? body.assetId.trim() : "";
  const expectedVersion = body?.expectedVersion;
  const libraryAssetIds = body?.libraryAssetIds;
  if (!brandId || !campaignId || !assetId || !Number.isInteger(expectedVersion) || !Array.isArray(libraryAssetIds) || libraryAssetIds.length < 1 || libraryAssetIds.length > 12 || !libraryAssetIds.every((id) => typeof id === "string")) {
    return NextResponse.json({ error: "Choose between 1 and 12 media assets." }, { status: 400 });
  }
  try {
    const response = await fetch(`${apiBase}/api/v1/brands/${encodeURIComponent(brandId)}/campaigns/${encodeURIComponent(campaignId)}/assets/${encodeURIComponent(assetId)}/library-assets`, {
      method: "POST", cache: "no-store", headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
      body: JSON.stringify({ expectedVersion, libraryAssetIds }),
    });
    const payload = await response.json().catch(() => null);
    if (!response.ok) return NextResponse.json({ error: payload?.detail ?? payload?.message ?? "Kairo could not attach these assets." }, { status: response.status });
    return NextResponse.json({ message: "Production media attached as a new version.", version: appendedContentVersion(payload, campaignId, assetId, Number(expectedVersion)) });
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "Kairo could not attach media." }, { status: 502 });
  }
}

type LibraryAsset = { id: string; name: string; kind: string; mimeType: string; previewRef?: string; libraryId: string; source?: string };

async function proxyHomeMedia(brandId: string, path: string, token: string, init: RequestInit) {
  try {
    const response = await fetch(`${apiBase}/api/v1/brands/${encodeURIComponent(brandId)}/home-media${path}`, {
      ...init, cache: "no-store", headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
    });
    const payload = await response.json().catch(() => null);
    if (!response.ok) return NextResponse.json({ error: payload?.detail ?? payload?.message ?? "Kairo could not process the media upload." }, { status: response.status });
    return NextResponse.json(payload);
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "Kairo could not process the media upload." }, { status: 502 });
  }
}
