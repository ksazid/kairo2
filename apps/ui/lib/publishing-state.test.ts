import { describe, expect, it } from "vitest";
import type { PublishCommandView } from "./api";
import { calendarCanSchedule, calendarPublishingActivity, toCalendarItems } from "./calendar";
import { contentFallback } from "./content";
import { publishingActivity } from "./publishing-activity";
import { activePublishNotice, choosePublishCommand, providerFailureExplanation, publishingState, publishingStatusLabel, reconcilePublishCommand } from "./publishing-state";

const createdAt = "2026-12-04T10:00:00Z";
const command: PublishCommandView = {
  id: "command-1", assetId: "asset-1", versionId: "version-2", status: "scheduled", createdAt, scheduledFor: createdAt, attemptCount: 0,
};

describe("canonical publishing state", () => {
  it("uses the stored immediate marker without relabeling scheduled jobs when the clock passes", () => {
    expect(publishingState(command)).toBe("pending");
    expect(publishingState({ ...command, scheduledFor: "2026-12-04T09:00:00Z" })).toBe("scheduled");
    expect(publishingStatusLabel({ ...command, status: "dispatching" })).toBe("Publishing");
  });

  it("keeps an exact confirmed receipt and ignores wrong assets and older versions", () => {
    const failed = { ...command, status: "failed", createdAt: "2026-12-04T11:00:00Z" } as const;
    const published = { ...command, status: "published" } as const;
    expect(choosePublishCommand([failed, { ...published, assetId: "wrong" }, { ...published, versionId: "version-1" }], "asset-1", "version-2")).toBe(failed);
    expect(choosePublishCommand([failed, published], "asset-1", "version-2")).toBe(published);
    expect(choosePublishCommand([published], "asset-1", undefined)).toBeUndefined();
  });

  it("expires transient publishing notices for final, unknown, or different receipts", () => {
    const notice = { commandId: "command-1", versionId: "version-2", message: "Queued" };
    expect(activePublishNotice(notice, command)).toBe(notice);
    for (const status of ["unknown", "failed", "published", "cancelled", "manual-required"] as const) {
      expect(activePublishNotice(notice, { ...command, status })).toBeUndefined();
    }
    expect(activePublishNotice(notice, { ...command, id: "other" })).toBeUndefined();
    expect(activePublishNotice(notice, { ...command, versionId: "version-3" })).toBeUndefined();
  });

  it("only updates the exact command and doesn't lose a confirmed receipt to stale refreshes", () => {
    const active = { ...command, attemptCount: 1, status: "dispatching" } as const;
    const confirmed = { ...active, status: "published", publishedUrl: "https://www.instagram.com/p/Test123/" } as const;
    const read = (next: PublishCommandView) => reconcilePublishCommand(active, next, active.assetId, active.versionId);
    for (const next of [undefined, {...confirmed, id: "another-command"}, {...confirmed, assetId: "another-asset"},
      {...confirmed, versionId: "another-version"}, {...active, status: "scheduled" as const}, {...confirmed, attemptCount: 0}]) {
      expect(reconcilePublishCommand(active, next, active.assetId, active.versionId)).toBe(active);
    }
    expect(read(confirmed)).toBe(confirmed);
    expect(reconcilePublishCommand(confirmed, active, active.assetId, active.versionId)).toBe(confirmed);
    const failed = { ...active, status: "failed" } as const;
    expect(read(failed)).toBe(failed);
    expect(reconcilePublishCommand(failed, active, active.assetId, active.versionId)).toBe(failed);
    const retry = { ...active, attemptCount: 2 } as const;
    expect(reconcilePublishCommand(failed, retry, active.assetId, active.versionId)).toBe(retry);
  });

  it.each(["unknown", "failed", "published", "cancelled", "manual-required"] as const)(
    "shows %s as Calendar activity, without an active schedule or a fabricated date",
    status => {
      const row = { ...contentFallback()[0]!, id: "asset-1", versionId: "version-2", status,
        statusLabel: publishingStatusLabel({ ...command, status })!, publishCommand: { ...command, status } };
      const [calendar] = toCalendarItems([row]);
      expect(calendar?.scheduledAt).toBeNull();
      expect(calendarPublishingActivity(calendar!)).toBe(true);
      expect(publishingActivity([row])[0]?.status).toBe(status);
      expect(publishingActivity([{ ...row, versionId: "version-3" }])).toEqual([]);
      if (status !== "cancelled") expect(calendarCanSchedule({ ...calendar!, publishDestination: "Test" })).toBe(false);
    },
  );
});

describe("provider failure explanation", () => {
  it("explains a Meta 400 media rejection as not published and not resendable as-is", () => {
    const text = providerFailureExplanation("provider-http-400-meta-9004-2207052", "Instagram");
    expect(text).toMatch(/did not publish/);
    expect(text).toMatch(/JPEG/);
    expect(text).toMatch(/corrected copy/);
  });
  it("explains an expired token as a reconnect-first failure", () => {
    expect(providerFailureExplanation("provider-http-400-meta-190", "Instagram")).toMatch(/Reconnect the account/);
  });
  it("explains rate limiting and legacy bare codes", () => {
    expect(providerFailureExplanation("provider-http-400-meta-4", "Instagram")).toMatch(/rate-limited/);
    expect(providerFailureExplanation("provider-http-400", "Instagram")).toMatch(/did not publish/);
  });
  it("does not invent an explanation for non-provider codes", () => {
    expect(providerFailureExplanation("instagram-carousel-parent-unavailable", "Instagram")).toBeUndefined();
    expect(providerFailureExplanation(undefined, "Instagram")).toBeUndefined();
  });
});
