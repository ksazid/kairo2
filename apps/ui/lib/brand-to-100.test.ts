import { describe, expect, it } from "vitest";
import { cleanConfirmableFields, isCleanSuggestion, missingDeepFields, DEEP_FIELDS } from "./brand-to-100";

describe("brand to 100", () => {
  it("confirm-all only clean suggestions, deduped by field", () => {
    const fields = [
      { fieldKey: "audience.primary", section: "audience", value: "Gift buyers in Malta", state: "inferred", version: 1 },
      { fieldKey: "audience.primary", section: "audience", value: "Gift buyers and visitors", state: "inferred", version: 2 },
      { fieldKey: "identity.products-services", section: "identity", value: "email, dental care", state: "inferred" },
      { fieldKey: "voice.examples", section: "voice", value: "Not known yet", state: "inferred" },
      { fieldKey: "identity.category", section: "identity", value: "Clinic", state: "confirmed" },
    ];
    expect(isCleanSuggestion(fields[2]!)).toBe(false);
    expect(cleanConfirmableFields(fields).map((f) => f.value)).toEqual(["Gift buyers and visitors"]);
  });

  it("guided missing lists every absent deep field, none when complete", () => {
    expect(missingDeepFields([])).toHaveLength(DEEP_FIELDS.length);
    const complete = DEEP_FIELDS.map((d) => ({ fieldKey: d.fieldKey, section: d.section, value: "Real owner value", state: "confirmed" }));
    expect(missingDeepFields(complete)).toEqual([]);
    expect(missingDeepFields(complete.slice(1)).map((d) => d.fieldKey)).toEqual([DEEP_FIELDS[0]!.fieldKey]);
  });
});
