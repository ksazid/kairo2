import { describe, expect, it } from "vitest";
import { APPROVAL_DEFAULT, STYLE_PRESETS, bestTimes, changeDesignHref, doDont, freePosts, manualDraftFormat, saveAllInParallel, askLaterQuestions, audienceQuestionOptions, AUDIENCE_PACKS, SECTOR_TAP_OPTIONS, stableRequestId, steerVariant, withConfirmedStepValues, withConfirmedSteps, yesRightSteps, cleanSuggestionValue, displayBrandName, nameDomainSectorSignal, residualQuestions, suggestedSectorPack, offerQuestionOptions, branchPickOptions } from "./value-first";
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
  expect(posts[0]?.why).toContain("diners in Malta");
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
      { fieldKey: "identity.category", value: "Fitness studio", state: "suggested" },
      { fieldKey: "identity.products-services", value: "Personal Training, Pilates, Boxing", state: "suggested" },
    ]);
    expect(steps[0]?.value).toMatch(/^Not known yet/);
    expect(steps[0]?.confirmed).toBe(false);
    expect(steps[1]?.value).toContain("Pilates");
  });
});

describe("sector-appropriate first-week framing (no hero/visit/tour for services)", () => {
  const noRetailFraming = (posts: ReturnType<typeof freePosts>) => {
    const all = posts.map((p) => `${p.template} ${p.label} ${p.headline} ${p.caption} ${p.why} ${p.cta}`).join(" | ");
    expect(all).not.toMatch(/hero product|plan your visit|save this tour|first time here|\btour\b/i);
    expect(posts.map((p) => p.template)).toEqual(["tip-of-day", "question-hook", "checklist-carousel"]);
    expect(new Set(posts.map((p) => p.cta)).size).toBe(3);
  };
  it("professional services: expert insight / start here / guide", () => {
    const posts = freePosts("Grant Thornton Malta", [
      { fieldKey: "identity.sector", value: "Professional Services", state: "confirmed" },
      { fieldKey: "identity.category", value: "Audit, tax and advisory firm", state: "confirmed" },
      { fieldKey: "audience.primary", value: "Businesses, finance leaders and decision-makers looking for audit services, tax services and advisory services in Malta", state: "confirmed" },
      { fieldKey: "identity.products-services", value: "Audit services, Tax services, Advisory services", state: "confirmed" },
    ]);
    expect(posts.map((p) => p.label)).toEqual(["Expert insight", "Start here", "Guide"]);
    expect(posts.map((p) => p.cta)).toEqual(["Talk to our team", "Start here", "Save this guide"]);
    expect(posts[0]?.headline).toContain("Audit services");
    expect(posts[2]?.caption).toContain("Tax services");
    noRetailFraming(posts);
    // Change-design hrefs carry the service template ids Studio supports.
    expect(changeDesignHref("brand-1", posts[0]!)).toContain("template=tip-of-day");
    expect(changeDesignHref("brand-1", posts[2]!)).toContain("template=checklist-carousel");
  });
  it("professional products alone (sector unconfirmed) still avoid retail framing", () => {
    const posts = freePosts("Example Firm", [
      { fieldKey: "identity.products-services", value: "Audit services, Tax services, Advisory services", state: "confirmed" },
    ]);
    expect(posts[0]?.label).toBe("Expert insight");
    noRetailFraming(posts);
  });
  it("education: learning guide / start here / course guide", () => {
    const posts = freePosts("ESE Malta", [
      { fieldKey: "identity.sector", value: "Education", state: "confirmed" },
      { fieldKey: "identity.category", value: "English language school", state: "confirmed" },
      { fieldKey: "audience.primary", value: "Students and learners looking for English courses in Malta", state: "confirmed" },
      { fieldKey: "identity.products-services", value: "General English, Intensive English, Private lessons", state: "confirmed" },
    ]);
    expect(posts.map((p) => p.label)).toEqual(["Learning guide", "Start here", "Course guide"]);
    expect(posts[0]?.headline).toContain("General English");
    noRetailFraming(posts);
  });
  it("salon service brand: insight/guide, not hero product or tour", () => {
    const posts = freePosts("Elena Salon", [
      { fieldKey: "identity.category", value: "Hair & beauty salon", state: "confirmed" },
      { fieldKey: "identity.products-services", value: "Hair styling, Facials, Manicure", state: "confirmed" },
    ]);
    expect(posts.map((p) => p.label)).toEqual(["Expert insight", "Start here", "Guide"]);
    noRetailFraming(posts);
  });
  it("clinic with inferred sector: insight/guide for patients, never hero-dish/visit", () => {
    const posts = freePosts("DaVinci Clinic", [
      { fieldKey: "identity.sector", value: "Salons / Spas", state: "inferred" },
      { fieldKey: "identity.category", value: "Dermatology clinic", state: "inferred" },
      { fieldKey: "audience.primary", value: "Patients looking for dermatology care", state: "confirmed" },
      { fieldKey: "identity.products-services", value: "Dermatology consultations, Skin treatments", state: "confirmed" },
    ]);
    expect(posts.map((p) => p.template)).toEqual(["tip-of-day", "question-hook", "checklist-carousel"]);
    expect(posts[0]?.headline).toContain("patients");
    noRetailFraming(posts);
  });
  it("restaurant and retail keep hero/visit/tour framing", () => {
    const restaurant = freePosts("Manouche", [
      { fieldKey: "identity.sector", value: "Restaurants / Hospitality", state: "confirmed" },
      { fieldKey: "identity.products-services", value: "Afternoon tea, Sourdough, Croissants", state: "confirmed" },
    ]);
    expect(restaurant.map((p) => p.label)).toEqual(["Hero product", "First time here", "Tour"]);
    expect(restaurant[0]?.cta).toBe("Book a table");
    const retail = freePosts("Atelier", [
      { fieldKey: "identity.sector", value: "Fashion / Retail", state: "confirmed" },
      { fieldKey: "identity.products-services", value: "Dresses, Scarves, Jewellery", state: "confirmed" },
    ]);
    expect(retail.map((p) => p.template)).toEqual(["hero-dish", "first-time", "menu-tour"]);
    const hotel = freePosts("Casa Ellul", [
      { fieldKey: "identity.sector", value: "Hotels / Experiences", state: "confirmed" },
      { fieldKey: "identity.products-services", value: "Suites, Rooms, Stays", state: "confirmed" },
    ]);
    expect(hotel.map((p) => p.template)).toEqual(["hero-dish", "first-time", "menu-tour"]);
  });
});

