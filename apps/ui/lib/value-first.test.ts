import { describe, expect, it } from "vitest";
import { APPROVAL_DEFAULT, STYLE_PRESETS, bestTimes, doDont, freePosts, steerVariant, yesRightSteps } from "./value-first";
const fields=[
 {fieldKey:"audience.primary",value:"Diners in Malta",state:"suggested"},
 {fieldKey:"offerings.products",value:"Chicken biryani, kebab",state:"confirmed"},
 {fieldKey:"voice.prohibited-wording",value:"cheap",state:"confirmed"},
 {fieldKey:"boundaries.claims-to-avoid",value:"Verify best",state:"confirmed"},
];
describe("value-first",()=>{
 it("yes-right + 3 free posts from confirmed only",()=>{expect(yesRightSteps(fields)).toHaveLength(2);expect(freePosts("Naan Bar",fields)).toHaveLength(3);expect(freePosts("X",[])).toEqual([]);});
 it("steering + presets + best times + approve default",()=>{expect(steerVariant("Best!","calmer","Naan")).not.toContain("!");expect(STYLE_PRESETS).toHaveLength(5);expect(bestTimes(new Date("2026-12-13T10:00:00"))[0]?.label).toBe("Today 18:00");expect(APPROVAL_DEFAULT).toBe("approve-each");});
 it("do/dont claims",()=>{expect(doDont(fields).dont).toContain("cheap");expect(doDont(fields).claims).toContain("best");});
});
