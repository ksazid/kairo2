import { describe, expect, it } from "vitest";
import { safeV2ChannelsHref } from "./meta-channel-api";

describe("safeV2ChannelsHref", () => {
  it("allows returning to guided setup for the same brand (stage-1 connect)", () => {
    expect(safeV2ChannelsHref("/setup?brand=b1", "b1")).toBe("/setup?brand=b1");
  });
  it("still allows settings channels for the same brand", () => {
    expect(safeV2ChannelsHref("/settings?tab=channels&brand=b1", "b1")).toBe("/settings?tab=channels&brand=b1");
  });
  it("rejects other brands and external targets", () => {
    expect(safeV2ChannelsHref("/setup?brand=other", "b1")).toBe("/settings?tab=channels&brand=b1");
    expect(safeV2ChannelsHref("https://evil.example/setup?brand=b1", "b1")).toBe("/settings?tab=channels&brand=b1");
    expect(safeV2ChannelsHref("//evil.example", "b1")).toBe("/settings?tab=channels&brand=b1");
  });
});