describe("audience residual question (Phoenicia)", () => {
  it("hotel fields get traveller tap options, max 3, suggestions only", () => {
    const options = audienceQuestionOptions([
      { fieldKey: "identity.sector", value: "Hotels / Experiences", state: "suggested" },
      { fieldKey: "identity.products-services", value: "Rooms & Suites, Spa & Wellness", state: "suggested" },
    ]);
    expect(options).toEqual(["Couples and leisure travellers", "Business travellers", "Families visiting the area"]);
  });
  it("tapped answer owner-confirms audience even when field was missing", () => {
    const applied = withConfirmedStepValues(
      [{ fieldKey: "identity.products-services", value: "Rooms & Suites", state: "confirmed" }],
      new Map([["audience.primary", "Couples and leisure travellers"]]));
    const steps = yesRightSteps(applied);
    expect(steps[0]).toMatchObject({ label: "Audience", value: "Couples and leisure travellers", confirmed: true });
  });
});

describe("optional ask-later questions", () => {
  it("unconfirmed interpretive fields become one-tap questions, confirmed fields do not", () => {
    const qs = askLaterQuestions([
      { fieldKey: "identity.sector-pack-id", value: "hospitality", state: "confirmed" },
      { fieldKey: "audience.primary", value: "Local diners", state: "confirmed" },
      { fieldKey: "identity.geography", value: "Valletta, Malta", state: "confirmed" },
    ]);
    // QA A.3: no evidenced offer => no template tap question;
    // the residual queue asks the service question typed.
    expect(qs.map((q) => q.fieldKey)).toEqual(["voice.tone", "goals.objectives"]);
  });
});

describe("drafts standard+confirmed only", () => {
  it("inferred healthcare sector does not frame drafts as patients after owner taps general", () => {
    const posts = freePosts("Atlas Insurance", [
      { fieldKey: "identity.sector-pack-id", value: "generic", state: "confirmed" },
      { fieldKey: "identity.sector", value: "Private hospital / healthcare", state: "inferred" },
      { fieldKey: "audience.primary", value: "Local visitors", state: "confirmed" },
      { fieldKey: "identity.products-services", value: "Services people book", state: "confirmed" },
    ]);
    expect(posts).toHaveLength(3);
    expect(JSON.stringify(posts).toLowerCase()).not.toContain("patients");
  });
});

describe("sector tap1 + audience packs", () => {
  it("sector question is first and never auto-confirmed", () => {
    const qs = askLaterQuestions([
      { fieldKey: "identity.sector-pack-id", value: "banking-finance", state: "inferred" },
      { fieldKey: "audience.primary", value: "Local readers", state: "inferred" },
    ]);
    expect(qs[0]?.fieldKey).toBe("identity.sector-pack-id");
    expect(qs[0]?.options[0]).toBe("banking-finance");
  });
  it("every sector has an audience pack; insurer never gets media readers", () => {
    for (const option of SECTOR_TAP_OPTIONS) expect(AUDIENCE_PACKS[option.value]?.length).toBeGreaterThan(0);
    const options = audienceQuestionOptions([
      { fieldKey: "identity.sector-pack-id", value: "banking-finance", state: "confirmed" },
      { fieldKey: "identity.category", value: "Insurance and news", state: "inferred" },
    ]);
    expect(options).toContain("Personal banking customers");
    expect(options.join(" ")).not.toMatch(/readers/);
  });
});

