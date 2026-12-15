import { NextResponse } from "next/server";
import { disconnectChannel, MetaConnectionError, refreshInstagramAnalysis } from "../../../lib/meta-channel-api";
export async function POST(request: Request) {
  const body = await request.json().catch(() => null) as Record<string, unknown> | null;
  const brandId = typeof body?.brandId === "string" ? body.brandId.trim() : "";
  const channelAccountId = typeof body?.channelAccountId === "string" ? body.channelAccountId.trim() : "";
  if (!brandId || !channelAccountId || (body?.action !== "disconnect" && body?.action !== "refresh-instagram-analysis"))
    return NextResponse.json({ error: "Brand and channel are required." }, { status: 400 });
  try {
    if (body.action === "refresh-instagram-analysis")
      return NextResponse.json(await refreshInstagramAnalysis(brandId, channelAccountId));
    await disconnectChannel(brandId, channelAccountId);
    return NextResponse.json({ ok: true });
  } catch (e) {
    const status = e instanceof MetaConnectionError ? e.status : 502;
    return NextResponse.json({ error: e instanceof Error ? e.message : "Channel action failed." }, { status });
  }
}
