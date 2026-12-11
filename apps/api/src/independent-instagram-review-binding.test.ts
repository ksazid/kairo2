import { describe, expect, it } from "vitest";
import { independentInstagramReviewFingerprint as fingerprint, type InstagramReviewSubject } from "./independent-instagram-review-binding";

const image: InstagramReviewSubject = {
  workspaceId: "workspace", brandId: "brand", campaignId: "campaign", assetId: "asset",
  versionId: "version", brandContextVersion: "brand@1", caption: "Leave room for a detour.",
  reviewContextSha256: "c".repeat(64), format: "image", media: { immutableVersionId: "media@1", kind: "image", sha256: "a".repeat(64) },
};

describe("independent Instagram review identity", () => {
  it("is deterministic and accepts verified image or video bytes matching the format", () => {
    expect(fingerprint(image)).toMatch(/^[a-f0-9]{64}$/);
    expect(fingerprint(structuredClone(image))).toBe(fingerprint(image));
    const reel = { ...image, format: "reel" as const, media: { ...image.media, kind: "video" as const } };
    expect(fingerprint(reel)).toMatch(/^[a-f0-9]{64}$/);
    expect(fingerprint(reel)).not.toBe(fingerprint(image));
  });
  it.each(["workspaceId", "brandId", "campaignId", "assetId", "versionId", "brandContextVersion", "caption"] as const)(
    "invalidates the binding when %s changes", (field) => {
      expect(fingerprint({ ...image, [field]: image[field] + " " })).not.toBe(fingerprint(image));
    },
  );
  it("does not bind an unverified, wrong-format or missing media reference", () => {
    expect(fingerprint({ ...image, media: { ...image.media, sha256: "" } })).toBeNull();
    expect(fingerprint({ ...image, media: { ...image.media, kind: "video" } })).toBeNull();
    expect(fingerprint({ ...image, media: { ...image.media, immutableVersionId: " " } })).toBeNull();
  });
  it("invalidates a changed source or rubric snapshot and rejects an unverified one", () => {
    expect(fingerprint({ ...image, reviewContextSha256: "d".repeat(64) })).not.toBe(fingerprint(image));
    expect(fingerprint({ ...image, reviewContextSha256: "" })).toBeNull();
  });
  it("invalidates the same caption when actual media bytes or the media version change", () => {
    expect(fingerprint({ ...image, media: { ...image.media, sha256: "b".repeat(64) } })).not.toBe(fingerprint(image));
    expect(fingerprint({ ...image, media: { ...image.media, immutableVersionId: "media@2" } })).not.toBe(fingerprint(image));
  });
});
