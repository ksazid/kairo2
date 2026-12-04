import { describe, expect, it } from "vitest";
import { formatEditorialBrief, readEditorialBrief, readEditorialBriefFromPremise } from "@kairo/contracts";
import { editorialComplianceFindings } from "./editorial-compliance";

const editorial = { theme: "Product literacy", audience: "Product managers", useCase: "Read a changelog entry", callToAction: "Bookmark the checklist" };
const input = "How to read the changelog\n\n" + formatEditorialBrief({ ...editorial, restrictions: { omitDates: true, omitAnnouncements: true, excludedTerms: ["BYOK"] } });
const scope = readEditorialBriefFromPremise("Create useful Brand content\n\nInput: " + input + "\n\nSource: https://example.com/changelog");
describe("editorial limits", () => {
  it("persists explicit exclusions separately and recognizes narrow legacy directions", () => {
    expect(scope?.brief.restrictions).toEqual({ omitDates: true, omitAnnouncements: true, excludedTerms: ["BYOK"] });
    const legacy = readEditorialBrief("How to read a changelog\n\n" + formatEditorialBrief(editorial) + "\n\nHow-to only. No specific release announcements or dates.");
    expect(legacy?.brief.restrictions).toEqual({ omitDates: true, omitAnnouncements: true });
    expect(readEditorialBriefFromPremise("Unrelated research:\n\nInput: " + input)).toBeUndefined();
  });

  it("blocks the actual regression even when it would be supported by research", () => {
    const bad = "The November 12 update added a BYOK option and now supports Slack triggers.";
    expect(editorialComplianceFindings(scope, bad).map(({ code }) => code)).toEqual([
      "editorial-date-excluded", "editorial-announcement-excluded", "editorial-term-excluded",
    ]);
    expect(editorialComplianceFindings(scope, '{"caption":"Use this guide","slides":[{"body":"The November 12 update added a BYOK option"}]}')).toHaveLength(3);
  });

  it.each([
    "Spend 2 minutes, avoid weeks of unnecessary work.",
    "Read it in two minutes.",
    "Use this five-minute checklist.",
    "Discuss it at your next sync.",
    "Bring this to the next team check-in at 09:30.",
    "Revisit at noon.",
  ])("blocks forbidden timing in %s", (text) => {
    expect(editorialComplianceFindings(scope, text).map(({ code }) => code)).toEqual(["editorial-date-excluded"]);
  });

  it("allows evergreen instructions and labelled examples without citations or false positives", () => {
    const good = 'Illustrative example: Compare two entries. Look for each entry’s date and match the summary to its details. Write the next step. Bookmark the checklist.';
    expect(editorialComplianceFindings(scope, good)).toEqual([]);
    expect(editorialComplianceFindings(scope, '{"caption":"Read the entry headed Version 2.4","createdAt":"2026-03-01T10:00:00Z"}')).toEqual([]);
    expect(editorialComplianceFindings(undefined, "November 12: We launched BYOK.")).toEqual([]);
  });
});
