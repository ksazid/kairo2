import { describe, expect, it } from "vitest";
import { reviewInstagramEditorial } from "./instagram-editorial-review";

describe("advisory Instagram review", () => {
  it.each(["👩‍🔧", "क्‍ष", "e\u0301", "🇲🇹"])("keeps a full grapheme at the preview boundary: %s", (cluster) => {
    const prefix = "A".repeat(124);
    expect(reviewInstagramEditorial(prefix + cluster + "Z", { format: "image" }))
      .toMatchObject({ preview: prefix + cluster, truncated: true });
  });
  it("preserves multilingual text and line breaks verbatim", () => {
    const original = "ملِك\n#माल्टा #أخبار #café #Malta";
    expect(reviewInstagramEditorial(original, { format: "image" }))
      .toEqual({ preview: original, truncated: false, hints: [] });
  });
  it("flags a long opener, but not a long caption whose useful opening fits", () => {
    expect(reviewInstagramEditorial("A".repeat(126), { format: "image" }).hints).toEqual([
      expect.objectContaining({ code: "opener-wraps" }),
    ]);
    expect(reviewInstagramEditorial("Same parked Duke, two angles.\n" + "A".repeat(126), { format: "image" }).hints).toEqual([]);
  });
  it("finds repeated multilingual hashtags without rewriting the caption", () => {
    const caption = "Ride notes #माल्टा #أخبار #café #Malta #Cafe\u0301 #माल्टा";
    const result = reviewInstagramEditorial(caption, { format: "image" });
    expect(result.preview).toBe(caption);
    expect(result.hints.map(hint => hint.code)).toEqual(["hashtag-repeated"]);
  });
  it("suggests one primary action when different asks are present", () => {
    expect(reviewInstagramEditorial("Save this, share it and follow for more.", { format: "carousel" }).hints.map(hint => hint.code))
      .toEqual(["multiple-actions"]);
    expect(reviewInstagramEditorial("Save this for your next ride.", { format: "image" }).hints).toEqual([]);
  });
  it("checks duplicate slide copy without treating repeated headlines alone as duplication", () => {
    const media = { format: "carousel", slides: [
      { headline: "Duke", body: "Same bike" }, { headline: "Duke", body: "Side light" },
      { headline: "DUKE ", body: "Same   bike" },
    ] } as const;
    expect(reviewInstagramEditorial("Compare the light.", media).hints)
      .toEqual([expect.objectContaining({ code: "slide-copy-repeated", slideNumbers: [1, 3] })]);
  });
  it("distinguishes known missing carousel slides from unavailable slide metadata", () => {
    expect(reviewInstagramEditorial("One slide", { format: "carousel", slides: [{ headline: "Only slide" }] }).hints[0]?.code)
      .toBe("slides-incomplete");
    expect(reviewInstagramEditorial("No metadata", { format: "carousel" }).hints).toEqual([]);
  });
  it("checks one image and known empty alt text separately", () => {
    expect(reviewInstagramEditorial("Caption", { format: "image", hasImage: false }).hints[0]?.code).toBe("image-missing");
    expect(reviewInstagramEditorial("Caption", { format: "image", hasImage: true, altText: "" }).hints[0]?.code).toBe("alt-text-empty");
    expect(reviewInstagramEditorial("Caption", { format: "image", hasImage: true }).hints).toEqual([]);
  });
  it("checks a Reel opening, known speech captions, and the video independently", () => {
    expect(reviewInstagramEditorial("Caption", { format: "reel", hasVideo: false, planned: {
      opening: " ", containsSpeech: true, hasCaptions: false,
    } }).hints.map(({ code }) => code)).toEqual(["video-missing", "reel-opening-empty", "speech-captions-missing"]);
  });
  it("does not warn about speech captions when speech or captions are unknown, or there is no speech", () => {
    for (const planned of [{ containsSpeech: true }, { containsSpeech: false, hasCaptions: false }, { hasCaptions: false }]) {
      expect(reviewInstagramEditorial("Caption", { format: "reel", planned }).hints).toEqual([]);
    }
  });
  it("does not assign factual or publishing readiness, even to a false claim", () => {
    const result = reviewInstagramEditorial("A Duke 390 does 300 km/h.", { format: "image" });
    expect(Object.keys(result)).toEqual(["preview", "truncated", "hints"]);
  });
});
