import { describe, expect, it } from "vitest";
import { candidateMismatchWarning, instagramConnectionStatus, instagramHandleFromUrl } from "./instagram-connection-status";
describe("instagram connection status single source", () => {
  it("parses handle, rejects post links", () => {
    expect(instagramHandleFromUrl("https://www.instagram.com/lush_life_living")).toBe("lush_life_living");
    expect(instagramHandleFromUrl("https://www.instagram.com/reel/abc/")).toBeUndefined();
  });
  it("wrong account warning (Lush link, DukeMan connected)", () => {
    const s = instagramConnectionStatus({
      brandLink: "https://www.instagram.com/lush_life_living",
      channels: [{ id: "1", channel: "instagram", displayName: "@_dukeman390", status: "connected" }],
    });
    expect(s.state).toBe("connected"); expect(s.mismatch).toBe(true);
    expect(s.warning).toMatch(/Wrong account connected.*lush_life_living.*_dukeman390/);
    expect(s.label).toBe("Connected as @_dukeman390");
  });
  it("link only is not connected; matching handle no warning", () => {
    expect(instagramConnectionStatus({ brandLink: "https://instagram.com/lush_life_living" }).label)
      .toMatch(/Link added.*not connected/);
    const ok = instagramConnectionStatus({ brandLink: "https://instagram.com/lush_life_living",
      channels: [{ id: "1", channel: "instagram", username: "lush_life_living", status: "connected" }] });
    expect(ok.mismatch).toBe(false); expect(ok.warning).toBeUndefined();
  });
  it("candidate warning", () => {
    expect(candidateMismatchWarning("_dukeman390", "lush_life_living")).toMatch(/not @lush_life_living/);
    expect(candidateMismatchWarning("lush_life_living", "lush_life_living")).toBeUndefined();
  });
});
