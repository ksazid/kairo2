import { describe, expect, it } from "vitest";
import { plannedItems, readWeeklyInstagramBatchInput, requireMatchingBatch } from "./weekly-instagram-batch";

import { sampleBatchInput, sampleSelection } from "./testing/weekly-instagram-fixtures";

describe("weekly Instagram private plans", () => {
  it("validates a real Monday in a known time zone", () => {
    expect(readWeeklyInstagramBatchInput(sampleBatchInput)).toEqual(sampleBatchInput);
    for (const weekOf of ["2026-12-15", "2026-02-30", "2026-W51", "0000-01-03"]) {
      expect(() => readWeeklyInstagramBatchInput({ ...sampleBatchInput, weekOf })).toThrow("Monday");
    }
    expect(() => readWeeklyInstagramBatchInput({ ...sampleBatchInput, timeZone: "Local" })).toThrow("time zone");
  });

  it("keeps stable distinct work keys for each item without saying it is ready, approved or scheduled", () => {
    const items = plannedItems("batch-1", sampleBatchInput, sampleSelection());
    const another = plannedItems("batch-1", sampleBatchInput, sampleSelection());
    expect(items).toEqual(another);
    expect(items).toHaveLength(2);
    expect(items[0]!.creationRequestId).toMatch(/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/);
    expect(items[0]!.creationRequestId).not.toBe(items[1]!.creationRequestId);
    expect(items[0]!.creationRequestId).not.toBe(plannedItems("batch-2", sampleBatchInput, sampleSelection())[0]!.creationRequestId);
    expect(items.every(item => item.state === "planned")).toBe(true);
    expect(() => plannedItems("batch-1", sampleBatchInput, sampleSelection("old"))).toThrow("research");
  });

  it("will not silently replace an existing plan with different research, channel or time zone", () => {
    const saved = { id: "batch-1", ...sampleBatchInput, items: [], degradedSourceCount: 0, createdAt: "2026-12-07T10:00:00Z" };
    expect(requireMatchingBatch(saved, sampleBatchInput)).toBe(saved);
    expect(() => requireMatchingBatch(saved, { ...sampleBatchInput, runId: "new" })).toThrow("already saved");
    expect(() => requireMatchingBatch(saved, { ...sampleBatchInput, channelAccountId: "elsewhere" })).toThrow("already saved");
    expect(() => requireMatchingBatch(saved, { ...sampleBatchInput, timeZone: "UTC" })).toThrow("already saved");
  });
});
