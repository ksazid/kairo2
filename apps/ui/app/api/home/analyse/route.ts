import { cookies } from "next/headers";
import { NextResponse } from "next/server";

const apiBase = (process.env.KAIRO_API_URL ?? "http://127.0.0.1:4000").replace(/\/$/, "");

export async function POST(request: Request) {
  const token = (await cookies()).get("kairo_access_token")?.value;
  if (!token) return NextResponse.json({ error: "Sign in to analyse a link." }, { status: 401 });
  const body = await request.json().catch(() => null) as { brandId?: unknown; url?: unknown } | null;
  const brandId = typeof body?.brandId === "string" ? body.brandId.trim() : "";
  const url = typeof body?.url === "string" ? body.url.trim() : "";
  if (!brandId || brandId.length > 200 || !url || url.length > 2000) {
    return NextResponse.json({ error: "Choose a Brand and enter a public link up to 2,000 characters." }, { status: 400 });
  }
  try {
    const response = await fetch(`${apiBase}/api/v1/brands/${encodeURIComponent(brandId)}/home-link-analysis`, {
      method: "POST",
      cache: "no-store",
      headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
      body: JSON.stringify({ url }),
      signal: AbortSignal.timeout(17_000),
    });
    if (response.status === 401) return NextResponse.json({ error: "Sign in again to analyse a link." }, { status: 401 });
    if (response.status === 404) return NextResponse.json({ error: "Kairo couldn't analyse this link for the selected Brand." }, { status: 404 });
    if (response.status === 429) return NextResponse.json({ error: "Link analysis is busy. Wait a minute and try again." }, { status: 429 });
    if (response.status === 400) return NextResponse.json({ error: "Use a public http(s) link without credentials." }, { status: 400 });
    const data = await response.json().catch(() => null);
    if (!response.ok || (data?.status !== "read" && data?.status !== "unavailable")) throw new Error("unavailable");
    return NextResponse.json(data, { headers: { "cache-control": "no-store" } });
  } catch {
    return NextResponse.json({ error: "Kairo couldn’t complete the link check. Try again in a moment." }, { status: 503 });
  }
}
