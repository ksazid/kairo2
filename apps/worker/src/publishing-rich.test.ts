import { describe, expect, it, vi } from "vitest";
import type { PublishingJob } from "./publishing";
import { InstagramProfessionalAdapter } from "./publishing-adapters";

const secrets = { async resolve() { return "secret-token"; } };

function job(overrides: Partial<PublishingJob> = {}): PublishingJob {
  return {
    commandId: "cmd",
    versionId: "v1",
    attemptId: "attempt-1",
    attemptNumber: 1,
    leaseOwner: "worker",
    idempotencyKey: "cmd:v1:123",
    channel: "instagram",
    accountRef: "123",
    credentialRef: "vault://ig",
    contentType: "reel",
    content: "Evidence-led caption",
    mediaUrls: [],
    mediaItems: [{ kind: "video", url: "https://cdn.example.com/reel.mp4" }],
    options: { instagram: { shareToFeed: true } },
    ...overrides,
  };
}

function imageJob(): PublishingJob {
  return job({
    contentType: "image",
    mediaItems: [{ kind: "image", url: "https://cdn.example.com/image.jpg" }],
    options: {},
  });
}

function json(value: unknown, status = 200) {
  return new Response(JSON.stringify(value), { status, headers: { "content-type": "application/json" } });
}

function providerError(status: number, error: Record<string, unknown> = {}, retryAfter?: string) {
  const headers = new Headers({ "content-type": "application/json" });
  if (retryAfter !== undefined) headers.set("retry-after", retryAfter);
  return new Response(JSON.stringify({ error }), { status, headers });
}