describe("offer Yes junk", () => {
  it("Yes is never a tappable offer option or Yes-step value", () => {
    const fields = [
      { fieldKey: "identity.sector-pack-id", value: "banking-finance", state: "confirmed" },
      { fieldKey: "audience.primary", value: "Families", state: "confirmed" },
      { fieldKey: "identity.products-services", value: "Yes", state: "inferred" },
    ];
    const offer = askLaterQuestions(fields).find((q) => q.fieldKey === "identity.products-services");
    expect(offer?.options ?? []).not.toContain("Yes");
    expect(yesRightSteps(fields).map((s) => s.value)).not.toContain("Yes");
  });
  it("comma list keeps the real offer segment", () => {
    const steps = yesRightSteps([
      { fieldKey: "audience.primary", value: "Families", state: "confirmed" },
      { fieldKey: "identity.products-services", value: "Yes, Insurance policies", state: "inferred" },
    ]);
    expect(steps.find((s) => s.label === "Offer")?.value).toBe("Insurance policies");
  });
});

describe("PR347 nav/logo offer rejection", () => {
  it("logo/nav/internal values never become offer options", async () => {
    const { cleanSuggestionValue, isTappableSuggestion, suggestedSectorPack } = await import("./value-first");
    for (const junk of ["Logo","Site logo","Main menu","Skip to content","identity.sector-pack-id","banking-finance","Our services","Follow us"])
      expect(cleanSuggestionValue(junk)).toBeUndefined();
    expect(cleanSuggestionValue("Logo, Listed securities")).toBe("Listed securities");
    for (const junk of ["Dental check-ups what Our clinic is only fully equipped need to know today","BOOK NOW VISIT US TODAY CALL US NOW","- Implants - Whitening - Hygiene - Braces","Home, About, Services, Gallery, Contact, Blog, FAQ, Reviews"])
      expect(isTappableSuggestion(junk)).toBe(false);
    expect(cleanSuggestionValue("General dentistry, Implants, Hygiene")).toBe("General dentistry, Implants, Hygiene");
    const f = (value:string) => [{fieldKey:"identity.category",section:"identity",value,state:"inferred"}] as never;
    expect(suggestedSectorPack(f("Stock exchange and listed securities"))).toBe("capital-markets");
    expect(suggestedSectorPack(f("Development bank SME finance"))).toBe("development-bank");
    expect(suggestedSectorPack(f("Financial regulator licensing and supervision"))).toBe("financial-regulation");
    expect(suggestedSectorPack(f("Police force community policing"))).toBe("public-safety");
    expect(suggestedSectorPack(f("Transport authority public transport"))).toBe("public-transport");
  });
});

describe("PR348 sectors + sanitizer", () => {
  it("new packs suggested; internal keys stripped", async () => {
    const { cleanSuggestionValue, suggestedSectorPack } = await import("./value-first");
    expect(cleanSuggestionValue("audience.primary Airport transfers")).toBe("Airport transfers");
    const f = (value:string) => [{fieldKey:"identity.category",section:"identity",value,state:"inferred"}] as never;
    expect(suggestedSectorPack(f("Planning Authority development applications"))).toBe("planning-authority");
    expect(suggestedSectorPack(f("Taxi cab airport transfers"))).toBe("taxi-cab");
    expect(suggestedSectorPack(f("Science council research funding"))).toBe("science-research");
    expect(suggestedSectorPack(f("Hospice palliative care"))).toBe("hospice-care");
    expect(suggestedSectorPack(f("Central bank monetary policy"))).toBe("central-bank");
    expect(suggestedSectorPack(f("Government agency public service"))).toBe("government-public-service");
  });
});

describe("demo sectors pivot UI", () => {
  it("demo sectors first, offer/audience packs", async () => {
    const { SECTOR_TAP_OPTIONS, OFFER_PACKS, audienceQuestionOptions, askLaterQuestions } = await import("./value-first");
    expect(SECTOR_TAP_OPTIONS.slice(1,7).map((o)=>o.value)).toEqual(
      ["hospitality","clinics","real-estate","salons-spas","hotels-experiences","fitness-coaching"]);
    expect(OFFER_PACKS["clinics"]).toContain("Dental treatments");
    const f=(fieldKey:string,value:string)=>({fieldKey,section:"identity",value,state:"inferred"}) as never;
    // Dental audience from identity/category evidence, never from the
    // unconfirmed offer suggestion itself (gaps3 evidence gate).
    expect(audienceQuestionOptions([f("identity.sector-pack-id","clinics"),f("identity.category","Dental clinic")])[0]).toMatch(/dental/i);
    expect(audienceQuestionOptions([f("identity.sector-pack-id","clinics"),f("identity.category","Physiotherapy clinic"),f("identity.products-services","Dental treatments")])[0]).toMatch(/physiotherapy/i);
    const q=askLaterQuestions([f("identity.sector-pack-id","hospitality")]);
    // QA A.3: sector alone evidences no offer template tap.
    expect(q.find((x)=>x.fieldKey==="identity.products-services")).toBeUndefined();
  });
});

