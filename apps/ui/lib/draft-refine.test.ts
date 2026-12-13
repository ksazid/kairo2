import { describe, expect, it } from "vitest";
import { isUsableCta, refineDraftCaption } from "./draft-refine";

describe("draft refine tools", () => {
  it("never appends a placeholder CTA or claims an update", () => {
    for (const cta of ["Not specified", "Learn more", "", undefined, "Save this checklist for your next…"]) {
      const result = refineDraftCaption("A caption about Ħad-Dingli.", "add-cta", cta);
      expect(result.changed).toBe(false);
      expect(result.caption).toBe("A caption about Ħad-Dingli.");
      expect(result.message).toContain("not specified");
      expect(result.message).not.toContain("updated");
    }
  });

  it("adds a real CTA once and says so; a second click changes nothing", () => {
    const once = refineDraftCaption("A caption.", "add-cta", "Message us to book.");
    expect(once).toMatchObject({ changed: true, caption: "A caption.\n\nMessage us to book." });
    const twice = refineDraftCaption(once.caption, "add-cta", "Message us to book.");
    expect(twice.changed).toBe(false);
    expect(twice.message).toContain("already ends");
  });

  it("first-sentence is honest when there is nothing to trim", () => {
    expect(refineDraftCaption("One sentence only.", "first-sentence").changed).toBe(false);
    expect(refineDraftCaption("First. Second.", "first-sentence"))
      .toMatchObject({ changed: true, caption: "First." });
  });

  it("isUsableCta rejects placeholders only", () => {
    expect(isUsableCta("Save this for later")).toBe(true);
    expect(isUsableCta("Not specified")).toBe(false);
  });
});