describe("VS-15 Instagram Reel publishing", () => {
  it("creates a Reel, waits for FINISHED, then publishes it", async () => {
    const calls: Array<{ url: string; init?: RequestInit }> = [];
    let statusChecks = 0;
    const adapter = new InstagramProfessionalAdapter(secrets, "v24.0", async (input, init) => {
      const url = String(input); calls.push({ url, init });
      if (url.endsWith("/123/media")) return json({ id: "container-r" });
      if (url.includes("/container-r?")) return json({ status_code: ++statusChecks === 1 ? "IN_PROGRESS" : "FINISHED" });
      if (url.endsWith("/123/media_publish")) return json({ id: "media-r" });
      throw new Error(`unexpected ${url}`);
    }, { maxChecks: 3, intervalMs: 0, sleep: async () => undefined });

    expect(adapter.supports(job())).toBe(true);
    const result = await adapter.publish(job());
    expect(result).toEqual({ status: "published", externalPostId: "media-r", providerCorrelationId: "container-r" });

    const createBody = JSON.parse(String(calls[0]?.init?.body));
    expect(createBody).toEqual({ media_type: "REELS", video_url: "https://cdn.example.com/reel.mp4", caption: "Evidence-led caption", share_to_feed: true });
    expect(calls.filter((call) => call.url.includes("/container-r?")).length).toBe(2);
  });

  it("sends only caption text from reelPlan JSON, never internal JSON", async () => {
    const bodies: unknown[] = [];
    const adapter = new InstagramProfessionalAdapter(secrets, "v24.0", async (input, init) => {
      const url = String(input);
      if (url.endsWith("/123/media")) { bodies.push(JSON.parse(String(init?.body))); return json({ id: "container-json" }); }
      if (url.includes("/container-json?")) return json({ status_code: "FINISHED" });
      if (url.endsWith("/123/media_publish")) return json({ id: "media-json" });
      throw new Error(`unexpected ${url}`);
    }, { maxChecks: 1, intervalMs: 0, sleep: async () => undefined });
    const content = JSON.stringify({ caption: "Somewhere by the water.", altText: "Waterfront", reelPlan: { hookText: "Somewhere", audioLane: "original" } });
    expect(adapter.supports(job({ content }))).toBe(true);
    expect((await adapter.publish(job({ content }))).status).toBe("published");
    expect(bodies[0]).toMatchObject({ caption: "Somewhere by the water." });
    expect(JSON.stringify(bodies[0])).not.toContain("reelPlan");
  });
  it("refuses TEST DRAFT captions without calling Meta", async () => {
    let calls = 0;
    const adapter = new InstagramProfessionalAdapter(secrets, "v24.0", async () => { calls += 1; return json({ id: "x" }); });
    const content = JSON.stringify({ caption: "TEST DRAFT — do not publish yet.\n\nSomewhere by the water.", reelPlan: {} });
    expect(adapter.supports(job({ content }))).toBe(false);
    expect(await adapter.publish(job({ content }))).toEqual({ status: "failed", failureCode: "caption-not-publishable", retryable: false });
    expect(calls).toBe(0);
  });
  it("fails safely on provider processing ERROR and retains the container correlation", async () => {
    const adapter = new InstagramProfessionalAdapter(secrets, "v24.0", async (input) => {
      const url = String(input);
      if (url.endsWith("/123/media")) return json({ id: "container-error" });
      if (url.includes("/container-error?")) return json({ status_code: "ERROR", status: "Processing failed" });
      throw new Error("publish must not be called");
    }, { maxChecks: 2, intervalMs: 0, sleep: async () => undefined });

    expect(await adapter.publish(job())).toEqual({
      status: "failed",
      failureCode: "provider-media-processing-error",
      retryable: false,
      providerCorrelationId: "container-error",
    });
  });

  it("bounds readiness polling without claiming the Reel was published", async () => {
    let checks = 0;
    const adapter = new InstagramProfessionalAdapter(secrets, "v24.0", async (input) => {
      const url = String(input);
      if (url.endsWith("/123/media")) return json({ id: "container-slow" });
      if (url.includes("/container-slow?")) { checks += 1; return json({ status_code: "IN_PROGRESS" }); }
      throw new Error("publish must not be called");
    }, { maxChecks: 2, intervalMs: 0, sleep: async () => undefined });

    const result = await adapter.publish(job());
    expect(checks).toBe(2);
    expect(result).toEqual({ status: "failed", failureCode: "provider-media-processing-pending", retryable: true, providerCorrelationId: "container-slow", retryAfterSeconds: 60 });
  });
  it("resumes the same container and publishes with its receipt, without creating again", async () => {
    const calls: string[] = [];
    const adapter = new InstagramProfessionalAdapter(secrets, "v24.0", async (input, init) => {
      const url = String(input); calls.push(url);
      if (url.includes("/345?fields=")) return json({ status_code: "FINISHED" });
      if (url.endsWith("/123/media_publish")) {
        expect(JSON.parse(String(init?.body))).toEqual({ creation_id: "345" });
        return json({ id: "final123" });
      }
      if (url.endsWith("/final123?fields=permalink")) return json({ permalink: "https://www.instagram.com/reel/Validated/" });
      throw new Error("Must not create a replacement container");
    });
    expect(await adapter.publish(job({ reelProcessingContainerId: "345" }))).toEqual({
      status: "published", externalPostId: "final123", providerCorrelationId: "345", publishedUrl: "https://www.instagram.com/reel/Validated/",
    });
    expect(calls).toHaveLength(3);
  });

  it.each(["PUBLISHED", "EXPIRED", "UNEXPECTED"])("never writes to Meta for resumed container state %s", async state => {
    const calls: string[] = [];
    const adapter = new InstagramProfessionalAdapter(secrets, "v24.0", async (input) => {
      calls.push(String(input)); return json({ status_code: state });
    });
    const result = await adapter.publish(job({ reelProcessingContainerId: "345" }));
    expect(result.status).toBe(state === "EXPIRED" ? "failed" : "unknown");
    expect(calls).toHaveLength(1);
    expect(calls[0]).toContain("/345?fields=");
  });

  it("does not automatically repeat an ambiguous final write", async () => {
    const calls: string[] = [];
    const adapter = new InstagramProfessionalAdapter(secrets, "v24.0", async (input) => {
      const url = String(input); calls.push(url);
      return url.includes("/345?fields=") ? json({ status_code: "FINISHED" }) : json({}, 500);
    });
    expect(await adapter.publish(job({ reelProcessingContainerId: "345" }))).toEqual({
      status: "unknown", providerCorrelationId: "345", failureCode: "instagram-reel-publish-unconfirmed",
    });
    expect(calls).toHaveLength(2);
  });

});