describe("offer contamination PR354",()=>{
 it("hair/beauty offer never first tap outside salon/clinic",()=>{
  for(const pack of ["hotels-experiences","hospitality","real-estate"]){
   const q=askLaterQuestions([
    {fieldKey:"identity.sector-pack-id",value:pack,state:"confirmed"},
    {fieldKey:"audience.primary",value:"Local people",state:"confirmed"},
    {fieldKey:"identity.products-services",value:"** Hair Removal, manicure and hair treatments",state:"inferred"},
   ] as never).find(x=>x.fieldKey==="identity.products-services");
   expect(q?.options.join(" ") ?? "").not.toMatch(/hair|manicure/i);
   // QA A.3: contaminated suggestion + no evidence => no tap.
   expect(q).toBeUndefined();
  }
  const salon=askLaterQuestions([
   {fieldKey:"identity.sector-pack-id",value:"salons-spas",state:"confirmed"},
   {fieldKey:"audience.primary",value:"Local clients",state:"confirmed"},
   {fieldKey:"identity.products-services",value:"Hair treatments",state:"inferred"},
  ] as never).find(x=>x.fieldKey==="identity.products-services");
  expect(salon?.options[0]).toBe("Hair treatments");
 });
});

describe("PR368 fresh-proof sector lock",()=>{
 it("clinic hair audience never first tap; hotel boutique preview not salon",()=>{
  const q=askLaterQuestions([
   {fieldKey:"identity.sector-pack-id",value:"clinics",state:"confirmed"},
   {fieldKey:"audience.primary",value:"Hair salon clients",state:"inferred"},
   {fieldKey:"identity.products-services",value:"Dental implants",state:"confirmed"},
  ] as never).find(x=>x.fieldKey==="audience.primary");
  expect(q?.options.join(" ")).not.toMatch(/hair|salon/i);
  const posts=freePosts("Boutique Hotel",[
   {fieldKey:"identity.sector-pack-id",value:"hotels-experiences",state:"confirmed"},
   {fieldKey:"identity.products-services",value:"Spa and salon treatments, boutique rooms",state:"confirmed"},
   {fieldKey:"audience.primary",value:"Couples",state:"confirmed"},
  ] as never);
  expect(posts[0]?.label).toBe("Hero product");
  expect(cleanSuggestionValue("WebSite Dental care")).not.toMatch(/WebSite/);
 });
});

describe("salon sector + clinic offer junk",()=>{
 it("name/domain salon wins, clinic offer junk not first",()=>{
  expect(nameDomainSectorSignal([],{brandName:"Prim and Proper Salon",websiteUrl:"https://primandpropersalon.com.mt"})).toBe("salons-spas");
  expect(suggestedSectorPack([{fieldKey:"identity.category",value:"Hair salon styling",state:"inferred"}] as never,{brandName:"Prim Salon"})).toBe("salons-spas");
  const q=askLaterQuestions([
   {fieldKey:"identity.sector-pack-id",value:"clinics",state:"confirmed"},
   {fieldKey:"audience.primary",value:"Local dental patients",state:"confirmed"},
   {fieldKey:"identity.products-services",value:"Hair styling and beauty treatments",state:"inferred"},
  ] as never).find(x=>x.fieldKey==="identity.products-services");
  expect(q?.options[0]).not.toMatch(/hair|beauty/i);
 });
});
describe("batch2 restaurant audience",()=>{
 it("hotel audience never restaurant tap; restaurant in hotel stays hospitality",()=>{
  const q=askLaterQuestions([
   {fieldKey:"identity.sector-pack-id",value:"hospitality",state:"confirmed"},
   {fieldKey:"audience.primary",value:"Hotel guests and tourists",state:"inferred"},
   {fieldKey:"identity.products-services",value:"Restaurant dining and menus",state:"confirmed"},
  ] as never).find(x=>x.fieldKey==="audience.primary");
  expect(q?.options.join(" ")).not.toMatch(/hotel|tourist|traveller/i);
  expect(suggestedSectorPack([{fieldKey:"identity.category",value:"Restaurant dining menus chef inside a hotel",state:"inferred"}] as never)).toBe("hospitality");
 });
});

