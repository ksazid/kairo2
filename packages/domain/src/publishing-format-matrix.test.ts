import { describe, expect, it, vi } from "vitest";
import { publishingCapabilityFor, publishingTypeForFormat, type PublishingFormat, type PublishingTransport } from "@kairo/contracts";
import type { KairoRepository } from "./index";
import type { CampaignRepository } from "./campaign-service";
import type { ReviewRepository } from "./review-service";
import type { PublishCommand } from "./publishing";
import { PublishingService, type PublishingRepository } from "./publishing-service";

const stamp = "2026-12-01T10:00:00.000Z";
const future = "2026-12-01T10:40:00.000Z";
const rows: Array<[PublishingTransport, PublishingFormat, boolean]> = [
  ["instagram", "image", true], ["instagram", "carousel", true], ["instagram", "reel", true], ["instagram", "video", false], ["instagram", "text", false],
  ["facebook", "image", true], ["facebook", "carousel", false], ["facebook", "reel", false], ["facebook", "video", false], ["facebook", "text", true],
  ["linkedin", "image", false], ["linkedin", "carousel", false], ["linkedin", "reel", false], ["linkedin", "video", false], ["linkedin", "text", false],
  ["manual", "image", false], ["manual", "carousel", false], ["manual", "reel", false],
];

describe("production publishing preflight (no network)", () => {
  it.each(rows.flatMap(row => [undefined, future].map(when => [...row, when] as const)))("%s / %s / supported=%s / scheduledFor=%s", async (channel,type,supported,scheduledFor) => {
    const {service, saveCommand, media} = harness(channel,type);
    const input = { channelAccountId:"account", contentType:type, mediaItems:media, scheduledFor, expectedVersion:1 };
    const outcome = service.schedule("member","brand","campaign","asset",input);
    if (!supported) {
      await expect(outcome).rejects.toThrow(/not this format|not enabled|manual use/);
      expect(saveCommand).not.toHaveBeenCalled();
    } else {
      await expect(outcome).resolves.toMatchObject({ contentType:type, status:"scheduled", scheduledFor:scheduledFor ?? stamp, createdAt:stamp });
      expect(saveCommand).toHaveBeenCalledTimes(1);
    }
  });

  it("uses explicit Reel capability and rejects a request that downgrades an approved Reel to generic video", async () => {
    expect(publishingTypeForFormat("Instagram Reel")).toBe("reel");
    expect(publishingTypeForFormat("video")).toBe("video");
    expect(publishingTypeForFormat("something arbitrary")).toBeUndefined();
    const {service, saveCommand, media} = harness("instagram", "reel");
    await expect(service.schedule("member","brand","campaign","asset",{channelAccountId:"account",contentType:"video",mediaItems:media})).rejects.toThrow(/exact format/);
    expect(saveCommand).not.toHaveBeenCalled();
  });

  it("rejects known formats when the worker or the account permission is unavailable", async () => {
    for (const [worker, caps, expected] of [[false, true, /unavailable right now/], [true, false, /does not allow/]] as const) {
      const {service, saveCommand, media} = harness("instagram", "reel", worker, caps);
      await expect(service.schedule("member","brand","campaign","asset",{channelAccountId:"account",contentType:"reel",mediaItems:media})).rejects.toThrow(expected);
      expect(saveCommand).not.toHaveBeenCalled();
    }
  });
});

function harness(channel: PublishingTransport, type: PublishingFormat, enabled = true, caps = true) {
  const scope = { workspaceId: "workspace", brandId: "brand", campaignId: "campaign", assetId: "asset" };
  const approval = { ...scope, id:"approval", versionId:"version", version:1, destination:{ channel, accountRef:"123" } };
  const account = { ...scope, id:"account", channel, accountRef:"123", status:"connected", capabilities:caps?[publishingCapabilityFor(type)]:[] };
  const campaigns = { getCampaign: async () => ({ assets: [{ asset: { id:"asset", format:type, channel, currentVersion:1 }, versions: [{ id:"version", version:1, libraryAssetRefs: type==="image" ? [{kind:"image",libraryAssetId:"lib",previewRef:"https://media.example.test/one.jpg",mimeType:"image/jpeg"}] : type==="reel"||type==="video" ? [{kind:"video",libraryAssetId:"lib",previewRef:"https://media.example.test/reel.mp4",mimeType:"video/mp4"}] : [] }] }] }) } as unknown as CampaignRepository;
  const reviews = { getApprovalForDestination: async () => approval } as unknown as ReviewRepository;
  const saveCommand = vi.fn(async (_: string, value: PublishCommand) => value);
  const publishing = {
    getChannelAccount: async () => account, getCommandByApproval: async () => null, saveCommand,
    getRenderedMediaApproval: async () => ({ ...scope, id:"render", contentVersionId:"version", assetVersionId:"render-version", mediaFingerprint:"a".repeat(64), approvedAt:stamp }),
  } as unknown as PublishingRepository;
  const service = new PublishingService({} as KairoRepository, campaigns, reviews, publishing, () => new Date(stamp), enabled);
  const image = { kind:"image" as const, url:"https://media.example.test/one.jpg" };
  const video = { kind:"video" as const, url:"https://media.example.test/reel.mp4" };
  return {service,saveCommand,media:type === "image" ? [image] : type === "reel" || type === "video" ? [video] : []};
}