describe("VS-15 Instagram image carousel publishing", () => {
  it("creates child image containers, a CAROUSEL parent, then publishes the parent", async () => {
    const bodies: unknown[] = [];
    let createCount = 0;
    const adapter = new InstagramProfessionalAdapter(secrets, "v24.0", async (input, init) => {
      const url = String(input);
      if (url.endsWith("/123/media")) {
        bodies.push(JSON.parse(String(init?.body)));
        createCount += 1;
        if (createCount === 1) return json({ id: "child-1" });
        if (createCount === 2) return json({ id: "child-2" });
        return json({ id: "parent-1" });
      }
      if (url.endsWith("/parent-1?fields=status_code")) return json({ status_code: "FINISHED" });
      if (url.endsWith("/123/media_publish")) return json({ id: "carousel-media" });
      throw new Error(`unexpected ${url}`);
    });

    const carousel = job({
      contentType: "carousel",
      mediaItems: [
        { kind: "image", url: "https://cdn.example.com/1.jpg" },
        { kind: "image", url: "https://cdn.example.com/2.jpg" },
      ],
      options: {},
    });
    expect(adapter.supports(carousel)).toBe(true);
    expect(await adapter.publish(carousel)).toEqual({ status: "published", externalPostId: "carousel-media", providerCorrelationId: "parent-1" });
    expect(bodies).toEqual([
      { image_url: "https://cdn.example.com/1.jpg", is_carousel_item: true },
      { image_url: "https://cdn.example.com/2.jpg", is_carousel_item: true },
      { media_type: "CAROUSEL", children: "child-1,child-2", caption: "Evidence-led caption" },
    ]);
  });

  it.each([false, true])("keeps the carousel and link budgets distinct when the carousel expires: %s", async expires => {
    const shared = new AbortController();
    const lookupDeadline = new AbortController();
    const timeout = vi.spyOn(AbortSignal, "timeout").mockImplementation(ms =>
      ms === 75_000 ? shared.signal : lookupDeadline.signal);
    try {
      let children = 0, permalinkReads = 0;
      let lookupSignal: AbortSignal | undefined;
      let lookupMethod: string | undefined;
      const adapter = new InstagramProfessionalAdapter(secrets, "v24.0", async (input, init) => {
        const url = String(input);
        if (url.endsWith("/carousel?fields=permalink")) {
          permalinkReads += 1;
          lookupSignal = init?.signal ?? undefined;
          lookupMethod = init?.method;
          if (expires) {
            shared.abort();
            lookupSignal?.throwIfAborted();
          }
          return json({ permalink: "https://www.instagram.com/p/Fixture/" });
        }
        expect(init?.signal).toBe(shared.signal);
        if (url.endsWith("/parent?fields=status_code")) return json({ status_code: "FINISHED" });
        if (url.endsWith("/123/media_publish")) return json({ id: "carousel" });
        const body = JSON.parse(String(init?.body));
        if (body.is_carousel_item) return json({ id: "child-" + ++children });
        return json({ id: "parent" });
      }, { carouselBudgetMs: 75_000 });
      const result = await adapter.publish(job({ contentType: "carousel", mediaItems: [
        { kind: "image", url: "https://cdn.example.com/1.jpg" },
        { kind: "image", url: "https://cdn.example.com/2.jpg" },
        { kind: "image", url: "https://cdn.example.com/3.jpg" },
      ] }));
      expect(timeout.mock.calls).toEqual([[75_000], [1_500]]);
      expect(permalinkReads).toBe(1);
      expect(lookupMethod).toBe("GET");
      expect(lookupSignal).toBeInstanceOf(AbortSignal);
      expect(lookupSignal).not.toBe(shared.signal);
      expect(lookupSignal).not.toBe(lookupDeadline.signal);
      expect(lookupSignal?.aborted).toBe(expires);
      expect(lookupDeadline.signal.aborted).toBe(false);
      if (!expires) {
        lookupDeadline.abort();
        expect(lookupSignal?.aborted).toBe(true);
        expect(shared.signal.aborted).toBe(false);
      }
      expect(result).toEqual({ status: "published", externalPostId: "carousel", providerCorrelationId: "parent",
        ...(!expires ? { publishedUrl: "https://www.instagram.com/p/Fixture/" } : {}) });
    } finally { timeout.mockRestore(); }
  });

  it("does not create a parent when a child container fails", async () => {
    let calls = 0;
    const adapter = new InstagramProfessionalAdapter(secrets, "v24.0", async () => {
      calls += 1;
      if (calls === 1) return json({ id: "child-1" });
      return new Response("bad", { status: 500 });
    });

    const result = await adapter.publish(job({
      contentType: "carousel",
      mediaItems: [
        { kind: "image", url: "https://cdn.example.com/1.jpg" },
        { kind: "image", url: "https://cdn.example.com/2.jpg" },
      ],
      options: {},
    }));
    expect(calls).toBe(2);
    expect(result).toMatchObject({ status: "failed", failureCode: "instagram-carousel-child-http-500", retryable: true });
  });

  it.each([
    { target: "readiness pending", final: false, code: "instagram-carousel-processing-pending", status: "failed" },
    { target: "lost publish response", final: true, code: "instagram-carousel-publish-unconfirmed", status: "unknown" },
    { target: "publish server error", final: true, code: "instagram-carousel-publish-http-503-meta-2-2", status: "unknown" },
    { target: "definitive rejection", final: true, code: "instagram-carousel-publish-http-400-meta-100-777", status: "failed" },
  ])("separates retryable prep from ambiguous final writes: $target", async ({ target, final, code, status }) => {
    let calls = 0, writes = 0, checks = 0;
    const adapter = new InstagramProfessionalAdapter(secrets, "v24.0", async (input) => {
      const url = String(input);
      if (url.endsWith("/123/media")) return json({ id: ++calls < 3 ? `child-${calls}` : "parent" });
      if (url.endsWith("/parent?fields=status_code")) {
        checks++;
        return json({ status_code: final ? "FINISHED" : "IN_PROGRESS" });
      }
      if (url.endsWith("/123/media_publish")) {
        writes++;
        if (target === "lost publish response") throw new Error("transport lost");
        if (target === "publish server error") return providerError(503, { code: 2, error_subcode: 2, message: "private-token and signed URL" });
        return providerError(400, { code: 100, error_subcode: 777, message: "private-token and signed URL" });
      }
      throw new Error("unexpected request");
    }, { maxChecks: 2, intervalMs: 0, sleep: async () => undefined });
    const result = await adapter.publish(job({ contentType: "carousel", mediaItems: [
      { kind: "image", url: "https://cdn.example.com/1.jpg" }, { kind: "image", url: "https://cdn.example.com/2.jpg" },
    ] }));
    expect(result).toMatchObject({ status, failureCode: code, providerCorrelationId: "parent" });
    if (result.status === "failed") expect(result.retryable).toBe(!final);
    expect(JSON.stringify(result)).not.toContain("private-token");
    expect(checks).toBe(final ? 1 : 2);
    expect(writes).toBe(final ? 1 : 0);
  });

  it("rejects private media before an outbound request", () => {
    const adapter = new InstagramProfessionalAdapter(secrets, "v24.0");
    expect(adapter.supports(job({ mediaItems: [{ kind: "video", url: "https://127.0.0.1/private.mp4" }] }))).toBe(false);
  });
});

