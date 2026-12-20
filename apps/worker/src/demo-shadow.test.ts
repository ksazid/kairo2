import { describe, expect, it } from "vitest";
import { evergreenAnchoredCandidates, type HunterRunInput } from "./hunter";
// @ts-ignore cross-app shadow import
import { suggestedSectorPack, audienceQuestionOptions, OFFER_PACKS } from "../../ui/lib/value-first";

const F: Array<[string,string,string,string,RegExp]> = [
 // sector, name, category/offer text, audience keyword, pillar regex
 ["clinics","Smile Dental Malta","Dental clinic implants whitening","dental",/dental|implant|whitening/i],
 ["clinics","Glow Aesthetics","Aesthetic clinic skin laser treatments","aesthetics",/aesthetic|skin/i],
 ["clinics","PhysioWorks Malta","Physiotherapy clinic rehabilitation","patients",/physio|recovery/i],
 ["clinics","Family Medical Clinic","Medical clinic health checks","patients",/clinic|health|patient/i],
 ["clinics","Orthodontic Centre Malta","Dental orthodontics braces","dental",/dental/i],
 ["clinics","Skin Clinic Malta","Aesthetic skin clinic facials","aesthetics",/aesthetic|skin/i],
 ["clinics","Dental Studio Gozo","Dentist dental hygiene","dental",/dental/i],
 ["clinics","Wellness Clinic Malta","Healthcare clinic appointments","patients",/clinic|patient/i],
 ["hotels-experiences","Harbour Hotel Malta","Hotel rooms spa breakfast","travellers",/stay|weekend|guest/i],
 ["hotels-experiences","Blue Lagoon Tours","Boat tours experiences excursions","travellers",/visit|visitor/i],
 ["hotels-experiences","Palazzo Guesthouse","Guesthouse accommodation Valletta","travellers",/stay|guest/i],
 ["hotels-experiences","Island Resort Malta","Resort hotel pool dining","travellers",/stay|weekend/i],
 ["hotels-experiences","Dive Experience Malta","Diving experiences tours","travellers",/visit|visitor/i],
 ["hotels-experiences","Boutique Hotel Mdina","Boutique hotel accommodation","travellers",/stay|guest/i],
 ["hotels-experiences","Heritage Attraction Malta","Visitor attraction experiences tours","travellers",/visit|visitor/i],
 ["hotels-experiences","Seaside Hotel Malta","Hotel accommodation sea view","travellers",/stay|weekend/i],
 ["hospitality","Olive Restaurant","Restaurant dining seasonal menus","diners",/menu|table|chef/i],
 ["hospitality","Corner Cafe Malta","Café brunch bakery coffee","café",/coffee|brunch|cafe/i],
 ["hospitality","Harbour Bistro","Bistro restaurant dining","diners",/menu|table/i],
 ["hospitality","Morning Bakery Cafe","Bakery café coffee brunch","café",/coffee|brunch/i],
 ["hospitality","Trattoria Malta","Restaurant Italian dining menus","diners",/menu|chef/i],
 ["hospitality","Brunch House Malta","Café brunch coffee","café",/brunch|coffee/i],
 ["hospitality","Seafood Restaurant Malta","Restaurant seafood dining","diners",/menu|table/i],
 ["hospitality","Patisserie Malta","Patisserie café bakery cakes","café",/coffee|brunch|cafe/i],
 ["real-estate","Island Estates","Real estate property sales","Buyers",/buying|selling/i],
 ["real-estate","Rent Malta Homes","Estate agency lettings rentals tenants","Buyers",/renting|landlord|moving/i],
 ["real-estate","Valletta Property Group","Real estate sales valuations","Buyers",/buying|selling/i],
 ["real-estate","Gozo Homes Agency","Estate agency property sales","Buyers",/buying|neighbourhood/i],
 ["real-estate","Lettings Malta","Property lettings rentals","Buyers",/renting|landlord/i],
 ["real-estate","Prime Estates Malta","Real estate luxury property sales","Buyers",/buying|selling/i],
 ["real-estate","Home Finders Malta","Estate agency sales lettings","Buyers",/buying|selling|renting/i],
 ["real-estate","Coastal Properties Malta","Real estate property rentals sales","Buyers",/buying|renting/i],
 ["salons-spas","Studio Hair Malta","Hair salon colour styling","clients",/hair|colour/i],
 ["salons-spas","Serenity Spa Malta","Spa massage facial wellness","clients",/spa|massage|self-care/i],
 ["salons-spas","Sharp Barber Malta","Barbershop beard fade cuts","clients",/barber|grooming|cut/i],
 ["salons-spas","Polish Nail Studio","Nail salon manicure pedicure","clients",/nail|manicure/i],
 ["salons-spas","Beauty Room Malta","Beauty salon facial treatments","clients",/spa|facial|self-care|hair/i],
 ["salons-spas","Hair Lab Gozo","Hair salon styling colour","clients",/hair/i],
 ["fitness-coaching","Core Pilates Malta","Pilates studio classes mobility","Beginners",/pilates|mobility/i],
 ["fitness-coaching","Iron Gym Malta","Gym fitness membership classes","clients",/gym|training|member/i],
 ["fitness-coaching","Yoga Flow Malta","Yoga studio classes","Beginners",/pilates|yoga|mobility|class/i],
 ["fitness-coaching","PT Coach Malta","Personal training fitness coaching","clients",/personal training|strength|coach/i],
 ["fitness-coaching","Strength Club Malta","Gym strength training fitness","clients",/gym|training/i],
 ["fitness-coaching","Reformer Studio Malta","Pilates reformer classes","Beginners",/pilates|class/i],
];

