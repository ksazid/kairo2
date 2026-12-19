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
