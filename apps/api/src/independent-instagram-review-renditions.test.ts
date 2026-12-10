import { createHash } from "node:crypto";
import { describe, expect, it, vi } from "vitest";
import { S3ReviewedInstagramRenditions } from "./private-object-storage";

const config = { endpoint: "https://objects.example.test", region: "auto", bucket: "kairo-test",
  accessKeyId: "test-key", secretAccessKey: "test-secret", provider: "s3-private" };
const bytes = Buffer.from("fixture image");
const input = { workspaceId: "ws", brandId: "duke", contentType: "image/jpeg" as const,
  sha256: createHash("sha256").update(bytes).digest("hex"), sizeBytes: bytes.length, bytes };
const image = (data = bytes) => new Response(data, { headers: { "content-type": "image/jpeg" } });
const path = (value: string | URL | Request) => new URL(String(value)).pathname;

describe("server-owned Instagram review renditions", () => {
  it.each([200, 412])("uses a signed create-only PUT and verifies the returned bytes after HTTP %s", async status => {
    const fake = vi.fn<typeof fetch>().mockResolvedValueOnce(new Response(null, { status })).mockResolvedValueOnce(image()).mockResolvedValueOnce(image());
    const store = new S3ReviewedInstagramRenditions(config, { fetch: fake });
    await store.stage(input);
    const url = await store.verifiedUrl(input, 900);
    const [put, check, delivery] = fake.mock.calls;
    expect(put?.[1]?.method).toBe("PUT");
    const headers = new Headers(put?.[1]?.headers);
    expect(headers.get("if-none-match")).toBe("*");
    expect(headers.get("authorization")).toContain("SignedHeaders=content-type;host;if-none-match;");
    expect(path(put![0])).toBe(path(check![0]));
    expect(path(url)).toBe(path(delivery![0]));
    expect(path(url)).toBe(path(put![0]));
  });

  it("rejects a conflicting existing object or failed delivery read without overwriting", async () => {
    const fake = vi.fn<typeof fetch>().mockResolvedValueOnce(new Response(null, { status: 412 }))
      .mockResolvedValueOnce(image(Buffer.from("Fixture image"))).mockResolvedValueOnce(new Response(null, { status: 404 }));
    const store = new S3ReviewedInstagramRenditions(config, { fetch: fake });
    await expect(store.stage(input)).rejects.toThrow("not verified");
    await expect(store.verifiedUrl(input, 900)).rejects.toThrow("not verified");
    expect(fake.mock.calls.filter(([, req]) => req?.method === "PUT")).toHaveLength(1);
  });

  it("isolates object keys by workspace and brand and blocks changed bytes before storage", async () => {
    const fake = vi.fn<typeof fetch>().mockImplementation(async () => image());
    const store = new S3ReviewedInstagramRenditions(config, { fetch: fake });
    await expect(store.stage({ ...input, bytes: Buffer.from("Fixture image") })).rejects.toThrow("recorded bytes");
    expect(fake).not.toHaveBeenCalled();
    const urls = await Promise.all([
      store.verifiedUrl(input, 900), store.verifiedUrl({ ...input, brandId: "other" }, 900),
      store.verifiedUrl({ ...input, workspaceId: "other" }, 900),
    ]);
    expect(new Set(urls.map(path)).size).toBe(3);
  });
});
