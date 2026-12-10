import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const { beginMetaConnection } = vi.hoisted(() => ({ beginMetaConnection: vi.fn() }));

vi.mock("../../../../../lib/meta-channel-api", () => ({
  beginMetaConnection,
  safeV2ChannelsHref: (_value: string | null, brandId: string) => `/settings?tab=channels&brand=${brandId}`,
}));

import { GET } from "./route";

describe("Meta connection start route", () => {
  beforeEach(() => beginMetaConnection.mockReset());

  it("does not start a connection for a router prefetch request", async () => {
    const response = await GET(
      new NextRequest("http://localhost/channels/meta/instagram/start?brand=brand-1", {
        headers: { "next-router-prefetch": "1", rsc: "1" },
      }),
      { params: Promise.resolve({ mode: "instagram" }) },
    );

    expect(response.status).toBe(404);
    expect(response.headers.get("set-cookie")).toBeNull();
    expect(beginMetaConnection).not.toHaveBeenCalled();
  });

  it("starts a connection for an ordinary navigation", async () => {
    beginMetaConnection.mockResolvedValue({ authorizationUrl: "https://provider.example/authorize" });

    const response = await GET(
      new NextRequest("http://localhost/channels/meta/instagram/start?brand=brand-1"),
      { params: Promise.resolve({ mode: "instagram" }) },
    );

    expect(response.status).toBe(307);
    expect(response.headers.get("location")).toBe("https://provider.example/authorize");
    expect(beginMetaConnection).toHaveBeenCalledWith("brand-1", "instagram");
  });
});
