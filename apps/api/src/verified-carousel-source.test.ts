import { describe, expect, it } from "vitest";
import { bindVerifiedCarouselSource } from "./verified-carousel-source";

const now = new Date("2026-01-02T00:00:00.000Z");
const binding = { workspaceId: "ws", brandId: "brand", campaignId: "campaign", assetId: "asset",
  contentVersionId: "v1", captionSha256: "a".repeat(64) };
const snapshot = { url: "https://example.test/guide", title: "Test guide", retrievedAt: "2026-01-01T10:00:00.000Z",
  visibleText: "Maintenance guide.\n\nCheck the pressure while the tyres are cold. See the owner’s manual." };
const review = { binding: { ...binding }, sourceUrl: snapshot.url, retrievedAt: snapshot.retrievedAt,
  exactExcerpt: "Check the pressure while the tyres are cold.", supportedClaim: "Check tyre pressure when tyres are cold.",
  reviewedAt: "2026-01-01T11:00:00.000Z", validUntil: "2026-01-06T00:00:00.000Z" };

describe("one exact reviewer-attested carousel source, before database or provider work", () => {
  it("binds a matching excerpt to one claim, preserving a stable same-version retry", () => {
    const first = bindVerifiedCarouselSource(binding, snapshot, review, now);
    const retry = bindVerifiedCarouselSource({ ...binding }, { ...snapshot }, { ...review }, now);
    expect(first).toEqual(retry);
    expect(first.claim).toMatchObject({ verificationState: "supported", evidenceIds: [first.evidence.id] });
    expect(first.proof).toMatchObject({ excerpt: review.exactExcerpt });
    expect(first.proof.digest).toMatch(/^[a-f0-9]{64}$/);
  });
  it.each(Object.keys(binding) as Array<keyof typeof binding>)("refuses a mismatch in %s", key => {
    expect(() => bindVerifiedCarouselSource({ ...binding, [key]: "other" }, snapshot, review, now)).toThrow("different draft version");
  });
  it("refuses a changed canonical source or a source with no witnessed excerpt", () => {
    expect(() => bindVerifiedCarouselSource(binding, { ...snapshot, url: "https://other.invalid/" }, review, now)).toThrow("verified HTTPS source");
    expect(() => bindVerifiedCarouselSource(binding, { ...snapshot, visibleText: "A new page" }, review, now)).toThrow("excerpt is missing");
  });
  it("never extends the reviewer’s expiry or substitutes a newer retrieval", () => {
    expect(() => bindVerifiedCarouselSource(binding, snapshot, review, new Date(review.validUntil))).toThrow("Verify the source again");
    expect(() => bindVerifiedCarouselSource(binding, { ...snapshot, retrievedAt: now.toISOString() }, review, now)).toThrow("Verify the source again");
    expect(() => bindVerifiedCarouselSource(binding, snapshot, { ...review, reviewedAt: "invalid" }, now)).toThrow("Verify the source again");
  });
});