describe("GP clinic + offer fallback single path", () => {
  it("doctor/GP name-domain suggests clinics first, not hotels", () => {
    expect(nameDomainSectorSignal([], { brandName: "Dr Borg GP Clinic", websiteUrl: "https://drborggp.com.mt" })).toBe("clinics");
    expect(askLaterQuestions([], { brandName: "Dr Borg GP", websiteUrl: "https://drborggp.com.mt" })[0]?.options[0]).toBe("clinics");
  });
  it("zero-evidence sector templates never tap-confirmable (QA A.3)", () => {
    const hotel = [{ fieldKey: "identity.sector-pack-id", value: "hotels-experiences", state: "confirmed" }, { fieldKey: "identity.products-services", value: "Unknown", state: "inferred" }];
    expect(askLaterQuestions(hotel).find(q => q.fieldKey === "identity.products-services")).toBeUndefined();
    const rest = [{ fieldKey: "identity.sector-pack-id", value: "hospitality", state: "confirmed" }];
    expect(askLaterQuestions(rest).find(q => q.fieldKey === "identity.products-services")).toBeUndefined();
    // Evidenced hotel identity still offers the evidenced tap.
    const evidenced = askLaterQuestions(hotel as never, { brandName: "Palazzo Hotel" })
      .find(q => q.fieldKey === "identity.products-services");
    expect(evidenced?.options[0]).toBe("Hotel stays and rooms");
  });
});

