import { formatEditorialBrief, normalizeEditorialBrief } from "../../../../../../packages/contracts/src/editorial-brief";
import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { getHomeCreation, startHomeCreation } from "../../../../lib/api";
import { creationDestination, normalizeCreationFormat, publicHttpUrl, viralConcept } from "../../../../lib/home";

export async function POST(request: Request) {
  const body = await request.json().catch(() => null) as Record<string, unknown> | null;
  const brandId = text(body?.brandId, 200);
  if (!brandId) return NextResponse.json({ error: "Choose a Brand first." }, { status: 400 });
  const source = text(body?.source, 2000);
  try {
    if (source) viralConcept(source);
    const opportunityId = text(body?.opportunityId, 200);
    const title = text(body?.title, 4000);
    const notes = text(body?.direction, 4000);
    const themed = body?.editorialBrief != null;
    if (themed && (opportunityId || !title || /[\r\n]/.test(title) || title.length > 240)) {
      throw new Error("Use a single-line idea title for an original editorial brief.");
    }
    if (themed && !source) throw new Error("Add a public evidence link for the editorial brief.");
    const supportingSource = body?.supportingSource == null || body.supportingSource === "" ? undefined : editorialEvidenceUrl(body.supportingSource);
    if (supportingSource && (!themed || !source)) throw new Error("A second evidence link needs an editorial brief and a first link.");
    if (themed && editorialEvidenceUrl(body?.source) === supportingSource) throw new Error("Add a different second evidence link.");
    // Queue both URLs through the existing premise reader and its source checks.
    const direction = themed
      ? [formatEditorialBrief(normalizeEditorialBrief(body?.editorialBrief)), supportingSource && `Second evidence link: ${supportingSource}`, notes.slice(0, 1000)].filter(Boolean).join("\n\n")
      : notes;
    if (themed && title.length + 2 + direction.length > 4000) throw new Error("Shorten the evidence links or the extra direction to fit the brief.");
    const format = normalizeCreationFormat(text(body?.format, 30));
    const count = body?.plannedAssetCount;
    if (count !== undefined && (format !== "campaign" || typeof count !== "number" || !Number.isInteger(count) || count < 1 || count > 100)) {
      throw new Error("Planned campaign assets must be a whole number from 1 to 100.");
    }
    const creation = await startHomeCreation({
      brandId,
      ...(typeof body?.requestId === "string" ? { requestId: body.requestId } : {}),
      format,
      ...(typeof count === "number" ? { plannedAssetCount: count } : {}),
      ...(opportunityId ? { opportunityId } : {}),
      ...(title ? { title } : {}),
      ...(direction ? { direction } : {}),
      ...(source ? { source } : {}),
    });
    return NextResponse.json({ creationId: creation.id, status: creation.status }, { status: 202 });
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "Kairo could not start this creation." }, { status: 400 });
  }
}

export async function GET(request: Request) {
  const query = new URL(request.url).searchParams;
  const brandId = text(query.get("brandId"), 200);
  const creationId = text(query.get("creationId"), 200);
  const requestId = text(query.get("requestId"), 36);
  if (!brandId || (!creationId && !requestId)) return NextResponse.json({ error: "Brand and creation are required." }, { status: 400 });
  try {
    let creation: Awaited<ReturnType<typeof getHomeCreation>>;
    if (creationId) creation = await getHomeCreation(brandId, creationId);
    else {
      const token = (await cookies()).get("kairo_access_token")?.value;
      if (!token) return NextResponse.json({ error: "Sign in to continue." }, { status: 401 });
      const base = (process.env.KAIRO_API_URL ?? "http://127.0.0.1:4000").replace(/\/$/, "");
      const response = await fetch(`${base}/api/v1/brands/${encodeURIComponent(brandId)}/simple-creation-requests/${encodeURIComponent(requestId)}`, { cache: "no-store", headers: { authorization: `Bearer ${token}` } });
      if (!response.ok) return NextResponse.json({ error: response.status === 404 ? "Kairo could not find a saved creation. You can try the same input again." : "This creation could not be checked." }, { status: response.status });
      creation = await response.json() as typeof creation;
    }
    return NextResponse.json({
      creationId: creation.id,
      status: creation.status,
      message: creation.status === "needs-attention" ? creation.failureReason ?? creation.progress.message : creation.progress.message,
      ...(creation.campaignId ? { campaignId: creation.campaignId } : {}),
      ...(creation.assetId ? { assetId: creation.assetId } : {}),
      ...(creation.status === "ready" || (creation.status === "needs-attention" && creation.campaignId && creation.assetId)
        ? { destination: creationDestination(brandId, creation) } : {}),
    });
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "Kairo could not read this creation." }, { status: 502 });
  }
}

function text(value: unknown, max: number) {
  return typeof value === "string" ? value.trim().slice(0, max) : "";
}

function editorialEvidenceUrl(value: unknown): string {
  if (typeof value !== "string" || value.trim().length > 2000 || /[\s<>"']/u.test(value.trim())) throw new Error("Use a public evidence link of up to 2,000 characters.");
  const url = publicHttpUrl(value);
  if (url.username || url.password) throw new Error("Use an evidence link that does not contain login details.");
  url.hash = "";
  const result = url.toString();
  // The queued input is limited to 4,000 characters, including the brief.
  if (result.length > 2000) throw new Error("Use a shorter public evidence link.");
  return result;
}