describe("VS-62 Instagram retry pacing hints", () => {
  it("derives a bounded rate-limit hint for 429 without Retry-After and does not retry internally", async () => {
    let calls = 0;
    const adapter = new InstagramProfessionalAdapter(secrets, "v24.0", async () => {
      calls += 1;
      return providerError(429, { message: "Too many requests" });
    });

    expect(await adapter.publish(imageJob())).toEqual({
      status: "failed",
      failureCode: "provider-http-429",
      retryable: true,
      retryAfterSeconds: 60,
    });
    expect(calls).toBe(1);
  });

  it("derives a bounded transient hint for 5xx without Retry-After", async () => {
    const adapter = new InstagramProfessionalAdapter(secrets, "v24.0", async () => providerError(503, { message: "Unavailable" }));
    expect(await adapter.publish(imageJob())).toEqual({
      status: "failed",
      failureCode: "provider-http-503",
      retryable: true,
      retryAfterSeconds: 30,
    });
  });

  it("recognizes Meta rate-limit codes even when the HTTP status is 4xx", async () => {
    const adapter = new InstagramProfessionalAdapter(secrets, "v24.0", async () => providerError(400, { code: 4, message: "Application request limit reached" }));
    expect(await adapter.publish(imageJob())).toEqual({
      status: "failed",
      failureCode: "provider-http-400-meta-4",
      retryable: true,
      retryAfterSeconds: 60,
    });
  });

  it("recognizes an explicit Meta transient envelope", async () => {
    const adapter = new InstagramProfessionalAdapter(secrets, "v24.0", async () => providerError(400, { code: 2, is_transient: true }));
    expect(await adapter.publish(imageJob())).toEqual({
      status: "failed",
      failureCode: "provider-http-400-meta-2",
      retryable: true,
      retryAfterSeconds: 30,
    });
  });

  it("keeps a valid provider Retry-After value authoritative over fallback timing", async () => {
    const adapter = new InstagramProfessionalAdapter(secrets, "v24.0", async () => providerError(429, { code: 4 }, "7"));
    expect(await adapter.publish(imageJob())).toEqual({
      status: "failed",
      failureCode: "provider-http-429-meta-4",
      retryable: true,
      retryAfterSeconds: 7,
    });
  });

  it("does not invent retry pacing for a non-transient authentication failure", async () => {
    const adapter = new InstagramProfessionalAdapter(secrets, "v24.0", async () => providerError(400, { code: 190, message: "Invalid OAuth access token" }));
    expect(await adapter.publish(imageJob())).toEqual({
      status: "failed",
      failureCode: "provider-http-400-meta-190",
      retryable: false,
    });
  });
});
