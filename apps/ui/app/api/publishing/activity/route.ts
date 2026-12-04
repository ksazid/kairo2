import { NextResponse } from "next/server";
import { getContentData } from "../../../../lib/api";
import { toContentItems } from "../../../../lib/content";
import { publishingActivity } from "../../../../lib/publishing-activity";

const privateResponse = { "Cache-Control": "private, no-store" };

export async function GET(request: Request) {
  const brand = new URL(request.url).searchParams.get("brand");
  if (!brand) return NextResponse.json({ error: "Select a Brand." }, { status: 400, headers: privateResponse });
  try {
    const data = await getContentData(brand);
    if (!data.authenticated || data.brandId !== brand) {
      return NextResponse.json({ error: "Publishing updates unavailable." }, { status: 403, headers: privateResponse });
    }
    if (!data.publishingActivityAvailable) return NextResponse.json({ error: "Publishing updates unavailable." }, { status: 503, headers: privateResponse });
    const items = toContentItems(data.details, data.reviews, data.commands);
    return NextResponse.json({ activity: publishingActivity(items, brand) }, { headers: privateResponse });
  } catch {
    return NextResponse.json({ error: "Publishing updates unavailable." }, { status: 503, headers: privateResponse });
  }
}