describe("hunter0 offer/sector regressions",()=>{
 it("resort spa hotel first, dental offer first over generic, related products junk",()=>{
  expect(nameDomainSectorSignal([],{brandName:"Azure Resort and Spa",websiteUrl:"https://azureresortspa.com.mt"})).toBe("hotels-experiences");
  expect(suggestedSectorPack([{fieldKey:"identity.category",value:"Resort and spa with rooms and suites",state:"inferred"}] as never)).toBe("hotels-experiences");
  const dental=askLaterQuestions([
   {fieldKey:"identity.sector-pack-id",value:"clinics",state:"confirmed"},
   {fieldKey:"identity.category",value:"Dental clinic",state:"inferred"},
   {fieldKey:"identity.products-services",value:"Clinic appointments and health checks",state:"inferred"},
  ] as never,{brandName:"Smile Dental"}).find(x=>x.fieldKey==="identity.products-services");
  expect(dental?.options[0]).toBe("Dental treatments");
  const salon=askLaterQuestions([
   {fieldKey:"identity.sector-pack-id",value:"salons-spas",state:"confirmed"},
   {fieldKey:"identity.products-services",value:"Related products",state:"inferred"},
  ] as never,{brandName:"Studio Hair Salon"}).find(x=>x.fieldKey==="identity.products-services");
  expect(salon?.options[0]).toBe("Hair and beauty treatments");
  expect(salon?.options.join(" ")).not.toMatch(/related products/i);
  expect(cleanSuggestionValue("Related products")).toBeUndefined();
 });
});
describe("salon contamination gate",()=>{
 it("hotel/real-estate/car audience offer tone never salon taps",async()=>{
  const {isContaminatedAudienceSuggestion,isContaminatedOfferSuggestion,isContaminatedToneSuggestion}=await import("./value-first");
  expect(isContaminatedAudienceSuggestion("Hotel guests and holidaymakers","salons-spas")).toBe(true);
  expect(isContaminatedAudienceSuggestion("Property buyers and landlords","salons-spas")).toBe(true);
  expect(isContaminatedAudienceSuggestion("Car buyers and motorists","salons-spas")).toBe(true);
  expect(isContaminatedOfferSuggestion("Car sales and test drives","salons-spas")).toBe(true);
  expect(isContaminatedOfferSuggestion("Hotel stays and check-in","salons-spas")).toBe(true);
  expect(isContaminatedToneSuggestion("Luxury hotel concierge tone","salons-spas")).toBe(true);
  expect(isContaminatedToneSuggestion("Knowledgeable, straightforward and specification-led, centred on models, ownership and servicing","real-estate")).toBe(true);
  const q=askLaterQuestions([
   {fieldKey:"identity.sector-pack-id",value:"salons-spas",state:"confirmed"},
   {fieldKey:"audience.primary",value:"Hotel guests",state:"inferred"},
   {fieldKey:"identity.products-services",value:"Car sales",state:"inferred"},
   {fieldKey:"voice.tone",value:"Luxury hotel tone",state:"inferred"},
  ] as never);
  expect(q.find(x=>x.fieldKey==="audience.primary")?.options.join(" ")).not.toMatch(/hotel/i);
  expect(q.find(x=>x.fieldKey==="identity.products-services")?.options.join(" ") ?? "").not.toMatch(/car/i);
  expect(q.find(x=>x.fieldKey==="voice.tone")?.options.join(" ")).not.toMatch(/hotel/i);
 });
});
describe("setup photo/offer/tone/headline round",()=>{
 it("restaurant junk offer never Offer step; pack option first",()=>{
  const f=[
   {fieldKey:"identity.sector-pack-id",value:"hospitality",state:"confirmed"},
   {fieldKey:"audience.primary",value:"Local diners",state:"confirmed"},
   {fieldKey:"identity.products-services",value:"Collections, Gifting, Opening Hours, Gift Cards",state:"inferred"},
  ] as never;
  expect(yesRightSteps(f).map(s=>s.label)).not.toContain("Offer");
  const q=askLaterQuestions(f).find(x=>x.fieldKey==="identity.products-services");
  // QA A.3: junk suggestion, no other evidence => no template tap.
  expect(q).toBeUndefined();
 });
 it("restaurant tone contamination dropped from Do and taps",()=>{
  const f=[
   {fieldKey:"identity.sector-pack-id",value:"hospitality",state:"confirmed"},
   {fieldKey:"voice.tone",value:"Luxury hotel resort concierge tone",state:"inferred"},
  ] as never;
  expect(doDont(f).do.join(" ")).not.toMatch(/hotel|resort/i);
  const q=askLaterQuestions(f).find(x=>x.fieldKey==="voice.tone");
  expect(q?.options[0]).toBe("Warm, appetising and local");
  expect(q?.options.join(" ")).not.toMatch(/hotel|resort/i);
 });
 it("long offer list headline clamps to sector phrase <=60",()=>{
  const posts=freePosts("Harbour Club",[
   {fieldKey:"identity.sector-pack-id",value:"hospitality",state:"confirmed"},
   {fieldKey:"identity.products-services",value:"Seasonal tasting menus and chef-led private dining experiences in Valletta Malta",state:"confirmed"},
   {fieldKey:"audience.primary",value:"Local diners",state:"confirmed"},
  ] as never);
  expect(posts).toHaveLength(3);
  for(const p of posts)expect(p.headline.length).toBeLessThanOrEqual(60);
  expect(posts[0]?.headline).toBe("Good food, made to be shared");
 });
 it("specificity: confirmed location+price+CTA in drafts, suggested excluded",()=>{
  const f=[
   {fieldKey:"identity.sector-pack-id",value:"clinics",state:"confirmed"},
   {fieldKey:"identity.products-services",value:"Dental Implants, Orthodontics",state:"confirmed"},
   {fieldKey:"identity.geography",value:"Sliema, Malta",state:"confirmed"},
   {fieldKey:"identity.offers",value:"Dental Implants — EUR 30 (website · 2026-12-21)",state:"confirmed"},
   {fieldKey:"audience.primary",value:"Local patients",state:"confirmed"},
  ] as never;
  const posts=freePosts("ForteDent",f);
  expect(posts[0]?.headline).toMatch(/Sliema/);
  expect(posts[0]?.caption).toMatch(/EUR 30/);
  expect(posts[0]?.why).toContain("(website · 2026-12-21)");
  expect(posts[0]?.cta).toBe("Book an appointment");
 });
 it("specificity wiring: named residual queue uncapped, answer regenerates drafts, TEST guard",()=>{
  const f=[
   {fieldKey:"identity.sector-pack-id",value:"hospitality",state:"confirmed"},
   {fieldKey:"identity.products-services",value:"The Seafood Specialists, rabbit",state:"confirmed"},
   {fieldKey:"audience.primary",value:"Families and groups",state:"confirmed"},
   {fieldKey:"identity.geography",value:"Marsaskala, Malta",state:"inferred"},
   {fieldKey:"identity.offers",value:"Seafood Platter — EUR 34.90 (website · 2026-12-21)",state:"inferred"},
  ] as never;
  const qs=residualQuestions(f);
  // Slice 3: no silent cap at 3 — objective/tone/contact queue
  // behind town/price instead of silently Missing.
  expect(qs.map(q=>q.slot)).toEqual(["location","setMenuPrice","objective","tone","ctaContact"]);
  expect(qs[0]?.question).toBe("Which town are you in?");
  expect(qs[0]?.options).toEqual([]); // free-text town: typed, no candidate (fix-loop5 A.2)
  // Suggested specifics never enter drafts before the owner answers.
  const before=freePosts("TEST Restaurant — 69f6ff9 Tal-Familja",f);
  expect(before.map(p=>p.headline+p.caption).join(" ")).not.toMatch(/Marsaskala|34\.90|TEST|69f6ff9/);
  expect(displayBrandName("TEST Restaurant — 69f6ff9 Tal-Familja")).toBe("Tal-Familja");
  // Answering confirms geography/offers -> drafts regenerate specific.
  const answered=withConfirmedStepValues(f,new Map(qs.map(q=>[q.fieldKey,q.slot==="location"?"Marsaskala, Malta":q.options[0]??"Message us on WhatsApp"])));
  const after=freePosts("TEST Restaurant — 69f6ff9 Tal-Familja",answered as never);
  expect(after).toHaveLength(3);
  expect(after[0]?.headline).toMatch(/Marsaskala/);
  expect(after[0]?.caption).toMatch(/Seafood Platter — EUR 34\.90/);
  expect(after[0]?.why).toContain("Receipt: confirmed offer (website · 2026-12-21)");
  expect(after.map(p=>p.headline+p.caption).join(" ")).not.toMatch(/TEST|69f6ff9/);
  expect(residualQuestions(answered as never)).toEqual([]);
 });
});


