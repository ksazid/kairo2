import { describe, expect, it } from "vitest";
import { readWeeklyPilot } from "@kairo/contracts/weekly-pilot";

const ids = ["aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa", "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb", "cccccccc-cccc-4ccc-8ccc-cccccccccccc"];
const tuple = [...ids, "2026-12-14", "Europe/Malta"];
const config = (values: string[]) => ({ KAIRO_WEEKLY_INSTAGRAM_PREVIEW: "1", KAIRO_WEEKLY_INSTAGRAM_PILOT: values.join(",") });

describe("weekly pilot config", () => {
  it("only accepts one fully specified workspace, brand, channel, Monday and zone", () => {
    expect(readWeeklyPilot(config(tuple))).toEqual({ workspaceId: ids[0], brandId: ids[1],
      channelAccountId: ids[2], weekOf: "2026-12-14", timeZone: "Europe/Malta" });
  });
  it("fails closed with an off flag, missing values, multiple scopes or invalid entries", () => {
    expect(readWeeklyPilot({ ...config(tuple), KAIRO_WEEKLY_INSTAGRAM_PREVIEW: "0" })).toBeNull();
    for (const invalid of [[], [...tuple, ...tuple], ["*", ...tuple.slice(1)], [...ids, "2026-12-15", "Europe/Malta"],
      [...ids, "2026-02-31", "Europe/Malta"], [...ids, "2026-12-14", "Unknown/Zone"]]) {
      expect(readWeeklyPilot(config(invalid))).toBeNull();
    }
  });
});
