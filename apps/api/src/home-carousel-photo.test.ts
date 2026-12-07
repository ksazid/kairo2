import { describe, expect, it, vi } from "vitest";
import { HomeMediaService, type HomeMediaRepository } from "./home-media";
import type { S3PrivateUploadSigner, S3TemporaryObjectSigner } from "./private-object-storage";

const scope = ["account", "brand", "photo", "workspace"] as const;
const objectKey = "workspaces/workspace/brands/brand/media/photo/original";
const reference = {id: "photo", kind: "image", mimeType: "image/png"};
const object = {...reference, workspaceId: "workspace", brandId: "brand", sizeBytes: 3, objectKey};

function fixture(response = new Response(new Uint8Array([11, 22, 33]), { headers: { "content-type": "image/png" } })) {
  const requireAssets = vi.fn().mockResolvedValue([reference]);
  const listReady = vi.fn().mockResolvedValue([object]);
  const sign = vi.fn().mockResolvedValue("https://private-storage.example.com/photo");
  const fetcher = vi.fn<typeof fetch>().mockResolvedValue(response);
  const service = new HomeMediaService({ requireAssets, listReady } as unknown as HomeMediaRepository,
    {} as S3PrivateUploadSigner, { sign } as unknown as S3TemporaryObjectSigner, "private", fetcher);
  return { service, requireAssets, listReady, sign, fetcher };
}

describe("Carousel photo input from private Brand media", () => {
  it("uses only the trusted scoped object and returns bounded image bytes", async () => {
    const f = fixture();
    expect(await f.service.readCarouselPhoto(...scope)).toEqual({ mimeType: "image/png", bytes: new Uint8Array([11, 22, 33]) });
    expect(f.requireAssets).toHaveBeenCalledWith("account", "brand", ["photo"]);
    expect(f.listReady).toHaveBeenCalledWith("account", "brand", ["photo"]);
    expect(f.sign).toHaveBeenCalledWith({ storageProvider: "private", objectKey, expiresInSeconds: 120 });
    expect(f.fetcher).toHaveBeenCalledWith("https://private-storage.example.com/photo", expect.objectContaining({ redirect: "error", signal: expect.any(AbortSignal) }));
  });

  it("does not fetch an invalid or unavailable photo", async () => {
    const f = fixture();
    f.requireAssets.mockResolvedValueOnce([{...reference, kind: "video"}]);
    await expect(f.service.readCarouselPhoto(...scope)).rejects.toThrow("Choose a JPEG");
    f.listReady.mockResolvedValueOnce([]);
    await expect(f.service.readCarouselPhoto(...scope)).rejects.toThrow("unavailable");
    expect(f.sign).not.toHaveBeenCalled();
    expect(f.fetcher).not.toHaveBeenCalled();
  });

  it("rejects differing media types and different actual byte counts", async () => {
    const wrongType = fixture(new Response(new Uint8Array([1, 2, 3]), { headers: { "content-type": "video/mp4" } }));
    const wrongSize = fixture(new Response(new Uint8Array([1, 2, 3, 4]), { headers: { "content-type": "image/png" } }));
    for (const f of [wrongType, wrongSize]) await expect(f.service.readCarouselPhoto(...scope)).rejects.toThrow("could not be read");
  });
});
