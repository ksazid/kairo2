import Fastify from "fastify";
import { describe, expect, it, vi } from "vitest";
import { registerMetaChannelConnectionRoutes } from "./meta-channel-connection-routes";

// Regression: live POST .../refresh-instagram-analysis returned 404 on
// a777884 because route registration was gated on optional direct
// Instagram Login config. This hits the exact production path.
describe("meta channel routes registration", () => {
  it("serves exact refresh-instagram-analysis path (not 404)", async () => {
    const app = Fastify();
    const refresh = vi.fn(async () => ({ status: "updated", importedPosts: 50, analysedPosts: 24 }));
    registerMetaChannelConnectionRoutes(app, {
      coreStore: { resolveAccount: async () => ({ id: "alice" }) } as never,
      identityVerifier: { verify: async () => ({ provider: "oidc", subject: "alice" }) } as never,
      requireOwner: async () => undefined,
      service: { refreshInstagramAnalysis: refresh } as never,
    });
    const res = await app.inject({
      method: "POST",
      url: "/api/v1/brands/brand1/channels/meta/ch1/refresh-instagram-analysis",
      headers: { authorization: "Bearer test" },
    });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toMatchObject({ status: "updated", importedPosts: 50 });
    expect(refresh).toHaveBeenCalledWith("alice", "brand1", "ch1");
    const unauth = await app.inject({
      method: "POST",
      url: "/api/v1/brands/brand1/channels/meta/ch1/refresh-instagram-analysis",
    });
    expect(unauth.statusCode).not.toBe(404);
    await app.close();
  });
});
