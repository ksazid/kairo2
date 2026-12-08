import { weeklyRequestAllowed } from "../../../../lib/weekly-pilot";
import { cookies } from "next/headers";
import { NextResponse } from "next/server";

const noStore = { "cache-control": "private, no-store" };
const safeKey = (value: string | null) => Boolean(value && /^[a-z0-9._-]{1,200}$/i.test(value));
const safeWeek = (value: string | null) => Boolean(value && /^\d{4}-\d{2}-\d{2}$/.test(value));

async function handle(request: Request, action: "read" | "retry" | "retry-slides") {
  if (process.env.KAIRO_WEEKLY_INSTAGRAM_PREVIEW !== "1") return NextResponse.json({ error: "Preview unavailable." }, { status: 404 });
  const token = (await cookies()).get("kairo_access_token")?.value;
  if (!token) return NextResponse.json({ error: "Sign in to see your weekly review." }, { status: 401 });
  const q = new URL(request.url).searchParams;
  const brand = q.get("brand"), week = q.get("week"), item = q.get("item");
  const version = q.get("version");
  if (!(brand && week && safeKey(brand) && safeWeek(week)) || (action !== "read" && !safeKey(item)) || (action === "retry-slides" && !safeKey(version))) {
    return NextResponse.json({ error: "Choose a Brand and a valid week." }, { status: 400 });
  }
  if (!weeklyRequestAllowed(brand, week)) return NextResponse.json({ error: "Preview unavailable." }, { status: 404, headers: noStore });
  const base = (process.env.KAIRO_API_URL ?? "http://127.0.0.1:4000").replace(/\/$/, "");
  const path = `/api/v1/brands/${encodeURIComponent(brand)}/weekly-instagram-batches/${encodeURIComponent(week)}`;
  try {
    const response = await fetch(`${base}${path}${action === "read" ? "/progress" : `/items/${encodeURIComponent(item!)}/${action === "retry-slides" ? "render" : "prepare"}`}`, {
      cache: "no-store",
      method: action === "read" ? "GET" : "POST",
      headers: { authorization: `Bearer ${token}`, ...(action !== "read" ? { "content-type": "application/json" } : {}) },
      ...(action !== "read" ? { body: JSON.stringify(action === "retry" ? { retry: true } : { expectedContentVersionId: version }) } : {}),
      signal: AbortSignal.timeout(10_000),
    });
    if (response.status === 401) return NextResponse.json({ error: "Sign in to see your weekly review." }, { status: 401, headers: noStore });
    if (response.status === 404) return NextResponse.json({ error: "There’s no weekly plan to show for this Brand and week." }, { status: 404, headers: noStore });
    if (!response.ok) throw new Error("Weekly review unavailable");
    return NextResponse.json(await response.json(), { headers: noStore });
  } catch {
    return NextResponse.json({ error: "Couldn’t load the weekly review. Try again." }, { status: 503, headers: noStore });
  }
}

export function GET(request: Request) { return handle(request, "read"); }
export function POST(request: Request) { return handle(request, new URL(request.url).searchParams.has("version") ? "retry-slides" : "retry"); }
