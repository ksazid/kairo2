import { describe, expect, it } from "vitest";
import sharp from "sharp";
import { verifiedBrandPhotoUrls } from "./simple-creation-routes";

/** Fresh 525030c Duke Boutique Hotel: setup previews labelled
 *  abstract logo-mark fragments "Your photo" (HEAD-reachable),
 *  while saved Posts were clean (render fetch content gate).
 *  Preview brand-photo admission must equal saved admission. */
describe("stock-now preview admission = saved admission", () => {
  const fetchMap = (map: Record<string, { bytes: Buffer; type: string }>) =>
    (async (url: string) => {
      const hit = map[String(url)];
      return hit
        ? new Response(new Uint8Array(hit.bytes), { headers: { "content-type": hit.type } })
        : new Response("not found", { status: 404 });
    }) as typeof fetch;

  it("rejects logo-mark fragments, accepts photographic image", async () => {
    // Abstract black mark fragment on transparency (Duke X/>/<).
    const fragment = await sharp({
      create: { width: 800, height: 800, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } },
    }).composite([{
      input: Buffer.from(`<svg width="600" height="600"><path d="M0 0 L600 600 M600 0 L0 600" stroke="#000" stroke-width="60"/></svg>`),
      left: 100, top: 100,
    }]).png().toBuffer();
    // Flat opaque mark artwork (low entropy).
    const flat = await sharp({
      create: { width: 1200, height: 800, channels: 3, background: { r: 12, g: 12, b: 12 } },
    }).jpeg().toBuffer();
    const raw = Buffer.alloc(400 * 300 * 3);
    for (let i = 0; i < raw.length; i++) raw[i] = (i * 37 + (i >> 3)) % 256;
    const photo = await sharp(raw, { raw: { width: 400, height: 300, channels: 3 } }).jpeg().toBuffer();

    const urls = [
      "https://hotel.example/uploads/sea-view-room.jpg",
      "https://hotel.example/uploads/duke-mark-fragment.png",
      "https://hotel.example/uploads/terrace-view.jpg",
    ];
    const verified = await verifiedBrandPhotoUrls(urls, fetchMap({
      [urls[0]!]: { bytes: photo, type: "image/jpeg" },
      [urls[1]!]: { bytes: fragment, type: "image/png" },
      [urls[2]!]: { bytes: flat, type: "image/jpeg" },
    }));
    // Only the photographic image may be labelled "Your photo";
    // fragments/flat marks fall through to labelled sector stock.
    expect(verified).toEqual([urls[0]]);
  });

  it("unreachable brand photo is not verified (stock fallback)", async () => {
    const verified = await verifiedBrandPhotoUrls(
      ["https://hotel.example/uploads/gone.jpg"], fetchMap({}));
    expect(verified).toEqual([]);
  });
});
