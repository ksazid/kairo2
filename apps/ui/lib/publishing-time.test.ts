import { describe, expect, it } from "vitest";
import { itemsForDay, rangeLabel, weekDays, type CalendarItem } from "./calendar";
import {
  fromWallTime, normalizePublishingZone, publishingTimeError, zonedCalendarDate, zonedWallTime,
} from "./publishing-time";

describe("Publishing time", () => {
  it("uses the chosen zone's actual civil day across the new year", () => {
    const now = "2026-12-31T23:15:00Z";
    const anchor = zonedCalendarDate(now, "Europe/Malta");
    expect(anchor.toISOString()).toBe("2027-01-01T00:00:00.000Z");
    expect(weekDays(anchor)[0]?.toISOString()).toBe("2026-12-28T00:00:00.000Z");
    expect(rangeLabel(anchor, "month")).toBe("January 2027");
    expect(zonedCalendarDate(now, "America/Los_Angeles").toISOString()).toBe("2026-12-31T00:00:00.000Z");
  });
  it("groups a midnight UTC-crossing date into its local day", () => {
    const row = { id: "midnight", scheduledAt: "2026-12-31T23:20:00Z" } as CalendarItem;
    expect(itemsForDay([row], new Date("2027-01-01T00:00:00Z"), "Europe/Malta")).toEqual([row]);
    expect(itemsForDay([row], new Date("2026-12-31T00:00:00Z"), "Europe/Malta")).toEqual([]);
  });
  it.each([
    ["2026-12-04T00:15", "Europe/Malta", "2026-12-03T23:15:00.000Z"],
    ["2026-06-02T23:55", "Europe/Malta", "2026-06-02T21:55:00.000Z"],
    ["2026-12-04T00:15", "Asia/Kathmandu", "2026-12-03T18:30:00.000Z"],
    ["2026-12-04T23:55", "America/Los_Angeles", "2026-12-05T07:55:00.000Z"],
  ])("converts %s in %s to UTC only once", (wall, zone, iso) => {
    expect(fromWallTime(wall, zone)).toEqual({ status: "ok", iso });
    expect(zonedWallTime(iso, zone)).toBe(wall);
  });
  it("rejects nonexistent and ambiguous Malta local times without guessing", () => {
    expect(fromWallTime("2026-03-29T02:30", "Europe/Malta")).toEqual({ status: "gap" });
    expect(fromWallTime("2026-10-25T02:30", "Europe/Malta")).toEqual({ status: "fold" });
    expect(publishingTimeError({ status: "fold" })).toContain("switch to UTC");
    expect(zonedWallTime("2026-10-25T00:30:00Z", "Europe/Malta")).toBe("2026-10-25T02:30");
    expect(zonedWallTime("2026-10-25T01:30:00Z", "Europe/Malta")).toBe("2026-10-25T02:30");
  });
  it("rejects malformed, impossible and past times", () => {
    expect(fromWallTime("2026-02-30T12:15", "UTC")).toEqual({ status: "invalid" });
    expect(fromWallTime("2026-12-04T24:00", "UTC")).toEqual({ status: "invalid" });
    expect(fromWallTime("2026-12-04T00:00", "My/Local")).toEqual({ status: "invalid" });
    expect(normalizePublishingZone("Europe/Malta")).toBe("Europe/Malta");
    expect(publishingTimeError({status:"ok",iso:"2026-12-04T00:00:00Z"}, Date.parse("2026-12-05"))).toContain("future");
  });
});