describe("demo sectors shadow 85%", () => {
  it("scores", () => {
    const per: Record<string,{pass:number,total:number,fails:string[]}> = {};
    for (const [sector,name,offer,audKw,re] of F) {
      const fields=[{fieldKey:"identity.category",section:"identity",value:offer,state:"inferred"},
        {fieldKey:"identity.products-services",section:"identity",value:offer,state:"inferred"}] as never[];
      const suggested=suggestedSectorPack(fields);
      const aud=audienceQuestionOptions([{fieldKey:"identity.sector-pack-id",section:"identity",value:sector,state:"inferred"},...fields] as never[]);
      const input:HunterRunInput={accountId:"a",brand:{workspaceId:"w",brandId:"b",contextVersion:"v",brandName:name,audience:aud[0]},
        intelligenceProfile:{sectorPackId:sector as never,geographies:["Malta"],languages:["English"],audiences:[aud[0]!],topics:[],excludedTopics:[],goals:[],websiteUrl:"https://example.mt/",confirmedFacts:[offer]}};
      const {candidates}=evergreenAnchoredCandidates(input);
      const checks:Array<[string,boolean]> = [
        ["sector-suggested", suggested===sector],
        ["audience-pack", aud.join(" ").toLowerCase().includes(audKw.toLowerCase())],
        ["offer-pack", Boolean(OFFER_PACKS[sector]?.length)],
        ["evergreen-3", candidates.length===3],
        ["pillar-relevant", re.test(candidates.map(c=>`${c.title} ${c.topic}`).join(" "))],
        ["malta-titles", candidates.every(c=>c.title.includes("Malta"))],
        ["no-leak-claim", candidates.every(c=>!/audience\.|identity\.|guaranteed|miracle|€/i.test(c.title))],
        ["distinct-titles", new Set(candidates.map(c=>c.title)).size===3],
      ];
      per[sector]??={pass:0,total:0,fails:[]};
      for(const [k,ok] of checks){per[sector].total++; if(ok)per[sector].pass++; else per[sector].fails.push(`${name}:${k} suggested=${suggested} aud=${aud[0]} titles=${candidates.map(c=>c.title).join(" | ")}`);}
    }
    let P=0,T=0;
    for(const [s,v] of Object.entries(per)){P+=v.pass;T+=v.total;console.log(`SHADOW ${s} ${v.pass}/${v.total} ${(100*v.pass/v.total).toFixed(1)}% fails=${JSON.stringify(v.fails)}`);}
    console.log(`SHADOW TOTAL ${P}/${T} ${(100*P/T).toFixed(1)}% brands=${F.length}`);
    expect(P/T).toBeGreaterThanOrEqual(0.85);
    for(const v of Object.values(per)) expect(v.pass/v.total).toBeGreaterThanOrEqual(0.85);
  });
});

