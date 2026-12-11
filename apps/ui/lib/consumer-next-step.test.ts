import { describe, expect, it } from "vitest";
import { nextStepFor, scheduleConfirmation } from "./consumer-next-step";

const base = {
  approved: false, copyChanged: false, reviewStatus: null, hasAccount: true,
  missingMedia: false, blockingFindings: 0, channel: "Instagram", destinationName: "@_dukeman390",
};

describe("consumer next step", () => {
  it("names the single blocker in priority order", () => {
    expect(nextStepFor({ ...base, copyChanged: true }).message).toMatch(/Save your caption/);
    expect(nextStepFor({ ...base, hasAccount: false }).message).toMatch(/Connect Instagram in Settings/);
    expect(nextStepFor({ ...base, reviewStatus: "passed" }).message).toMatch(/Approve this exact version for @_dukeman390/);
    expect(nextStepFor({ ...base, approved: true }).message).toMatch(/Publish now, or schedule/);
  });

  it("never invites a duplicate retry when publishing is unconfirmed", () => {
    expect(nextStepFor({ ...base, approved: true, publishStatus: "unknown" }).message)
      .toMatch(/Check Instagram before retrying, so you don’t post twice/);
    expect(nextStepFor({ ...base, approved: true, publishStatus: "published" }).message).toMatch(/Live on Instagram/);
  });

  it("schedule confirmation names account, channel and exact local time", () => {
    expect(scheduleConfirmation({ destinationName: "@_dukeman390", channel: "Instagram", localTime: "11 Dec 2026, 09:00", zone: "Europe/Malta" }))
      .toContain("@_dukeman390 on Instagram at 11 Dec 2026, 09:00 (Europe/Malta)");
  });
});
