import { describe, expect, it } from "vitest";
import {
  parseSemanticOwnerOutcome, parseSemanticOwnerOutcomesJsonl,
  serializeSemanticOwnerOutcomes, SEMANTIC_OWNER_OUTCOME_SCHEMA,
} from "./semantic-owner-outcomes";

const valid = {
  candidate: {
    text: "Dental implants in Sliema",
    fieldKey: "identity.products-services",
    routeClass: "service",
    disposition: "suggested-service",
  },
  decision: "confirm",
  sector: "clinics",
  timestamp: "2026-12-25T00:47:05.000Z",
};

describe("semantic owner outcome structure", () => {
  it("schema requires candidate, decision, sector, timestamp", () => {
    expect(SEMANTIC_OWNER_OUTCOME_SCHEMA.required)
      .toEqual(["candidate", "decision", "sector", "timestamp"]);
    expect(SEMANTIC_OWNER_OUTCOME_SCHEMA.properties.decision.enum)
      .toEqual(["confirm", "reject", "skip"]);
  });

  it("accepts confirm/reject/skip with minimal candidate", () => {
    for (const decision of ["confirm", "reject", "skip"]) {
      expect(parseSemanticOwnerOutcome({
        candidate: { text: "Sea-view rooms" },
        decision, sector: "hotels",
        timestamp: "2026-12-25T00:47:05Z",
      })?.decision).toBe(decision);
    }
    expect(parseSemanticOwnerOutcome(valid)).toEqual(valid);
  });

  it("rejects bad decision, sector, timestamp, empty text, extra keys", () => {
    expect(parseSemanticOwnerOutcome({ ...valid, decision: "approve" })).toBeNull();
    expect(parseSemanticOwnerOutcome({ ...valid, sector: "clinics " })).toBeNull();
    expect(parseSemanticOwnerOutcome({ ...valid, timestamp: "yesterday" })).toBeNull();
    expect(parseSemanticOwnerOutcome({
      ...valid, candidate: { text: "  " },
    })).toBeNull();
    expect(parseSemanticOwnerOutcome({ ...valid, ownerId: "x" })).toBeNull();
    expect(parseSemanticOwnerOutcome(null)).toBeNull();
    expect(parseSemanticOwnerOutcome("confirm")).toBeNull();
  });

  it("JSONL round-trips and counts invalid lines", () => {
    const text = serializeSemanticOwnerOutcomes([
      parseSemanticOwnerOutcome(valid)!,
    ]);
    expect(parseSemanticOwnerOutcomesJsonl(text))
      .toEqual({ outcomes: [valid], invalidLines: 0 });
    expect(parseSemanticOwnerOutcomesJsonl(""))
      .toEqual({ outcomes: [], invalidLines: 0 });
    expect(parseSemanticOwnerOutcomesJsonl('{"nope":1}\nnot json\n')
      .invalidLines).toBe(2);
  });
});
