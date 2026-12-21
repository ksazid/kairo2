import { describe, expect, it } from "vitest";
import type { ExternalIdentity } from "@kairo/contracts";
import { buildApp } from "./app";
import { MemoryKairoRepository } from "./store";
import { registerGuidedBrandBrainRoutes } from "./guided-brand-brain-routes";

const identityVerifier = {
  async verify(value?: string): Promise<ExternalIdentity | null> {
    return value?.startsWith("Bearer ") ? { provider: "test", subject: value.slice(7) } : null;
  },
};
const headers = { authorization: "Bearer source-owner" };

describe("Brand source intake", () => {
  it("deduplicates within a Brand, handles unreachable sources and analyzes only an enabled stored URL", async () => {
    const store = new MemoryKairoRepository();
    const app = buildApp({ store, identityVerifier });
    const read: string[] = [];
    registerGuidedBrandBrainRoutes(app, { store, identityVerifier, referenceReader: {
      async read(url) {
        read.push(url);
        if (url.includes("/unavailable")) throw new Error("Unreachable fixture");
        return { url: "https://example.com/canonical", title: "Test Brand",
          excerpt: "An independent studio offers practical tutorials and workflow advice for busy software teams.",
          retrievedAt: "2026-12-04T20:00:00Z" };
      },
    } });
    try {
      const owned = async (label: string) => {
        const created = await app.inject({ method: "POST", url: "/api/v1/workspaces", headers, payload: { workspaceName: label, brandName: label, publicSourceUrl: "https://example.com/main" } });
        expect(created.statusCode).toBe(201);
        return `/api/v1/brands/${created.json().brand.id}`;
      };
      const a = await owned("One Brand");
      const b = await owned("Other Brand");
      const add = (brand: string, url: string) => app.inject({ method: "POST", url: brand + "/sources", headers, payload: { type: "website", url } });
      const analyze = (brand: string, id: string) => app.inject({ method: "POST", url: brand + "/brain/bootstrap", headers, payload: { publicReferenceSourceId: id } });
      const added = await add(a, "https://EXAMPLE.com:443/extra#heading");
      expect(added.statusCode).toBe(201);
      expect(added.json().sourceUrl).toBe("https://example.com/extra");
      const id: string = added.json().id;
      expect((await add(a, "https://example.com/extra")).statusCode).toBe(409);
      expect((await add(b, "https://example.com/extra")).statusCode).toBe(201);
      expect((await add(a, "ftp://example.com/unsupported")).statusCode).toBe(400);
      expect((await analyze(b, id)).statusCode).toBe(400);
      expect(read).toEqual([]);

      const paused = await app.inject({ method: "POST", url: a + `/sources/${id}/disable`, headers });
      expect(paused.json().status).toBe("disabled");
      expect((await add(a, "https://example.com/extra#part")).statusCode).toBe(409);
      expect((await analyze(a, id)).statusCode).toBe(400);
      expect(read).toEqual([]);

      const enabled = await app.inject({ method: "POST", url: a + `/sources/${id}/enable`, headers });
      expect(enabled.json().status).toBe("active");
      expect(read).toEqual([]);
      const confirmed = await app.inject({ method: "PUT", url: a + "/brain/identity.description", headers, payload: { section: "identity", value: "Owner-approved Brand description" } });
      expect(confirmed.statusCode).toBe(200);
      const analyzed = await analyze(a, id);
      expect(analyzed.statusCode).toBe(200);
      expect(analyzed.json().sourceIds).toEqual([id]);
      expect(analyzed.json().brain).toEqual(expect.arrayContaining([expect.objectContaining({
        fieldKey: "identity.description", state: "confirmed", value: "Owner-approved Brand description",
      })]));
      expect(read).toEqual(["https://example.com/extra"]);
      const sourceList = await app.inject({ url: a + "/sources", headers });
      expect(sourceList.json().filter((source: { sourceUrl?: string }) => source.sourceUrl?.includes("canonical"))).toEqual([]);

      const unreachable = await add(a, "https://example.com/unavailable");
      expect(unreachable.statusCode).toBe(201);
      const failed = await analyze(a, unreachable.json().id);
      expect(failed.statusCode).toBe(200);
      // Blocked scoped analyze falls through to Places/identity
      // Suggested proposals with explicit unavailable/retry state —
      // never a silent orphan (permanent regression).
      expect(failed.json()).toMatchObject({ analysis: "unavailable", analysisRetry: true, sourceIds: [] });
      expect(failed.json().analysisMessage).toMatch(/could not read/i);
      expect(read).toEqual(["https://example.com/extra", "https://example.com/unavailable"]);
    } finally { await app.close(); }
  });
});
