import { describe, expect, it } from "vitest";
import {
  InstagramMetricCollector,
  instagramMetricTransformation,
} from "./instagram-insights";
import type { MetricCollectionJob } from "./performance";

const job: MetricCollectionJob = {
  id: "metrics-1",
  workspaceId: "ws-1",
  brandId: "brand-1",
  publishedPostId: "post-1",
  provider: "instagram",
  accountRef: "111",
  externalPostId: "media-123",
  credentialRef: "cred-1",
  attempt: 1,
};

describe("VS-17 Instagram Insights", () => {
  it("collects supported media insights without exposing the credential", async () => {
    const requested: Array<{ url: string; auth: string | null }> = [];
    const collector = new InstagramMetricCollector(
      {
        async resolve(ref) {
          expect(ref).toBe("cred-1");
          return "super-secret-page-token";
        },
      },
      "v99.0",
      async (input, init) => {
        const url = String(input);
        requested.push({
          url,
          auth: new Headers(init?.headers).get("authorization"),
        });
        const metric = new URL(url).searchParams.get("metric");
        if (!metric)
          return new Response(
            JSON.stringify({ like_count: 80, comments_count: 12 }),
            { status: 200, headers: { "content-type": "application/json" } },
          );
        const values: Record<string, number> = {
          impressions: 1500,
          reach: 900,
          likes: 80,
          comments: 12,
          shares: 9,
          saved: 24,
          views: 1300,
        };
        return new Response(
          JSON.stringify({
            data: [
              {
                name: metric,
                values: [{ value: metric === "plays" ? 1200 : values[metric] }],
              },
            ],
          }),
          {
            status: 200,
            headers: {
              "content-type": "application/json",
              "x-fb-request-id": "req-1",
            },
          },
        );
      },
    );
    const result = await collector.collect(job);
    expect(result.status).toBe("collected");
    if (result.status !== "collected") return;
    expect(result.raw).toMatchObject({
      impressions: 1500,
      reach: 900,
      likes: 80,
      comments: 12,
      shares: 9,
      saved: 24,
      views: 1300,
    });
    expect(result.providerRequestId).toBe("req-1");
    expect(requested).toHaveLength(7);
    expect(
      requested.every((x) => x.auth === "Bearer super-secret-page-token"),
    ).toBe(true);
    expect(JSON.stringify(result)).not.toContain("super-secret-page-token");
    expect(JSON.stringify(requested.map((x) => x.url))).not.toContain(
      "super-secret-page-token",
    );
    expect(instagramMetricTransformation.supported.saves).toBe("saved");
    expect(instagramMetricTransformation.supported.videoViews).toBe("views");
  });

  it.each([400, 401, 403])("recognizes explicit token rejection on HTTP %s", async (status) => {
    const collector = new InstagramMetricCollector(
      { async resolve() { return "private-fixture-token"; } },
      "v99.0",
      async () => new Response(JSON.stringify({
        error: { code: 190, error_subcode: 463, message: "Invalid OAuth access token" },
      }), { status }),
    );
    await expect(collector.collect(job)).resolves.toEqual({
      status: "unavailable",
      reason: "permission-required",
      credentialRejected: true,
    });
  });

  it.each([
    { status: 401, body: {} },
    { status: 403, body: { error: { code: 200, type: "OAuthException" } } },
    { status: 400, body: { error: { code: 190, is_transient: true } } },
  ])("does not infer token rejection from an ambiguous HTTP $status", async ({ status, body }) => {
    const collector = new InstagramMetricCollector(
      { async resolve() { return "token"; } },
      "v99.0",
      async () => new Response(JSON.stringify(body), { status }),
    );
    await expect(collector.collect(job)).resolves.toEqual({
      status: "unavailable",
      reason: "permission-required",
    });
  });

  it("does not treat a failed vault lookup as a provider rejection", async () => {
    const collector = new InstagramMetricCollector(
      { async resolve() { throw new Error("Vault unavailable"); } },
      "v99.0",
      async () => { throw new Error("Unexpected provider call"); },
    );
    await expect(collector.collect(job)).resolves.toEqual({
      status: "unavailable",
      reason: "permission-required",
    });
  });

  it("maps Graph permission errors returned as HTTP 400 to permission-required", async () => {
    const collector = new InstagramMetricCollector(
      {
        async resolve() {
          return "token";
        },
      },
      "v99.0",
      async () =>
        new Response(
          JSON.stringify({
            error: {
              code: 10,
              message: "Application does not have permission",
            },
          }),
          { status: 400 },
        ),
    );
    await expect(collector.collect(job)).resolves.toEqual({
      status: "unavailable",
      reason: "permission-required",
    });
  });

  it("uses graph.instagram.com for Instagram Login credentials", async () => {
    const urls: string[] = [];
    const collector = new InstagramMetricCollector(
      {
        async resolve() {
          return "token";
        },
      },
      "v99.0",
      async (input) => {
        urls.push(String(input));
        const metric = new URL(String(input)).searchParams.get("metric");
        return new Response(
          JSON.stringify(
            metric
              ? { data: [{ name: metric, values: [{ value: 1 }] }] }
              : { like_count: 1, comments_count: 1 },
          ),
          { status: 200 },
        );
      },
    );
    expect(
      (await collector.collect({ ...job, authMethod: "instagram-login" }))
        .status,
    ).toBe("collected");
    expect(
      urls.every((url) => url.startsWith("https://graph.instagram.com/")),
    ).toBe(true);
  });

  it("keeps measured reach and engagement when an independent optional counter fails", async () => {
    const collector = new InstagramMetricCollector({ async resolve() { return "token"; } }, "v99.0", async (input) => {
      const metric = new URL(String(input)).searchParams.get("metric");
      if (metric === "reach") return Response.json({ data: [{ name: "reach", values: [{ value: 17 }] }] });
      if (metric) return Response.json({ error: { code: 100, error_subcode: 5, message: "Unsupported get request." } }, { status: 400 });
      return Response.json({ like_count: 2, comments_count: 0 });
    });
    expect(await collector.collect(job)).toMatchObject({
      status: "collected", raw: { reach: 17, likes: 2, comments: 0 },
    });
  });

  it("keeps a safe stage/code when no numeric evidence comes back, without storing provider text", async () => {
    const collector = new InstagramMetricCollector({ async resolve() { return "token"; } }, "v99.0", async (input) => {
      const metric = new URL(String(input)).searchParams.get("metric");
      if (metric === "reach") return Response.json({ error: { code: 100, error_subcode: 5, message: "Sensitive provider detail" } }, { status: 400 });
      return Response.json({});
    });
    expect(await collector.collect(job)).toEqual({ status: "failed", failureCode: "meta-reach-http-400-code-100-subcode-5" });
  });

  it("retries rate limits and ignores only provider-declared unsupported metric errors", async () => {
    let mode: "unsupported" | "rate" = "unsupported";
    const collector = new InstagramMetricCollector(
      {
        async resolve() {
          return "token";
        },
      },
      "v99.0",
      async (input) => {
        if (mode === "rate")
          return new Response("{}", {
            status: 429,
            headers: { "retry-after": "17" },
          });
        const metric = new URL(String(input)).searchParams.get("metric")!;
        if (metric === "views")
          return new Response(
            JSON.stringify({
              error: { code: 100, type: "OAuthException", message: "metric is not supported" },
            }),
            { status: 400 },
          );
        return new Response(
          JSON.stringify({ data: [{ name: metric, values: [{ value: 1 }] }] }),
          { status: 200 },
        );
      },
    );
    const partial = await collector.collect(job);
    expect(partial.status).toBe("collected");
    if (partial.status === "collected") expect(partial.raw).toMatchObject({ reach: 1, views: 1 });
    mode = "rate";
    await expect(collector.collect(job)).resolves.toEqual({
      status: "retry",
      failureCode: "provider-429",
      retryAfterSeconds: 17,
    });
  });
});
