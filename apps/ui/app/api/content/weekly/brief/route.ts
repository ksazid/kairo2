import { weeklyRequestAllowed } from "../../../../../lib/weekly-pilot";
import { cookies } from "next/headers";
import { NextResponse } from "next/server";
const noStore = { "cache-control": "private, no-store" };
const isKey = (v: unknown): v is string => typeof v === "string" && /^[a-z0-9._-]{1,200}$/i.test(v);

async function handle(request: Request, method: "GET" | "POST") {
  if (process.env.KAIRO_WEEKLY_INSTAGRAM_PREVIEW !== "1") return NextResponse.json({ error: "Preview unavailable." }, { status: 404 });
  const token = (await cookies()).get("kairo_access_token")?.value;
  if (!token) return NextResponse.json({ error: "Sign in to prepare a weekly brief." }, { status: 401 });
  const q = new URL(request.url).searchParams;
  const brand = q.get("brand"), weekOf = q.get("week");
  const input = method === "POST" ? await request.json().catch(() => null) as { channelAccountId?: unknown; timeZone?: unknown } | null : null;
  if (!isKey(brand) || !weekOf || !/^\d{4}-\d{2}-\d{2}$/.test(weekOf) ||
    (method === "POST" && (!isKey(input?.channelAccountId) || typeof input?.timeZone !== "string" || input.timeZone.length > 200))) {
    return NextResponse.json({ error: "Choose an Instagram account, a week and a time zone." }, { status: 400, headers: noStore });
  }
  if (!weeklyRequestAllowed(brand, weekOf)) return NextResponse.json({ error: "Preview unavailable." }, { status: 404, headers: noStore });
  const base = (process.env.KAIRO_API_URL ?? "http://127.0.0.1:4000").replace(/\/$/, "");
  try {
    const response = await fetch(`${base}/api/v1/brands/${encodeURIComponent(brand)}/weekly-instagram-briefs${method === "GET" ? `/${encodeURIComponent(weekOf)}` : ""}`, {
      cache: "no-store", method,
      headers: { authorization: `Bearer ${token}`, ...(method === "POST" ? { "content-type": "application/json" } : {}) },
      ...(method === "POST" ? { body: JSON.stringify({ weekOf, channelAccountId: input!.channelAccountId, timeZone: input!.timeZone }) } : {}),
      signal: AbortSignal.timeout(10_000),
    });
    if (method === "GET" && response.status === 404) return NextResponse.json(null, { headers: noStore });
    if (response.status === 401) return NextResponse.json({ error: "Sign in to prepare a weekly brief." }, { status: 401, headers: noStore });
    if (response.status === 400 || response.status === 409) {
      return NextResponse.json({ error: "Check the account and time zone, or open the brief already saved for this week." }, { status: response.status, headers: noStore });
    }
    if (!response.ok) throw new Error("unavailable");
    return NextResponse.json(await response.json(), { status: response.status, headers: noStore });
  } catch {
    return NextResponse.json({ error: "Couldn’t open the weekly brief. Refresh before trying again." }, { status: 503, headers: noStore });
  }
}
export function GET(request: Request) { return handle(request, "GET"); }
export function POST(request: Request) { return handle(request, "POST"); }
