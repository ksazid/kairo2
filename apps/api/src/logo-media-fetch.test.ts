import { describe, expect, it } from "vitest";
import sharp from "sharp";
import { sharedAssetFetch } from "./template-media";

const fetchOf = (bytes: Buffer, type = "image/png") =>
  (async () => new Response(new Uint8Array(bytes), { headers: { "content-type": type } })) as typeof fetch;

describe("fetch-time logo content gate (QA residual)", () => {
  it("rejects transparent crest named hero.png and flat opaque mark", async () => {
    const crest = await sharp({ create: { width: 800, height: 800, channels: 4, background: { r: 200, g: 0, b: 0, alpha: 0 } } })
      .composite([{ input: Buffer.from(`<svg width="400" height="400"><circle cx="200" cy="200" r="180" fill="#c00"/></svg>`), left: 200, top: 200 }])
      .png().toBuffer();
    expect(await sharedAssetFetch("https://hotel.example/uploads/hero.png", fetchOf(crest))).toBeUndefined();
    const flat = await sharp({ create: { width: 1200, height: 630, channels: 3, background: { r: 20, g: 20, b: 20 } } }).jpeg().toBuffer();
    expect(await sharedAssetFetch("https://hotel.example/uploads/hero.jpg", fetchOf(flat, "image/jpeg"))).toBeUndefined();
  });
  it("accepts photographic noise image", async () => {
    const raw = Buffer.alloc(400 * 300 * 3);
    for (let i = 0; i < raw.length; i++) raw[i] = (i * 37 + (i >> 3)) % 256;
    const photo = await sharp(raw, { raw: { width: 400, height: 300, channels: 3 } }).jpeg().toBuffer();
    const hit = await sharedAssetFetch("https://hotel.example/uploads/harbour-view.jpg", fetchOf(photo, "image/jpeg"));
    expect(hit?.bytes.length).toBeGreaterThan(0);
  });
});
