import { cookies } from "next/headers";
import { NextResponse } from "next/server";

export const maxDuration = 30;

export async function GET(request: Request) {
  const brandId = new URL(request.url).searchParams.get("brandId")?.trim();
  if (!brandId || brandId.length > 200) return NextResponse.json({ error: "Choose a Brand first." }, { status: 400 });
  const token = (await cookies()).get("kairo_access_token")?.value;
  if (!token) return NextResponse.json({ error: "Sign in to find campaign evidence." }, { status: 401 });
  const base = (process.env.KAIRO_API_URL ?? "http://127.0.0.1:4000").replace(/\/$/, "");
  try {
    const response = await fetch(`${base}/api/v1/brands/${encodeURIComponent(brandId)}/manual-draft-sources`, {
      cache: "no-store", headers: { authorization: `Bearer ${token}` },
    });
    if (!response.ok) return NextResponse.json({ error: "Kairo could not load campaign evidence." }, { status: response.status });
    return NextResponse.json(await response.json());
  } catch {
    return NextResponse.json({ error: "Kairo could not load campaign evidence." }, { status: 502 });
  }
}

export async function POST(request: Request) {
  const input = await request.json().catch(() => null) as Record<string, unknown> | null;
  const brandId = typeof input?.brandId === "string" ? input.brandId.trim() : "";
  if (!input || !brandId || brandId.length > 200) return NextResponse.json({ error: "Choose a Brand first." }, { status: 400 });
  const token = (await cookies()).get("kairo_access_token")?.value;
  if (!token) return NextResponse.json({ error: "Sign in to save this draft." }, { status: 401 });
  const base = (process.env.KAIRO_API_URL ?? "http://127.0.0.1:4000").replace(/\/$/, "");
  try {
    const response = await fetch(`${base}/api/v1/brands/${encodeURIComponent(brandId)}/manual-drafts`, {
      method: "POST", cache: "no-store", signal: AbortSignal.timeout(25_000),
      headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
      body: JSON.stringify(input),
    });
    const data = await response.json().catch(() => null);
    if (!response.ok) {
      // Explicit retryable contract (fresh 9133129): a transient
      // workspace/API failure surfaces upstream as 500/502/503/504
      // (workspace lookup throwing while the API wakes has no
      // detail), and the client auto-retries those with the same
      // requestId. Deterministic 4xx (validation, truth gate,
      // conflict) stays non-retryable. Status and detail pass
      // through unchanged — never relabelled.
      // OLD PATH DISABLED 2026-12-20: bare status passthrough,
      // client guessed retryability from 502/503 only.
      const retryable = response.status >= 500 || response.status === 408 || response.status === 429;
      return NextResponse.json({
        error: data?.detail ?? "Kairo could not save this draft.",
        retryable,
        ...(typeof data?.code === "string" ? { code: data.code } : {}),
      }, { status: response.status });
    }
    if (typeof data?.campaignId !== "string" || typeof data?.assetId !== "string") throw new Error();
    return NextResponse.json({
      destination: `/content/${encodeURIComponent(data.campaignId)}/${encodeURIComponent(data.assetId)}?brand=${encodeURIComponent(brandId)}`,
      ...(data.templateMedia ? { templateMedia: data.templateMedia } : {}),
    }, { status: 201 });
  } catch {
    // Timeout/network/unconfirmed shape: the save may have landed;
    // retrying with the same requestId checks the same draft.
    return NextResponse.json({
      error: "Kairo could not confirm the save. Retry to check the same draft.",
      retryable: true,
      code: "save_unconfirmed",
    }, { status: 502 });
  }
}