describe("demo adversarial onboarding+hunter", () => {
  it("junk/generic/external gates", async () => {
    const { deterministicFallbackCandidates, cleanAnchoredValue, sanitizeHunterTitle } = await import("./hunter");
    const { cleanSuggestionValue } = await import("../../ui/lib/value-first");
    let pass=0,total=0; const fails:string[]=[];
    const chk=(name:string,ok:boolean)=>{total++; if(ok)pass++; else fails.push(name);};
    for (const junk of ["Yes","Logo","Main menu","audience.primary","identity.sector-pack-id","Services people book","Home"])
      chk(`junk:${junk}`, cleanAnchoredValue(junk)===undefined || junk==="Services people book" ? cleanSuggestionValue(junk)===undefined : false);
    chk("sanitize", !/audience\.|identity\./.test(sanitizeHunterTitle("audience.primary Dental identity.sector Malta")));
    const mk=(pack:string,offer:string):HunterRunInput=>({accountId:"a",brand:{workspaceId:"w",brandId:"b",contextVersion:"v",brandName:"Demo Malta",audience:"Local clients"},
      intelligenceProfile:{sectorPackId:pack as never,geographies:["Malta"],languages:["English"],audiences:["Local clients"],topics:[],excludedTopics:[],goals:[],websiteUrl:"https://example.mt/",confirmedFacts:[offer]}});
    const ev=(title:string,summary:string,id:string)=>({title,summary,sourceUrl:`https://timesofmalta.com/${id}`,platform:"rss",publisher:"ToM",retrievedAt:new Date().toISOString(),provider:"rss"});
    // sensitive/miracle external rejected per demo sector
    chk("clinic-miracle", deterministicFallbackCandidates(mk("clinics","Dental implants"),[ev("Malta dental implants miracle guaranteed results","Dental implants clinic Malta","m1")]).length===0);
    chk("hotel-crime", deterministicFallbackCandidates(mk("hotels-experiences","Hotel rooms"),[ev("Malta hotel guest arrested after crime","Hotel rooms Malta guests","m2")]).length===0);
    chk("restaurant-death", deterministicFallbackCandidates(mk("hospitality","Restaurant menus"),[ev("Malta restaurant chef death announced","Restaurant menus dining Malta","m3")]).length===0);
    chk("estate-fraud", deterministicFallbackCandidates(mk("real-estate","Property sales"),[ev("Malta property sales fraud scam warning","Property sales real estate Malta","m4")]).length===0);
    chk("gym-accident", deterministicFallbackCandidates(mk("fitness-coaching","Gym classes"),[ev("Malta gym member accident crash outside","Gym fitness classes Malta","m5")]).length===0);
    // relevant external kept at least sometimes (strict)
    const kept=deterministicFallbackCandidates(mk("clinics","Dental implants"),[ev("Malta dental implants clinic guidance for patients","Dental implants treatment guidance Malta clinic patients","k1")]);
    chk("clinic-relevant-kept", kept.length>0);
    // generic fallback evergreen 3
    chk("generic-3", evergreenAnchoredCandidates(mk("generic","Local services")).candidates.length===3);
    // no-website honest 0 (not fabricated)
    const noWeb=mk("clinics","Dental implants"); delete (noWeb.intelligenceProfile as any).websiteUrl;
    chk("no-website-evergreen-3", evergreenAnchoredCandidates(noWeb).candidates.length===3);
    console.log(`SHADOW-ADVERSARIAL ${pass}/${total} ${(100*pass/total).toFixed(1)}% fails=${JSON.stringify(fails)}`);
    expect(pass/total).toBeGreaterThanOrEqual(0.85);
  });
});

describe("demo sectors Malta+UAE+India shadow", () => {
  it("geo scores", () => {
    const geos: Array<[string,string]> = [["Malta","Malta"],["UAE","UAE"],["India","India"]];
    const sectors: Array<[string,string,string,RegExp]> = [
      ["clinics","Dental Clinic","Dental clinic implants whitening",/dental/i],
      ["hotels-experiences","Harbour Hotel","Hotel rooms spa breakfast",/stay|guest|weekend/i],
      ["hospitality","Olive Restaurant","Restaurant dining menus",/menu|table|chef/i],
      ["real-estate","Island Estates","Real estate property sales",/buying|selling/i],
      ["salons-spas","Studio Hair","Hair salon colour styling",/hair/i],
      ["fitness-coaching","Core Pilates","Pilates studio classes",/pilates|class/i],
    ];
    const per: Record<string,{pass:number,total:number,fails:string[]}>={};
    for (const [geo,place] of geos) for (const [sector,name,offer,re] of sectors) {
      const fields=[{fieldKey:"identity.category",section:"identity",value:offer,state:"inferred"}] as never[];
      const suggested=suggestedSectorPack(fields);
      const input:HunterRunInput={accountId:"a",brand:{workspaceId:"w",brandId:"b",contextVersion:"v",brandName:`${name} ${geo}`,audience:"Local clients"},
        intelligenceProfile:{sectorPackId:sector as never,geographies:[geo],languages:["English"],audiences:["Local clients"],topics:[],excludedTopics:[],goals:[],websiteUrl:"https://example.com/",confirmedFacts:[offer]}};
      const {candidates}=evergreenAnchoredCandidates(input);
      const checks:[string,boolean][]=[
        ["sector",suggested===sector],["evergreen3",candidates.length===3],
        ["pillar",re.test(candidates.map(c=>`${c.title} ${c.topic}`).join(" "))],
        ["place-title",candidates.every(c=>c.title.includes(place))],
        ["no-wrong-place",geo==="Malta"||candidates.every(c=>!/\bin Malta\b/.test(c.title))],
        ["no-leak",candidates.every(c=>!/audience\.|identity\./.test(c.title))],
      ];
      per[geo]??={pass:0,total:0,fails:[]};
      for(const [k,ok] of checks){per[geo].total++; if(ok)per[geo].pass++; else per[geo].fails.push(`${sector}:${k} titles=${candidates.map(c=>c.title).join("|")}`);}
    }
    let P=0,T=0;
    for(const [g,v] of Object.entries(per)){P+=v.pass;T+=v.total;console.log(`SHADOW-GEO ${g} ${v.pass}/${v.total} ${(100*v.pass/v.total).toFixed(1)}% fails=${JSON.stringify(v.fails)}`);}
    console.log(`SHADOW-GEO TOTAL ${P}/${T} ${(100*P/T).toFixed(1)}%`);
    expect(P/T).toBeGreaterThanOrEqual(0.85);
  });
});

