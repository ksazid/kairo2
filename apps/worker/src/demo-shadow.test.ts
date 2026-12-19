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
    chk("no-website-honest", evergreenAnchoredCandidates(noWeb).candidates.length===0);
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
