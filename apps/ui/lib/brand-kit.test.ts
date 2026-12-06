import { describe, expect, it } from "vitest";
import { normalizeBrandPalette, projectBrandKit } from "./brand-kit";
import type { BrandBrainFieldInput } from "./brand-brain-view-model";

const base = { sourceIds: [], updatedAt: "2026-12-06T14:00:00.000Z" };
function project(brain: BrandBrainFieldInput[]) {
  return Object.fromEntries(projectBrandKit({ brain }).map(field => [field.fieldKey, field]));
}

describe("Brand Kit", () => {
  it("uses the existing Brand DNA keys and separates suggestions from confirmed values", () => {
    const kit = project([
      { ...base, fieldKey: "voice.tone", section: "voice", value: "Plain English", state: "inferred", version: 2 },
      { ...base, fieldKey: "identity.language", section: "identity", value: "English", state: "confirmed", version: 3 },
      { ...base, fieldKey: "content.color-direction", section: "content-strategy", value: "#3d3d3d", state: "confirmed", version: 1 },
    ]);
    expect(kit["voice.tone"]).toMatchObject({ status: "Needs review", value: "Plain English", version: 2 });
    expect(kit["identity.language"]).toMatchObject({ group: "voice", section: "identity", status: "Confirmed" });
    expect(kit["content.color-direction"]).toMatchObject({ group: "visuals", section: "content-strategy", value: "#3d3d3d" });
    expect(kit["voice.examples"]).toMatchObject({ status: "Not set", value: "" });
  });
  it("does not present a stale fact as brand guidance, while preserving its edit version", () => {
    const kit = project([{ ...base, fieldKey: "audience.primary", section: "audience", value: "Old description", state: "stale", version: 4 }]);
    expect(kit["audience.primary"]).toMatchObject({ status: "Not set", value: "", version: 4 });
  });
  it("keeps existing owner and prohibited-subject rules on their original Brand DNA keys", () => {
    const kit = project([
      { ...base, fieldKey: "boundaries.owner-directive", section: "boundaries", value: "Do not encourage speeding", state: "confirmed", version: 3 },
      { ...base, fieldKey: "boundaries.prohibited-subjects", section: "boundaries", value: "Stunt riding", state: "inferred", version: 2 },
    ]);
    expect(kit["boundaries.owner-directive"]).toMatchObject({ group: "rules", value: "Do not encourage speeding", status: "Confirmed", version: 3 });
    expect(kit["boundaries.prohibited-subjects"]).toMatchObject({ group: "rules", value: "Stunt riding", status: "Needs review", version: 2 });
    expect(project([])["boundaries.owner-directive"]).toBeUndefined();
    expect(project([])["boundaries.prohibited-subjects"]).toBeUndefined();
  });
});

describe("Brand Kit carousel palette", () => {
  it("normalizes one to three supported hex colors without changing their order", () => {
    expect(normalizeBrandPalette("#102030, #f8f8f8; #8840be")).toBe("#102030, #F8F8F8, #8840BE");
    expect(normalizeBrandPalette("#1010dd")).toBe("#1010DD");
  });
  it.each(["", "#GGGGGG", "#123", "navy", "#111111, #222222, #333333, #444444"] as const)("rejects an unusable palette %s", (value) => {
    expect(normalizeBrandPalette(value)).toBeUndefined();
  });
});
