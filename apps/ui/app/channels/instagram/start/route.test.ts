import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const { beginInstagramConnection } = vi.hoisted(() => ({ beginInstagramConnection: vi.fn() }));

vi.mock("../../../../lib/meta-channel-api", () => ({
  beginInstagramConnection,
  safeV2ChannelsHref: (_value: string | null, brandId: string) => `/settings?tab=channels&brand=${brandId}`,
}));

import { GET } from "./route";

describe("Instagram connection start route", () => {
  beforeEach(() => beginInstagramConnection.mockReset());

  it.each([
    ["router prefetch header", { "next-router-prefetch": "1" }, ""],
    ["RSC header", { rsc: "1" }, ""],
    ["RSC query", {}, "&_rsc=abc"],
    ["purpose header", { purpose: "prefetch" }, ""],
    ["sec-purpose header", { "sec-purpose": "prefetch;anonymous-client-ip" }, ""],
  ])("does not start a connection for a %s request", async (_label, headers, query) => {
    const response = await GET(new NextRequest(
      `http://localhost/channels/instagram/start?brand=brand-1${query}`,
      { headers },
    ));

    expect(response.status).toBe(404);
    expect(response.headers.get("set-cookie")).toBeNull();
    expect(beginInstagramConnection).not.toHaveBeenCalled();
  });

  it("starts a connection for an ordinary navigation", async () => {
    beginInstagramConnection.mockResolvedValue({ authorizationUrl: "https://provider.example/authorize" });

    const response = await GET(new NextRequest("http://localhost/channels/instagram/start?brand=brand-1"));

    expect(response.status).toBe(307);
    expect(response.headers.get("location")).toBe("https://provider.example/authorize");
    expect(beginInstagramConnection).toHaveBeenCalledWith("brand-1");
  });
});
