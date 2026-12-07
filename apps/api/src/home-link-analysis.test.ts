import { describe, expect, it, vi } from "vitest";
import type { PublicBrandReference } from "@kairo/domain/brand-brain-bootstrap";
import { HomeLinkAnalyzer } from "./home-link-analysis";
import { PublicBrandReferenceHttpReader } from "./public-brand-reference";
import { buildApp } from "./app";
import { MemoryKairoRepository } from "./store";
import { registerHomeLinkAnalysisRoutes } from "./home-link-analysis-routes";
import type { IdentityVerifier } from "./auth";

const car = "https://www.instagram.com/p/photo123/";
const reel = "https://www.instagram.com/reel/reel456/";
const yt = "https://www.youtube.com/watch?v=dQw4w9WgXcQ";
const time = "2026-12-07T08:00:00Z";
const defaultPage: PublicBrandReference = { url: "https://example.com/guide", excerpt: "Compare the light before changing the camera settings.", retrievedAt: time };

describe("Home link analysis", () => {
  it("uses readable public text and cites the actual page it read", async () => {
    const read = vi.fn(async () => defaultPage);
    const result = await new HomeLinkAnalyzer({ read }).analyze("https://example.com/guide");
    expect(read).toHaveBeenCalledOnce();
    expect(result).toMatchObject({
      status: "read", source: { url: defaultPage.url, retrievedAt: time },
      evidence: { kind: "page-text", excerpt: "Compare the light before changing the camera settings." },
      suggestion: { format: "carousel" },
    });
  });

  it("does not mistake a profile or bare Instagram path for content", async () => {
    const read = vi.fn(async () => defaultPage);
    for (const url of ["https://www.instagram.com/p/", "https://www.instagram.com/a-brand/", "https://www.youtube.com/watch"]) {
      expect(await new HomeLinkAnalyzer({ read }).analyze(url)).toMatchObject({ status: "unavailable", message: /direct/ });
    }
    expect(read).not.toHaveBeenCalled();
  });

  it("extracts exact public post metadata without reporting video or visual analysis", async () => {
    const transport = vi.fn(async ({ url }: { url: URL }) => ({
      status: 200, headers: { "content-type": "text/html" },
      body: `<html><head><meta property="og:url" content="${url}"><meta property="og:title" content="DukeMan on Instagram"><meta property="og:description" content="Move away from the busy background before taking the parked bike shot."></head><body>Instagram</body></html>`,
    }));
    const reader = new PublicBrandReferenceHttpReader({ resolveHost: async () => [{ address: "93.184.216.34", family: 4 }], transport, includePublicPageMetadata: true });
    const analyzer = new HomeLinkAnalyzer(reader);
    for (const [url, format] of [[car, "carousel"], [reel, "reel"]]) {
      const result = await analyzer.analyze(url);
      expect(result).toMatchObject({
        status: "read", evidence: { kind: "post-description", excerpt: expect.stringContaining("parked bike shot") },
        suggestion: { format, reason: expect.stringContaining("hasn’t watched") },
      });
    }
  });

  it("labels YouTube title-only results without calling them a video analysis", async () => {
    const read = vi.fn(async () => ({ ...defaultPage, url: yt, publicPageMetadata: { url: yt, title: "A useful example title for this clip" } }));
    expect(await new HomeLinkAnalyzer({ read }).analyze("https://youtu.be/dQw4w9WgXcQ")).toMatchObject({
      status: "read", evidence: { kind: "video-title", excerpt: "A useful example title for this clip" },
    });
  });

  it("returns no suggestion for denied pages, other posts, sign-in pages or missing metadata", async () => {
    for (const value of [
      undefined,
      { ...defaultPage, url: "https://www.instagram.com/accounts/login/" },
      { ...defaultPage, url: car, publicPageMetadata: { url: reel, description: "From another public post entirely." } },
      { ...defaultPage, url: car, publicPageMetadata: { url: car, title: "Log in to Instagram", description: "Sign in to see more here." } },
      { ...defaultPage, url: car },
    ]) {
      const read = vi.fn(async () => { if (!value) throw new Error("Provider refused the request"); return value; });
      const result = await new HomeLinkAnalyzer({ read }).analyze(car);
      expect(result).toMatchObject({ status: "unavailable", message: /couldn’t read this Instagram post/i });
      expect(result).not.toHaveProperty("suggestion");
      expect(JSON.stringify(result)).not.toContain("Provider refused");
    }
  });
});

describe("Home link analysis API", () => {
  it("requires Brand membership and limits repeat analysis before reading", async () => {
    const coreStore = new MemoryKairoRepository();
    const identityVerifier: IdentityVerifier = {
      async verify(value) { return value?.startsWith("Bearer test:") ? { provider: "test", subject: value.slice(12) } : null; },
    };
    const read = vi.fn(async () => defaultPage);
    const app = buildApp({ store: coreStore, identityVerifier });
    let timeMs = 0;
    registerHomeLinkAnalysisRoutes(app, { coreStore, identityVerifier, analyzer: new HomeLinkAnalyzer({ read }), now: () => timeMs });
    const headers = { authorization: "Bearer test:alice" };
    try {
      const setup = await app.inject({ method: "POST", url: "/api/v1/workspaces", headers, payload: { workspaceName: "Studio", brandName: "Brand" } });
      const url = `/api/v1/brands/${setup.json().brand.id}/home-link-analysis`;
      const payload = { url: defaultPage.url };
      expect((await app.inject({ method: "POST", url, payload })).statusCode).toBe(401);
      expect((await app.inject({ method: "POST", url, headers: { authorization: "Bearer test:other" }, payload })).statusCode).toBe(404);
      expect(read).not.toHaveBeenCalled();
      for (let i = 0; i < 8; i++) expect((await app.inject({ method: "POST", url, headers, payload })).statusCode).toBe(200);
      expect((await app.inject({ method: "POST", url, headers, payload })).statusCode).toBe(429);
      expect(read).toHaveBeenCalledTimes(8);
      timeMs = 60_001;
      expect((await app.inject({ method: "POST", url, headers, payload })).statusCode).toBe(200);
    } finally { await app.close(); }
  });
});
