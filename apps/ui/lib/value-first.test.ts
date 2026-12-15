import { describe, expect, it } from "vitest";
import { APPROVAL_DEFAULT, STYLE_PRESETS, bestTimes, changeDesignHref, doDont, freePosts, manualDraftFormat, saveAllInParallel, stableRequestId, steerVariant, withConfirmedSteps, yesRightSteps } from "./value-first";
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

describe("first-week cards (artwork/why/CTA, post-specific design, parallel save, confirm gate)",()=>{
 const confirmed=[
  {fieldKey:"audience.primary",section:"audience",value:"Diners in Malta",state:"confirmed"},
  {fieldKey:"identity.products-services",section:"identity",value:"Chicken biryani, kebab, naan",state:"confirmed"},
 ];
 it("each card has why, CTA, day and a distinct palette",()=>{
  const posts=freePosts("Manouche",confirmed);
  expect(posts).toHaveLength(3);
  for(const post of posts){expect(post.why.length).toBeGreaterThan(20);expect(post.cta.length).toBeGreaterThan(3);expect(post.day).toMatch(/Day \d/);}
  expect(new Set(posts.map(p=>p.palette.bg)).size).toBe(3);
  expect(new Set(posts.map(p=>p.cta)).size).toBe(3);
  expect(posts[0]?.why).toContain("Diners in Malta");
 });
 it("Change design / Replace image hrefs are post-specific, never generic identical",()=>{
  const posts=freePosts("Manouche",confirmed);
  const hrefs=posts.map(p=>changeDesignHref("brand-1",p));
  expect(new Set(hrefs).size).toBe(3);
  expect(hrefs[0]).toContain("template=hero-dish");
  expect(hrefs[0]).toContain("headline=Chicken+biryani+at+Manouche");
  expect(hrefs[2]).toContain("create=carousel");
  expect(changeDesignHref("brand-1",posts[1]!,{replaceImage:true})).toContain("replace=1");
  expect(hrefs.every(h=>h.endsWith("#template-studio"))).toBe(true);
 });
 it("Yes steps carry the exact field to confirm; applying them clears the gate",()=>{
  const suggested=confirmed.map(f=>({...f,state:"suggested"}));
  const steps=yesRightSteps(suggested);
  expect(steps.map(s=>s.fieldKey)).toEqual(["audience.primary","identity.products-services"]);
  expect(freePosts("Manouche",suggested)).toEqual([]);
  const applied=withConfirmedSteps(suggested,new Set(steps.map(s=>s.fieldKey)));
  expect(yesRightSteps(applied).every(s=>s.confirmed)).toBe(true);
  expect(freePosts("Manouche",applied)).toHaveLength(3);
 });
 it("save-all runs concurrently: total is slowest save, not the sum",async()=>{
  let active=0,maxActive=0;
  const started=Date.now();
  const results=await saveAllInParallel([1,2,3],async(n)=>{
   active++;maxActive=Math.max(maxActive,active);
   await new Promise(r=>setTimeout(r,60));
   active--;return n;
  });
  expect(results.map(r=>r.status)).toEqual(["fulfilled","fulfilled","fulfilled"]);
  expect(maxActive).toBe(3);
  expect(Date.now()-started).toBeLessThan(150);
 });
});

describe("missing audience honesty", () => {
  it("motivations copy is never relabelled Audience", () => {
    const steps = yesRightSteps([
      { fieldKey: "audience.motivations", value: "Thoughtfully Made Carefully selected fabrics — chosen for the", state: "suggested" },
      { fieldKey: "identity.products-services", value: "Dresses, scarves", state: "suggested" },
    ]);
    expect(steps[0]).toMatchObject({ label: "Audience", fieldKey: "audience.primary" });
    expect(steps[0]?.value).toMatch(/^Not known yet/);
    expect(steps.map((s) => s.value).join(" ")).not.toContain("Thoughtfully Made");
  });
});

describe("placeholder audience is not confirmable (Move Better)", () => {
  it("placeholder audience renders Missing, never a Yes step value", () => {
    const steps = yesRightSteps([
      { fieldKey: "audience.primary", value: "Primary audience to be confirmed from public source evidence", state: "suggested" },
      { fieldKey: "identity.products-services", value: "Personal Training, Pilates, Boxing", state: "suggested" },
    ]);
    expect(steps[0]?.value).toMatch(/^Not known yet/);
    expect(steps[0]?.confirmed).toBe(false);
    expect(steps[1]?.value).toContain("Pilates");
  });
});