describe("PR350 proof defects: hotel/clinic/garbled/duplicate", () => {
  it("geo defect scores", async () => {
    const { deterministicFallbackCandidates, isGarbledHunterTitle } = await import("./hunter");
    const { cleanSuggestionValue } = await import("../../ui/lib/value-first");
    const geos = ["Malta", "UAE", "India"];
    const per: Record<string,{pass:number,total:number,fails:string[]}> = {};
    for (const geo of geos) {
      let pass = 0, total = 0; const fails: string[] = [];
      const chk = (name: string, ok: boolean) => { total++; if (ok) pass++; else fails.push(name); };
      const fld = (pack: string, core: string) => [
        { fieldKey: "identity.sector-pack-id", section: "identity", value: pack, state: "inferred" },
        { fieldKey: "identity.category", section: "identity", value: core, state: "inferred" },
        { fieldKey: "identity.products-services", section: "identity", value: core, state: "inferred" },
      ] as never[];
      // Hotel bot-block: inferred dining pack, core says hotel.
      const hotelFields = fld("hospitality", `Boutique hotel accommodation rooms dining restaurant menu ${geo}`);
      chk("hotel-lock", suggestedSectorPack(hotelFields) === "hotels-experiences");
      chk("hotel-audience", /traveller|families visiting/i.test(audienceQuestionOptions(hotelFields).join(" ")) && !/diners/i.test(audienceQuestionOptions(hotelFields).join(" ")));
      // Clinic salon skew: inferred salon pack, core says dental clinic.
      const clinicFields = fld("salons-spas", `Dental clinic implants hair salon facial beauty ${geo}`);
      chk("clinic-lock", suggestedSectorPack(clinicFields) === "clinics");
      chk("clinic-audience", /dental patients/i.test(audienceQuestionOptions(clinicFields).join(" ")));
      const mk = (pack: string, offer: string, audience: string, existing?: string[]): HunterRunInput => ({
        accountId: "a", brand: { workspaceId: "w", brandId: "b", contextVersion: "v", brandName: `Demo ${geo}`, audience },
        ...(existing ? { existingOpportunityTitles: existing } : {}),
        intelligenceProfile: { sectorPackId: pack as never, geographies: [geo], languages: ["English"], audiences: [audience], topics: [], excludedTopics: [], goals: [], websiteUrl: "https://example.com/", confirmedFacts: [offer] },
      });
      const hotel = evergreenAnchoredCandidates(mk("hotels-experiences", "Restaurant dining menus chef brunch", "Local diners"));
      chk("hotel-evergreen-3", hotel.candidates.length === 3);
      chk("hotel-no-dining", hotel.candidates.every(c => !/dining|restaurant|menu|chef|brunch|diners/i.test(`${c.title} ${c.topic} ${c.rationale}`)));
      chk("hotel-place", hotel.candidates.every(c => c.title.includes(geo)));
      const clinic = evergreenAnchoredCandidates(mk("clinics", "Hair salon nails manicure dental implants", "Hair clients"));
      chk("clinic-evergreen-3", clinic.candidates.length === 3);
      chk("clinic-no-salon", clinic.candidates.every(c => !/hair salon|manicure|nail care|barber/i.test(`${c.title} ${c.topic}`)));
      // Garbled scraped titles rejected everywhere.
      for (const g of ["Home | Rooms | Dining | Book Now", "CafÃ© Ã©Ã© menuuuu", "BestHotelRoomsMaltaBookNowDirectOffers", "� � � offers", "&#x27; &#x27; &#x27; deals"])
        chk(`garbled:${g.slice(0,12)}`, isGarbledHunterTitle(g) || cleanSuggestionValue(g) === undefined);
      const ev = (title: string, id: string) => ({ title, summary: `Dental implants clinic ${geo} patients guidance`, sourceUrl: `https://example.com/${id}`, platform: "rss", publisher: "X", retrievedAt: new Date().toISOString(), provider: "rss" });
      const fb = deterministicFallbackCandidates(mk("clinics", "Dental implants", "Local patients"),
        [ev(`Home | Dental | Implants | Book ${geo}`, "g1"), ev(`Dental implants guidance for patients in ${geo}`, "k1"), ev(`Dental implants guidance for patients in ${geo}`, "k2")]);
      chk("fallback-garbled-out", fb.every(c => !c.title.includes("|")));
      chk("fallback-dedupe", new Set(fb.map(c => c.title.toLowerCase())).size === fb.length && fb.length === 1);
      // Duplicate Hunter retry: evergreen rotates to fresh titles.
      const first = evergreenAnchoredCandidates(mk("hotels-experiences", "Hotel rooms stays", "Travellers"));
      const retry = evergreenAnchoredCandidates(mk("hotels-experiences", "Hotel rooms stays", "Travellers", first.candidates.map(c => c.title)));
      chk("retry-fresh-3", retry.candidates.length === 3 && retry.candidates.every(c => !first.candidates.some(f => f.title === c.title)));
      chk("retry-distinct", new Set(retry.candidates.map(c => c.title)).size === 3);
      per[geo] = { pass, total, fails };
      console.log(`SHADOW-DEFECTS ${geo} ${pass}/${total} ${(100*pass/total).toFixed(1)}% fails=${JSON.stringify(fails)}`);
    }
    let P = 0, T = 0;
    for (const v of Object.values(per)) { P += v.pass; T += v.total; expect(v.pass / v.total).toBeGreaterThanOrEqual(0.85); }
    console.log(`SHADOW-DEFECTS TOTAL ${P}/${T} ${(100*P/T).toFixed(1)}%`);
    expect(P / T).toBeGreaterThanOrEqual(0.85);
  });
});