describe("draft writer specificity (cf87cff proof regression)",()=>{
 const base=(pack:string,product:string,offers:string,town:string)=>[
  {fieldKey:"identity.sector-pack-id",value:pack,state:"confirmed"},
  {fieldKey:"identity.products-services",value:product,state:"confirmed"},
  {fieldKey:"identity.offers",value:offers,state:"confirmed"},
  {fieldKey:"identity.geography",value:town,state:"confirmed"},
  {fieldKey:"audience.primary",value:"Local clients",state:"confirmed"}];
 it("typed owner price + town enter captions, no TEST leak",()=>{
  const posts=freePosts("TEST Clinic — cf87cff Savina Dental",
   base("clinics","Dental treatments","Paid — initial consultation €50 (owner · 2026-12-21)","Luqa"));
  expect(posts[0]?.caption).toContain("Initial consultation €50");
  expect(posts[0]?.caption).toContain("Luqa");
  expect(JSON.stringify(posts)).not.toContain("TEST");
 });
 it("no-price offer phrase and named service enter copy",()=>{
  const posts=freePosts("1926 Le Soleil",
   base("hotels-experiences","Hotel stays","Direct booking: spa access included, beach club access May to October","Sliema"));
  expect(posts[0]?.caption).toContain("spa access included");
  const salon=freePosts("Hair Haven",
   base("salons-spas","Balayage, hair styling","Balayage — from €80 (owner · 2026-12-21)","Fgura"));
  expect(salon[0]?.headline).toContain("Balayage");
  expect(salon[0]?.caption).toContain("from €80");
 });
 it("owner-confirmed listing enters real-estate copy, sales kept; unprovenanced isolated",()=>{
  const posts=freePosts("SQL Real Estate",
   base("real-estate","Property Sales, Rentals","Penthouse in Paceville, St Julian's for sale — EUR 549,000 (website · 2026-12-21)","Malta"));
  expect(JSON.stringify(posts)).toContain("549,000");
  expect(JSON.stringify(posts).toLowerCase()).toContain("property sales and rentals");
  const unproven=freePosts("Lea Properties",
   base("real-estate","Property sales","Featured Marsascala penthouse — €450,000","Marsascala"));
  expect(JSON.stringify(unproven)).not.toContain("450,000");
 });
});

describe("gaps2: suggestion quality + copy suppression + typed town", () => {
 it("Gululu: café/brunch/bakery and restaurant menu never first; clean default first", () => {
  const gululu = [
   { fieldKey: "identity.sector-pack-id", value: "hospitality", state: "confirmed" },
   { fieldKey: "identity.description", value: "Traditional Maltese restaurant, rabbit and seafood", state: "inferred" },
   { fieldKey: "identity.products-services", value: "Café, brunch and bakery", state: "inferred" },
  ];
  const options = offerQuestionOptions(gululu, { brandName: "Gululu" });
  expect(options[0]).toBe("Restaurant dining and menus");
  expect(options).not.toContain("Café, brunch and bakery");
  const nav = offerQuestionOptions([
   { fieldKey: "identity.sector-pack-id", value: "hospitality", state: "confirmed" },
   { fieldKey: "identity.products-services", value: "restaurant menu", state: "inferred" },
  ], { brandName: "Gululu" });
  // QA A.3: the junk suggestion cannot evidence a template tap.
  expect(nav).toEqual([]);
 });
 it("audience junk never first; clean sector audience first", () => {
  const qs = askLaterQuestions([
   { fieldKey: "identity.sector-pack-id", value: "real-estate", state: "confirmed" },
   { fieldKey: "audience.primary", value: "People cooking for property viewings", state: "inferred" },
  ]);
  const audience = qs.find((q) => q.fieldKey === "audience.primary");
  expect(audience?.options[0]).toBe("Buyers and sellers");
  expect(audience?.options.join(" ")).not.toMatch(/cooking for/);
 });
 it("not-stated offer wording never reaches draft copy", () => {
  const posts = freePosts("Gululu", [
   { fieldKey: "identity.sector-pack-id", value: "hospitality", state: "confirmed" },
   { fieldKey: "identity.products-services", value: "Maltese rabbit, seafood", state: "confirmed" },
   { fieldKey: "identity.offers", value: "No set menu price stated on website", state: "confirmed" },
   { fieldKey: "identity.geography", value: "St Julian’s, Malta", state: "confirmed" },
  ]);
  expect(JSON.stringify(posts)).not.toMatch(/not stated/i);
  expect(posts[0]?.headline).toContain("St Julian's");
 });
 it("Across Malta geography reads naturally; confirmed town beats inferred Malta in ask-later", () => {
  const posts = freePosts("ERA Malta", [
   { fieldKey: "identity.sector-pack-id", value: "real-estate", state: "confirmed" },
   { fieldKey: "identity.products-services", value: "Property sales and rentals", state: "confirmed" },
   { fieldKey: "identity.geography", value: "Across Malta", state: "confirmed" },
  ]);
  expect(posts[0]?.caption).toContain("across Malta");
  expect(posts[0]?.caption).not.toContain("in Across Malta");
  const qs = askLaterQuestions([
   { fieldKey: "identity.geography", value: "Malta", state: "inferred" },
   { fieldKey: "identity.geography", value: "St Julian's, Malta", state: "confirmed" },
  ]);
  expect(qs.find((q) => q.fieldKey === "identity.geography")).toBeUndefined();
 });
});

