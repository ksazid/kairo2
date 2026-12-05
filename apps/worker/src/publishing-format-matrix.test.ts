import { describe, expect, it, vi } from "vitest";
import { automaticPublishingBlock, type PublishingFormat, type PublishingTransport } from "@kairo/contracts";
import { DeterministicPublishingWorker, type PublishingJob } from "./publishing";
import { FacebookPageAdapter, InstagramProfessionalAdapter } from "./publishing-adapters";

const table: Array<[PublishingTransport, PublishingFormat, boolean]> = [
  ["instagram", "text", false], ["instagram", "image", true], ["instagram", "carousel", true], ["instagram", "reel", true], ["instagram", "video", false],
  ["facebook", "text", true], ["facebook", "image", true], ["facebook", "carousel", false], ["facebook", "reel", false], ["facebook", "video", false],
  ["linkedin", "text", false], ["linkedin", "image", false], ["linkedin", "carousel", false], ["linkedin", "reel", false], ["linkedin", "video", false],
  ["manual", "text", false], ["manual", "image", false], ["manual", "carousel", false], ["manual", "reel", false], ["manual", "video", false],
];

describe("production publishing format transport matrix (fixture, not live provider)", () => {
  it.each(table)("%s / %s has automatic transport = %s", async (channel, contentType, supported) => {
    const payloads: Array<{ url: string; method?: string; body?: Record<string, unknown> }> = [];
    let created = 0;
    const mock = vi.fn(async (target: string | URL | Request, init?: RequestInit) => {
      const url = String(target);
      payloads.push({ url, method: init?.method, ...(init?.body ? { body: JSON.parse(String(init.body)) } : {}) });
      if (/\/(?:feed|photos|media_publish)$/.test(url)) return json({ id: "fixture-receipt" });
      if (/\/media$/.test(url)) return json({ id: `container-${++created}` });
      if (/\/container-\d+\?/.test(url)) return json({ status_code: "FINISHED" });
      return json({ permalink: "https://www.instagram.com/p/fixture-receipt/" });
    });
    const secrets = { async resolve() { return "fixture-token"; } };
    const worker = new DeterministicPublishingWorker([
      new InstagramProfessionalAdapter(secrets, "v24.0", mock, { sleep: async () => {} }),
      new InstagramProfessionalAdapter(secrets, "v24.0", mock, { sleep: async () => {} }, "instagram-login"),
      new FacebookPageAdapter(secrets, "v24.0", mock),
    ]);
    const result = await worker.execute(job(channel, contentType));
    expect(Boolean(automaticPublishingBlock(channel, contentType))).toBe(!supported);
    expect(result.status).toBe(supported ? "published" : "manual-required");
    if (!supported) expect(mock).not.toHaveBeenCalled();
    else {
      expect(result).toHaveProperty("externalPostId", "fixture-receipt");
      expect(payloads.filter(x => /\/(?:feed|photos|media_publish)$/.test(x.url))).toHaveLength(1);
      if (contentType === "reel") expect(payloads[0]?.body).toMatchObject({ media_type: "REELS", video_url: "https://media.example.test/reel.mp4" });
      if (contentType === "carousel") {
        expect(payloads.filter(p => p.body?.is_carousel_item === true)).toHaveLength(2);
        expect(payloads.find(p => p.body?.media_type === "CAROUSEL")?.body?.children).toBe("container-1,container-2");
      }
    }
  });
});

function json(value: unknown) { return new Response(JSON.stringify(value), { status: 200 }); }
function job(channel: PublishingTransport, contentType: PublishingFormat): PublishingJob {
  const img = (index: number) => ({ kind: "image" as const, url: `https://media.example.test/image-${index}.jpg` });
  return {
    commandId: "cmd", versionId: "v1", attemptId: "attempt", attemptNumber: 1, leaseOwner: "fixture",
    idempotencyKey: "cmd:v1:123", channel, authMethod: channel === "instagram" ? "instagram-login" : channel === "facebook" ? "facebook-login" : "provider-native",
    accountRef: "123", credentialRef: "vault://fixture", contentType, content: "Fixture caption", mediaUrls: [],
    mediaItems: contentType === "carousel" ? [img(1), img(2)] : contentType === "image" ? [img(1)]
      : contentType === "reel" || contentType === "video" ? [{ kind: "video", url: "https://media.example.test/reel.mp4" }] : [],
  };
}
