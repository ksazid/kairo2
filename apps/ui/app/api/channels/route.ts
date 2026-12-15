import { NextResponse } from "next/server";
import { disconnectChannel, MetaConnectionError } from "../../../lib/meta-channel-api";
export async function POST(request: Request) {
  const body = await request.json().catch(() => null) as Record<string, unknown> | null;
  const brandId = typeof body?.brandId === "string" ? body.brandId.trim() : "";
  const channelAccountId = typeof body?.channelAccountId === "string" ? body.channelAccountId.trim() : "";
  if (body?.action !== "disconnect" || !brandId || !channelAccountId)
    return NextResponse.json({ error: "Brand and channel are required." }, { status: 400 });
  try { await disconnectChannel(brandId, channelAccountId); return NextResponse.json({ ok: true }); }
  catch (e) {
    const status = e instanceof MetaConnectionError ? e.status : 502;
    return NextResponse.json({ error: e instanceof Error ? e.message : "Could not disconnect." }, { status });
  }
}
