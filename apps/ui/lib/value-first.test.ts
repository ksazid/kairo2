import { describe, expect, it } from "vitest";
import { APPROVAL_DEFAULT, STYLE_PRESETS, bestTimes, doDont, freePosts, manualDraftFormat, stableRequestId, steerVariant, yesRightSteps } from "./value-first";
const fields=[
 {fieldKey:"audience.primary",value:"Diners in Malta",state:"suggested"},
 {fieldKey:"offerings.products",value:"Chicken biryani, kebab",state:"confirmed"},
 {fieldKey:"voice.prohibited-wording",value:"cheap",state:"confirmed"},
 {fieldKey:"boundaries.claims-to-avoid",value:"Verify best",state:"confirmed"},
];
describe("value-first",()=>{
 it("yes-right + 3 free posts from confirmed only",()=>{expect(yesRightSteps(fields)).toHaveLength(2);expect(freePosts("Naan Bar",fields)).toHaveLength(3);expect(freePosts("X",[])).toEqual([]);});
 it("steering + presets + best times + approve default",()=>{expect(steerVariant("Best!","calmer","Naan")).not.toContain("!");expect(STYLE_PRESETS).toHaveLength(5);expect(STYLE_PRESETS.map(x=>x.label)).toEqual(["Morning paper","Night market","Gallery white","Citrus stall","After hours"]);expect(bestTimes(new Date("2026-12-13T10:00:00"))[0]?.label).toBe("Today 18:00");expect(APPROVAL_DEFAULT).toBe("approve-each");});
 it("do/dont claims",()=>{expect(doDont(fields).dont).toContain("cheap");expect(doDont(fields).claims).toContain("best");});
 it("menu-tour only claims three picks with 3 confirmed products",()=>{
  const one=[{fieldKey:"offerings.products",value:"Chicken biryani",state:"confirmed"}];
  expect(freePosts("Naan Bar",one)[2]?.caption).not.toContain("Three picks");
  const three=[{fieldKey:"offerings.products",value:"Biryani, kebab, naan",state:"confirmed"}];
  expect(freePosts("Naan Bar",three)[2]?.caption).toContain("Three picks at Naan Bar: Biryani, kebab, naan");
 });
 it("template format maps to manual-draft format",()=>{
  expect(manualDraftFormat("post")).toBe("image");expect(manualDraftFormat("carousel")).toBe("carousel");expect(manualDraftFormat("reel")).toBe("reel");
  expect(freePosts("Naan Bar",fields).map(p=>manualDraftFormat(p.format))).toEqual(["image","image","carousel"]);
 });
 it("stable request id is deterministic UUIDv4 for idempotent saves",()=>{
  const id=stableRequestId("brand|title|caption");
  expect(id).toMatch(/^[\da-f]{8}-[\da-f]{4}-4[\da-f]{3}-[89ab][\da-f]{3}-[\da-f]{12}$/);
  expect(stableRequestId("brand|title|caption")).toBe(id);
  expect(stableRequestId("brand|other|caption")).not.toBe(id);
 });
});