describe("gaps3 offer-first identity gate + branch pick", () => {
  const f = (fieldKey: string, value: string, state = "inferred") =>
    ({ fieldKey, section: "identity", value, state }) as never;
  it("physio clinic never Dental first (suggestion cannot evidence itself)", () => {
    const options = offerQuestionOptions([
      f("identity.sector-pack-id", "clinics", "confirmed"),
      f("identity.category", "Physiotherapy clinic"),
      f("identity.products-services", "Dental treatments"),
    ], { brandName: "Physio Clinic Malta" });
    expect(options[0]).toBe("Physiotherapy and rehabilitation");
    expect(options).not.toContain("Dental treatments");
  });
  it("restaurant never Café/brunch; café-primary evidenced café first", () => {
    const restaurant = offerQuestionOptions([
      f("identity.sector-pack-id", "hospitality", "confirmed"),
      f("identity.category", "Restaurant dining Mellieha brunch menu"),
      f("identity.products-services", "Café, brunch and bakery"),
    ], { brandName: "one80" });
    expect(restaurant[0]).toBe("Restaurant dining and menus");
    expect(restaurant).not.toContain("Café, brunch and bakery");
    const cafe = offerQuestionOptions([
      f("identity.sector-pack-id", "hospitality", "confirmed"),
      f("identity.category", "Cafe coffee brunch"),
    ], { brandName: "Sunny Cafe" });
    expect(cafe[0]).toMatch(/caf/i);
  });
  it("barber never Nails first; whole-category expertise in drafts", () => {
    const options = offerQuestionOptions([
      f("identity.sector-pack-id", "salons-spas", "confirmed"),
      f("identity.category", "Barbershop grooming"),
      f("identity.products-services", "Nails, barbering and grooming"),
    ], { brandName: "D'Joker Barber" });
    expect(options[0]).toBe("Barbering and grooming");
    expect(options.join(" ")).not.toMatch(/^Nails/);
    const posts = freePosts("D'Joker Barber", [
      f("identity.sector-pack-id", "salons-spas", "confirmed"),
      f("identity.category", "Barbershop", "confirmed"),
      f("identity.products-services", "Nails, barbering and grooming", "confirmed"),
      f("audience.primary", "Local clients", "confirmed"),
    ]);
    expect(posts[0]?.headline).toContain("Barbering and grooming");
    expect(posts[0]?.why).toContain("barbering and grooming");
    expect(posts.map((p) => p.headline).join(" ")).not.toMatch(/Nails/);
  });
  it("branch pick from placesFallback prop and persisted field; confirmed geography hides it", () => {
    const places = { status: "branch-pick", mode: "mock-shadow",
      attribution: "Source: Google Places mock/shadow fixture (not live data) — owner must confirm before use.",
      branchOptions: [
        { placeId: "a", name: "Clinic", address: "Mosta, Malta", locality: "Mosta", category: "Clinic", score: 90 },
        { placeId: "b", name: "Clinic", address: "Sliema, Malta", locality: "Sliema", category: "Clinic", score: 88 },
      ] };
    expect(branchPickOptions([], places).options).toEqual(["Mosta, Malta", "Sliema, Malta"]);
    expect(branchPickOptions([f("identity.branch-options", "San Gwann, Malta | Siggiewi, Malta")]).options)
      .toEqual(["San Gwann, Malta", "Siggiewi, Malta"]);
    expect(branchPickOptions([f("identity.geography", "Mosta, Malta", "confirmed")], places).options).toEqual([]);
    expect(branchPickOptions([], { branchOptions: [places.branchOptions[0]!] }).options).toEqual(["Mosta, Malta"]); // single Places suggestion visible (final proof)
  });
});
