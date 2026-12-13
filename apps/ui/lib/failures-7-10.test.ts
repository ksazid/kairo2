import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { presentCampaignCopy, splitCampaignTitle } from "./ai-presentation";
import { roiSeedFromContent } from "./insights";
import { initialPublishingZones, isFutureWallSlot, nextFutureWallSlot } from "./publishing-time";

const read = (path: string) => readFileSync(new URL(path, import.meta.url), "utf8");

describe("failure 7: calendar", () => {
  it("next default slot is always future, on the hour, in the chosen zone", () => {
    // 15:30 Malta: the old 10:00 default was already past.
    const slot = nextFutureWallSlot("Europe/Malta", Date.parse("2026-12-13T14:30:00Z"));
    expect(slot).toEqual({ date: "2026-12-13", time: "17:00" });
    expect(isFutureWallSlot("2026-12-13", "10:00", "Europe/Malta", Date.parse("2026-12-13T14:30:00Z"))).toBe(false);
    expect(isFutureWallSlot(slot.date, slot.time, "Europe/Malta", Date.parse("2026-12-13T14:30:00Z"))).toBe(true);
    // Late evening rolls to the next day instead of a past time.
    expect(nextFutureWallSlot("UTC", Date.parse("2026-12-13T23:30:00Z")))
      .toEqual({ date: "2026-12-14", time: "01:00" });
  });
  it("time-zone selector has deterministic starter options and is not disabled while loading", () => {
    expect(initialPublishingZones).toContain("Europe/Malta");
    const client = read("../app/calendar/calendar-client.tsx");
    expect(client).toContain("initialPublishingZones");
    expect(client).not.toMatch(/Publishing time zone"[^>]*disabled=\{pending \|\| zoneSource/);
    // Schedule dialog only offers approved/schedulable drafts.
    expect(client).toContain("calendarCanSchedule(item))}");
    expect(client).toContain("unapproved drafts cannot be scheduled");
  });
  it("mobile week fits the screen so Sunday is not clipped", () => {
    const css = read("../app/ui.css");
    const mobile = css.slice(css.lastIndexOf("@media (max-width: 620px)"));
    expect(mobile).toContain(".calendar-week { min-width: 0; width: 100%; }");
    expect(mobile).toContain("repeat(7, minmax(0, 1fr))");
  });
});

describe("failure 8: insights", () => {
  it("drafts in review count as reviewed", () => {
    const seed = roiSeedFromContent([
      { status: "draft" }, { status: "in-review" }, { status: "in-review" }, { status: "approved" },
    ] as never);
    expect(seed.draftsReviewed).toBe(3);
    expect(seed.draftsApproved).toBe(1);
  });
});

describe("failure 9: campaigns and content", () => {
  it("splits concatenated campaign title + description", () => {
    expect(splitCampaignTitle("Weekend Biryani Push\nDrive weekend orders with the family platter offer"))
      .toEqual({ title: "Weekend Biryani Push", description: "Drive weekend orders with the family platter offer" });
    expect(splitCampaignTitle("Weekend Biryani PushDrive weekend orders", "Drive weekend orders"))
      .toEqual({ title: "Weekend Biryani Push", description: "Drive weekend orders" });
    const copy = presentCampaignCopy({
      name: "Weekend Biryani Push: Drive weekend orders with the family platter offer for Birkirkara families",
      objective: "",
    });
    expect(copy.name).toBe("Weekend Biryani Push");
    expect(copy.objective).toContain("Drive weekend orders");
    // Ordinary titles are untouched.
    expect(splitCampaignTitle("Malta Summer Rental Guide").title).toBe("Malta Summer Rental Guide");
  });
  it("Create + Template Studio at top in create mode", () => {
    const client = read("../app/content/content-client.tsx");
    expect(client.indexOf('Create Post')).toBeLessThan(client.indexOf('id="content-list"')); expect(client).toContain('createFormat ? <TemplatePicker');
  });
});

describe("failure 10: notifications", () => {
  it("activity rows without an icon span the full panel width", () => {
    const css = read("../app/ui.css");
    expect(css).toContain(".notifications-panel article:not(:has(> svg)) { grid-template-columns: minmax(0, 1fr); }");
  });
});
