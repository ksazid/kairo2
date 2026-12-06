import { describe, expect, it } from "vitest";
import { projectBrandKit } from "./brand-kit";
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
});