describe("held-out real-fetched Malta+UAE+India demo sectors", () => {
  it("heldout scores per sector and geo", async () => {
    const { HELDOUT } = await import("./demo-heldout-corpus");
    const { truncateTargetAudience, isNearDuplicateHunterTitle, nameDomainSectorSignal: _nd } = await import("./hunter").then(async (h) => ({
      ...h,
      // @ts-ignore cross-app shadow import
      nameDomainSectorSignal: (await import("../../ui/lib/value-first")).nameDomainSectorSignal,
    }));
    const AUD_KW: Record<string, RegExp> = {
      "clinics": /dental patients/i, "hotels-experiences": /travellers/i,
      "hospitality": /diners/i, "real-estate": /buyers/i,
      "fitness-coaching": /clients|members|beginners/i,
    };
    const PILLAR: Record<string, RegExp> = {
      "clinics": /dental|clinic|patient|health/i,
      "hotels-experiences": /stay|guest|weekend|visit/i,
      "hospitality": /menu|table|chef|dining/i,
      "real-estate": /buying|selling|renting|landlord|moving|home|property/i,
      "fitness-coaching": /gym|training|member|class|fitness/i,
    };
    const LEAK: Record<string, [string, string]> = {
      // wrong inferred pack + scraped leakage text a bot-blocked site returns
      "hotels-experiences": ["hospitality", "Restaurant dining menus chef brunch local diners"],
      "real-estate": ["hospitality", "Restaurant dining menus chef brunch local diners"],
      "hospitality": ["hotels-experiences", "Hotel rooms accommodation stays travellers"],
      "clinics": ["salons-spas", "Hair salon nails manicure beauty treatments"],
      "fitness-coaching": ["salons-spas", "Hair salon nails manicure beauty treatments"],
    };
    const perSector: Record<string, { pass: number; total: number; fails: string[] }> = {};
    const perGeo: Record<string, { pass: number; total: number; fails: string[] }> = {};
    const bump = (bag: Record<string, { pass: number; total: number; fails: string[] }>, key: string, name: string, ok: boolean, detail: string) => {
      bag[key] ??= { pass: 0, total: 0, fails: [] };
      bag[key].total++;
      if (ok) bag[key].pass++; else bag[key].fails.push(`${name}:${detail}`);
    };
    for (const b of HELDOUT) {
      const ctx = { brandName: b.name, websiteUrl: b.url };
      const fld = (pack: string | undefined, core: string, state = "inferred") => [
        ...(pack ? [{ fieldKey: "identity.sector-pack-id", section: "identity", value: pack, state }] : []),
        { fieldKey: "identity.category", section: "identity", value: b.category, state: "inferred" },
        { fieldKey: "identity.products-services", section: "identity", value: core, state: "inferred" },
      ] as never[];
      const fetchedFields = fld(undefined, `${b.title} ${b.offerings}`);
      const aud = audienceQuestionOptions(fld(b.sector, b.offerings), ctx);
      const mk = (over: Partial<HunterRunInput> = {}, profileOver: Record<string, unknown> = {}): HunterRunInput => ({
        accountId: "a",
        brand: { workspaceId: "w", brandId: "b", contextVersion: "v", brandName: b.name, audience: aud[0] },
        intelligenceProfile: {
          sectorPackId: b.sector as never, geographies: [b.geo], languages: ["English"],
          audiences: [aud[0]!], topics: [], excludedTopics: [], goals: [],
          websiteUrl: b.url, confirmedFacts: [b.offer, b.offerings], ...profileOver,
        } as never,
        ...over,
      });
      const run1 = evergreenAnchoredCandidates(mk()).candidates;
      const bare = b.url.replace(/^https?:\/\//, "");
      const bareRun = evergreenAnchoredCandidates(mk({}, { websiteUrl: bare })).candidates;
      const longRun = evergreenAnchoredCandidates({
        ...mk(),
        brand: { workspaceId: "w", brandId: "b", contextVersion: "v", brandName: b.name, audience: b.longAudience },
        intelligenceProfile: { ...(mk().intelligenceProfile as object), audiences: [b.longAudience] } as never,
      }).candidates;
      const run2 = evergreenAnchoredCandidates(mk({ existingOpportunityTitles: run1.map((c) => c.title) })).candidates;
      const run3 = evergreenAnchoredCandidates(mk({ existingOpportunityTitles: [...run1, ...run2].map((c) => c.title) })).candidates;
      const blocked = suggestedSectorPack([] as never[], ctx);
      const [leakPack, leakText] = LEAK[b.sector]!;
      const leakFields = [
        { fieldKey: "identity.sector-pack-id", section: "identity", value: leakPack, state: "inferred" },
        { fieldKey: "identity.category", section: "identity", value: leakText, state: "inferred" },
        { fieldKey: "identity.products-services", section: "identity", value: leakText, state: "inferred" },
      ] as never[];
      const host = new URL(b.url).hostname;
      const checks: Array<[string, boolean, string]> = [
        ["sector-fetched", suggestedSectorPack(fetchedFields, ctx) === b.sector, `got=${suggestedSectorPack(fetchedFields, ctx)}`],
        ["sector-blocked", b.signal ? blocked === b.sector : blocked === b.sector || blocked === "generic", `got=${blocked} signal=${b.signal}`],
        ["confirmed-wins", suggestedSectorPack(fld(b.sector, leakText, "confirmed"), ctx) === b.sector, "confirmed sector overridden"],
        ["blocked-leakage-or-nosignal", b.signal
          ? suggestedSectorPack(leakFields, ctx) === b.sector
          : _nd([] as never[], ctx) === undefined,
          `got=${suggestedSectorPack(leakFields, ctx)} signal=${_nd([] as never[], ctx)}`],
        ["audience-pack", AUD_KW[b.sector]!.test(aud.join(" ")), `aud=${aud.join("|")}`],
        ["evergreen-3", run1.length === 3, `n=${run1.length}`],
        ["evergreen-bare-domain-3", bareRun.length === 3, `n=${bareRun.length} bare=${bare}`],
        ["anchored-own-domain", run1.every((c) => new URL(c.sourceUrl).hostname === host), run1.map((c) => c.sourceUrl).join("|")],
        ["pillar-relevant", PILLAR[b.sector]!.test(run1.map((c) => `${c.title} ${c.topic}`).join(" ")), run1.map((c) => c.title).join(" | ")],
        ["place-title", run1.every((c) => c.title.includes(b.geo))
          && (b.geo === "Malta" || run1.every((c) => !/\bMalta\b/.test(c.title))), run1.map((c) => c.title).join(" | ")],
        ["no-leak-garble", run1.every((c) => !/audience\.|identity\.|\||€|₹|\bAED\b|guaranteed|miracle/i.test(c.title)), run1.map((c) => c.title).join(" | ")],
        ["targetAudience-truncated", longRun.length === 3 && longRun.every((c) =>
          Boolean(c.targetAudience) && c.targetAudience!.split(/\s+/).length <= 14 && c.targetAudience!.length <= 120
          && b.longAudience.toLowerCase().replace(/[^a-z0-9 ]/g, "").includes(c.targetAudience!.split(/\s+/).slice(0, 3).join(" ").toLowerCase().replace(/[^a-z0-9 ]/g, ""))),
          longRun.map((c) => c.targetAudience).join(" | ")],
        ["near-dup-rotation", run2.length === 3 && run3.length === 3
          && run2.every((c) => !isNearDuplicateHunterTitle(c.title, run1.map((x) => x.title)))
          && run3.every((c) => !isNearDuplicateHunterTitle(c.title, [...run1, ...run2].map((x) => x.title))),
          `r2=${run2.map((c) => c.title).join(" | ")} r3=${run3.map((c) => c.title).join(" | ")}`],
        ["distinct-titles", new Set(run1.map((c) => c.title)).size === 3, run1.map((c) => c.title).join(" | ")],
      ];
      for (const [k, ok, detail] of checks) {
        bump(perSector, b.sector, b.name, ok, `${k} ${detail}`);
        bump(perGeo, b.geo, b.name, ok, `${k} ${detail}`);
      }
      console.log(`HELDOUT ${b.geo} ${b.sector} ${b.name} titles=${JSON.stringify(run1.map((c) => c.title))}`);
    }
    let P = 0, T = 0;
    for (const [s, v] of Object.entries(perSector)) { P += v.pass; T += v.total; console.log(`HELDOUT-SECTOR ${s} ${v.pass}/${v.total} ${(100 * v.pass / v.total).toFixed(1)}% fails=${JSON.stringify(v.fails)}`); }
    for (const [g, v] of Object.entries(perGeo)) console.log(`HELDOUT-GEO ${g} ${v.pass}/${v.total} ${(100 * v.pass / v.total).toFixed(1)}% fails=${JSON.stringify(v.fails)}`);
    console.log(`HELDOUT TOTAL ${P}/${T} ${(100 * P / T).toFixed(1)}% brands=${HELDOUT.length}`);
    expect(P / T).toBeGreaterThanOrEqual(0.85);
    for (const v of Object.values(perSector)) expect(v.pass / v.total).toBeGreaterThanOrEqual(0.85);
    for (const v of Object.values(perGeo)) expect(v.pass / v.total).toBeGreaterThanOrEqual(0.85);
  });

  it("unit: truncate, near-duplicate, alias evergreen, name/domain", async () => {
    const { truncateTargetAudience, hunterTitleSimilarity, isNearDuplicateHunterTitle } = await import("./hunter");
    // @ts-ignore cross-app shadow import
    const { nameDomainSectorSignal } = await import("../../ui/lib/value-first");
    let pass = 0, total = 0; const fails: string[] = [];
    const chk = (name: string, ok: boolean) => { total++; if (ok) pass++; else fails.push(name); };
    const long = "Families and groups of friends who love long slow lunches with seasonal menus and local wines every single weekend";
    const t = truncateTargetAudience(long)!;
    chk("truncate-words", t.split(/\s+/).length <= 14 && t.length <= 120 && long.startsWith(t.split(/\s+/).slice(0, 4).join(" ")));
    chk("truncate-empty", truncateTargetAudience("") === undefined && truncateTargetAudience(undefined) === undefined);
    chk("truncate-short-kept", truncateTargetAudience("Local diners") === "Local diners");
    chk("truncate-long-word", (truncateTargetAudience("x".repeat(200)) ?? "").length <= 120);
    chk("near-dup-reworded", isNearDuplicateHunterTitle(
      "Seasonal menu highlights in Malta: what Local diners need to know",
      ["Seasonal menu highlights in Malta: a practical guide for Local diners"]));
    chk("near-dup-unrelated", !isNearDuplicateHunterTitle(
      "Dental implants explained for patients in India",
      ["Seasonal menu highlights in Malta: what Local diners need to know"]));
    chk("similarity-range", hunterTitleSimilarity("Buying guide areas budgets", "Buying guide areas budgets") === 1);
    // Alias packs + bare domain: restaurant/real-estate evergreen guaranteed.
    for (const geo of ["Malta", "UAE", "India"]) {
      for (const [alias, offer] of [["restaurant", "Seasonal dining menus"], ["restaurants-cafes", "Cafe brunch menus"], ["realestate", "Property sales and rentals"]] as const) {
        const input: HunterRunInput = { accountId: "a", brand: { workspaceId: "w", brandId: "b", contextVersion: "v", brandName: `Demo ${geo}`, audience: "Local customers" },
          intelligenceProfile: { sectorPackId: alias as never, geographies: [geo], languages: ["English"], audiences: ["Local customers"], topics: [], excludedTopics: [], goals: [], websiteUrl: "example.com", confirmedFacts: [offer] } };
        chk(`alias-${alias}-${geo}`, evergreenAnchoredCandidates(input).candidates.length === 3);
      }
    }
    chk("nd-hotel-domain", nameDomainSectorSignal([], { websiteUrl: "https://hoteljuliani.com/" }) === "hotels-experiences");
    chk("nd-restaurant-domain", nameDomainSectorSignal([], { websiteUrl: "https://rubinorestaurant.com/" }) === "hospitality");
    chk("nd-realestate-domain", nameDomainSectorSignal([], { websiteUrl: "https://dhaliarealestate.com/" }) === "real-estate");
    chk("nd-real-estate-spaced-name", nameDomainSectorSignal([], { brandName: "Sky View Real Estate" }) === "real-estate");
    chk("nd-estate-wines-guard", nameDomainSectorSignal([], { brandName: "Estate Wines Winery" }) === undefined);
    chk("nd-none", nameDomainSectorSignal([], { brandName: "one80", websiteUrl: "http://one80.com.mt/" }) === undefined);
    console.log(`HELDOUT-UNIT ${pass}/${total} ${(100 * pass / total).toFixed(1)}% fails=${JSON.stringify(fails)}`);
    expect(pass).toBe(total);
  });
});

describe("sector correction invalidation (demo only)", () => {
  it("corrected sector drops old topics/pillars/Hunter anchors, garble rejected", async () => {
    const { projectInitialBrandDiscoveryPlan, isContaminatedTopic } = await import("@kairo/domain/brand-discovery-plan");
    const { deterministicFallbackCandidates, isGarbledHunterTitle, cleanDemoTopics } = await import("./hunter");
    let pass = 0, total = 0; const fails: string[] = [];
    const chk = (name: string, ok: boolean) => { total++; if (ok) pass++; else fails.push(name); };
    const field = (fieldKey: string, section: string, value: string, state = "inferred") =>
      ({ fieldKey, section, value, state, origin: "source-backed", confidence: { score: .8, level: "high" }, sourceIds: [], version: 1, updatedAt: "2026-12-19T00:00:00.000Z" });
    const snap = (pack: string, staleSector: string, pillars: string) => ({
      schemaVersion: "1", snapshotVersion: "b@1", workspaceId: "w", brandId: "b", brandName: "Demo",
      status: "ready-for-hunter", hunterReady: true,
      completeness: { score: 90, knownGroups: 6, totalGroups: 6 },
      readiness: { status: "ready", score: 90, brandIntelligenceScore: 90, evidenceCoverage: 80, confidence: 80, gaps: [], generationReady: true, generationGaps: [], evaluatedAt: "2026-12-19T00:00:00.000Z" },
      context: { brandName: "Demo" },
      fields: [
        field("identity.sector-pack-id", "identity", pack, "confirmed"),
        field("identity.sector", "identity", staleSector),
        field("identity.category", "identity", staleSector),
        field("audience.primary", "audience", "Local customers", "confirmed"),
        field("content.pillars", "content-strategy", pillars),
      ],
      weakFields: [], readinessGaps: [], evidenceSourceIds: [], activeSourceIds: [], performanceMemory: [],
      updatedAt: "2026-12-19T00:00:00.000Z",
    }) as never;
    // Hotel corrected from restaurant mis-learn (Juliani): dining topics gone, pack topics lead.
    const hotelPlan = projectInitialBrandDiscoveryPlan(snap("hotels-experiences", "Restaurants / Hospitality", "Seasonal menus, allergen labelling, chef's picks"));
    chk("hotel-plan-no-dining", !/menu|allergen|chef/i.test(hotelPlan.topics.map(t => t.name).join(" ")));
    chk("hotel-plan-pack-first", /visitor|travel|guest/i.test(hotelPlan.topics[0]!.name));
    // Restaurant corrected from hotel mis-learn: stay topics gone.
    const restPlan = projectInitialBrandDiscoveryPlan(snap("hospitality", "Hotels / Experiences", "Hotel stays, check-in guide, guest rooms"));
    chk("restaurant-plan-no-stay", !/hotel stay|check-in|guest room/i.test(restPlan.topics.map(t => t.name).join(" ")));
    chk("restaurant-plan-pack-first", /dining|menu|restaurant/i.test(restPlan.topics[0]!.name));
    // Clinic corrected from salon, real estate from education.
    chk("clinic-topics-clean", cleanDemoTopics("clinics", ["Hair styling", "manicures", "patient questions"]).join() === "patient questions");
    chk("realestate-topics-clean", cleanDemoTopics("real-estate", ["students", "study tips", "property market"]).join() === "property market");
    chk("fitness-topics-clean", cleanDemoTopics("fitness-coaching", ["seasonal menus", "training habits"]).join() === "training habits");
    chk("contaminated-hotel-dining", isContaminatedTopic("allergen menu labelling", "hotels-experiences Hotels / Experiences"));
    chk("own-restaurant-dining", !isContaminatedTopic("allergen menu labelling", "hospitality Restaurants / Hospitality"));
    // Hunter external: restaurant allergen evidence must not pass for corrected hotel.
    const hotelInput: HunterRunInput = { accountId: "a", brand: { workspaceId: "w", brandId: "b", contextVersion: "v", brandName: "Harbour Hotel Malta", audience: "Couples and leisure travellers" },
      intelligenceProfile: { sectorPackId: "hotels-experiences" as never, sector: "Restaurants / Hospitality", geographies: ["Malta"], languages: ["English"], audiences: ["Couples and leisure travellers"], topics: ["seasonal menus", "allergen labelling"], excludedTopics: [], goals: [], websiteUrl: "https://example.mt/", confirmedFacts: ["Hotel stays", "seasonal menus"] } };
    const evidence = [
      { title: "Malta restaurant allergen menu labelling law update", summary: "Malta restaurants must update menus and allergen labelling for diners.", sourceUrl: "https://news.example.mt/allergen", platform: "rss" },
      { title: "Malta hotel guest experiences and seasonal travel occasions", summary: "Malta hotels report guest experiences demand for hotel stays.", sourceUrl: "https://news.example.mt/hotel", platform: "rss" },
    ] as never[];
    const fallback = deterministicFallbackCandidates(hotelInput, evidence);
    chk("hunter-no-restaurant-for-hotel", !fallback.some(c => /allergen/i.test(c.title)));
    chk("evergreen-hotel-clean", evergreenAnchoredCandidates(hotelInput).candidates.every(c => !/menu|allergen|chef/i.test(`${c.title} ${c.topic}`)));
    // Garbled titles.
    for (const [name, title] of [["copy-home", "copy_Home seasonal menu highlights"], ["caps-dump", "MOC OLYMPIC GAMES TICKETS MEMBERSHIP"], ["comma-nav", "Markets, News, Publications, Courses, Fees, Legal"], ["truncated", "Seasonal menu highlights and chef specials…"], ["camel", "SeasonalMenuHighlightsMalta dining guide"]] as const)
      chk(`garble-${name}`, isGarbledHunterTitle(title));
    chk("garble-clean-title-ok", !isGarbledHunterTitle("Seasonal menu highlights in Malta for local diners"));
    console.log(`CORRECTION ${pass}/${total} ${(100 * pass / total).toFixed(1)}% fails=${JSON.stringify(fails)}`);
    expect(pass).toBe(total);
  });
});
