import { describe, expect, it } from "vitest";
import {
  captionPhrases, EMPTY_REEL_PLAN, manualAttachPackage, normalizeReelPlan,
  REEL_AUDIO_LANES, REEL_TEMPLATES, reelLaneHealth, reelPlanIssues,
} from "./reel-plan";

describe("native Reel plan (P0-1/P0-2)", () => {
  it("offers five licence lanes and five niche templates, none baking chart songs", () => {
    expect(REEL_AUDIO_LANES.map((lane) => lane.id)).toEqual([
      "original", "meta-sound-collection", "manual-trend-attach",
      "trend-format-cleared", "licensed-stock",
    ]);
    expect(REEL_TEMPLATES.map((template) => template.id)).toEqual([
      "offer", "before-after", "testimonial", "menu-product", "myth-bust",
    ]);
    for (const template of REEL_TEMPLATES) {
      expect(template.shotList.length).toBeGreaterThanOrEqual(5);
      expect(template.hook.length).toBeGreaterThan(10);
      expect(template.ctaEndCard.length).toBeGreaterThan(10);
      expect(template.cover.length).toBeGreaterThan(10);
    }
    const manual = REEL_AUDIO_LANES.find((lane) => lane.id === "manual-trend-attach")!;
    expect(manual.bakedIn).toBe(false);
    expect(manual.adsEligible).toBe("no");
  });

  it("tells Instagram-Login accounts to reconnect instead of publishing silent", () => {
    const plan = { ...EMPTY_REEL_PLAN, audioLane: "meta-sound-collection" as const, trackTitle: "Cleared track" };
    expect(reelLaneHealth(plan, "instagram-login").state).toBe("reconnect-facebook");
    expect(reelLaneHealth(plan, "facebook-login").state).toBe("ready");
    expect(reelLaneHealth(plan, undefined).state).toBe("connection-unknown");
    expect(reelPlanIssues(plan, "instagram-login").some((issue) => issue.severity === "blocker")).toBe(true);
    expect(reelPlanIssues(plan, "facebook-login").some((issue) => issue.severity === "blocker")).toBe(false);
  });

  it("blocks licensed stock without a licence ID and manual attach without an audio name", () => {
    const licensed = { ...EMPTY_REEL_PLAN, audioLane: "licensed-stock" as const };
    expect(reelPlanIssues(licensed).some((issue) => issue.severity === "blocker" && /licence ID/.test(issue.message))).toBe(true);
    expect(reelPlanIssues({ ...licensed, licenceId: "LIC-123" }).some((issue) => issue.severity === "blocker")).toBe(false);
    const manual = { ...EMPTY_REEL_PLAN, audioLane: "manual-trend-attach" as const };
    expect(reelPlanIssues(manual).some((issue) => issue.severity === "blocker")).toBe(true);
    expect(reelPlanIssues({ ...manual, trackTitle: "Exact sound name" }).some((issue) => issue.severity === "blocker")).toBe(false);
  });

  it("normalises stored plans defensively and bounds every field", () => {
    const plan = normalizeReelPlan({
      audioLane: "chart-song-download", templateId: "nope", durationSeconds: 999,
      musicVolume: 500, videoVolume: -4, hookText: "x".repeat(500),
      checklist: { footageConsent: true, coverFrameChosen: "yes" },
    });
    expect(plan.audioLane).toBe("original");
    expect(plan.templateId).toBe("");
    expect(plan.durationSeconds).toBe(15);
    expect(plan.musicVolume).toBe(100);
    expect(plan.videoVolume).toBe(0);
    expect(plan.hookText.length).toBe(120);
    expect(plan.checklist.footageConsent).toBe(true);
    expect(plan.checklist.coverFrameChosen).toBe(false);
    expect(normalizeReelPlan(null)).toEqual(EMPTY_REEL_PLAN);
    expect(normalizeReelPlan("junk")).toEqual(EMPTY_REEL_PLAN);
  });

  it("splits overlay captions into 3–5 word phrases without orphans", () => {
    expect(captionPhrases("Look where you want to go on unfamiliar roads")).toEqual([
      "Look where you want to", "go on unfamiliar roads",
    ]);
    expect(captionPhrases("Stop. Check your tyres first. Then ride.")).toEqual([
      "Stop.", "Check your tyres first.", "Then ride.",
    ]);
    expect(captionPhrases("")).toEqual([]);
    for (const phrase of captionPhrases("one two three four five six seven eight nine ten eleven")) {
      expect(phrase.split(" ").length).toBeLessThanOrEqual(7);
    }
  });

  it("builds a manual-attach package with exact audio, volumes and caption", () => {
    const plan = {
      ...EMPTY_REEL_PLAN, audioLane: "manual-trend-attach" as const,
      trackTitle: "Exact sound", trackArtist: "Artist",
      audioLink: "https://www.instagram.com/reels/audio/123/",
      musicVolume: 60, videoVolume: 20,
    };
    const text = manualAttachPackage(plan, "Save this for your next ride.");
    expect(text).toContain("Exact sound — Artist");
    expect(text).toContain("https://www.instagram.com/reels/audio/123/");
    expect(text).toContain("music 60");
    expect(text).toContain("Save this for your next ride.");
    expect(text).not.toMatch(/trending now|viral/i);
  });
});
