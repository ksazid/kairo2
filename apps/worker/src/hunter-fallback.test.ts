import { describe, expect, it } from "vitest";
import type {
  AgentRuntimePort,
  AgentRuntimeResult,
  DiscoveryEvidence,
  ToolGatewayPort,
  ToolRequest,
  ToolResult,
} from "@kairo/agent-contracts";
import { deterministicFallbackCandidates, evergreenAnchoredCandidates, HunterOrchestrator, type HunterRunInput } from "./hunter";

function evidenceItem(title: string, summary: string, slug: string): DiscoveryEvidence {
  return {
    title,
    summary,
    sourceUrl: `https://example.mt/${slug}`,
    platform: "web",
    retrievedAt: "2026-12-17T00:00:00.000Z",
    provider: "test",
  };
}

const luzzuInput: HunterRunInput = {
  accountId: "account-1",
  brand: {
    workspaceId: "workspace-1", brandId: "brand-1", contextVersion: "v1",
    brandName: "Luzzu Cruises", audience: "Visitors and families",
  },
  intelligenceProfile: {
    sector: "Boat tours",
    geographies: ["Malta"],
    languages: ["English"],
    audiences: ["Visitors and families"],
    topics: ["Boat tours", "Blue Lagoon trips"],
    excludedTopics: [],
    goals: ["More direct bookings"],
    confirmedFacts: ["Luzzu Cruises", "Boat tours", "Blue Lagoon trips from Sliema", "Visitors and families"],
  },
};

const maltaPostInput: HunterRunInput = {
  accountId: "account-1",
  brand: {
    workspaceId: "workspace-1", brandId: "brand-2", contextVersion: "v1",
    brandName: "MaltaPost", audience: "Households and businesses in Malta",
  },
  intelligenceProfile: {
    sector: "Postal and logistics",
    geographies: ["Malta"],
    languages: ["English", "Maltese"],
    audiences: ["Households and businesses in Malta"],
    topics: ["Postal services", "Parcel delivery", "Mail collection"],
    excludedTopics: [],
    goals: ["More parcel bookings"],
    confirmedFacts: [
      "MaltaPost",
      "Postal and logistics",
      "Parcel delivery across Malta",
      "Households and businesses in Malta",
    ],
  },
};

const hotelInput: HunterRunInput = {
  accountId: "account-1",
  brand: {
    workspaceId: "workspace-1", brandId: "brand-3", contextVersion: "v1",
    brandName: "Corinthia Palace", audience: "Leisure guests",
  },
  intelligenceProfile: {
    sector: "Hotels and experiences",
    geographies: ["Malta"],
    languages: ["English"],
    audiences: ["Leisure guests"],
    topics: ["Hotels", "Rooms and suites", "Spa"],
    excludedTopics: ["gambling"],
    goals: ["More direct room bookings"],
    confirmedFacts: [
      "Corinthia Palace",
      "Hotels and experiences",
      "Rooms, suites and spa stays in Malta",
      "Leisure guests",
    ],
  },
};

describe("Hunter deterministic fallback (model unavailable)", () => {
  it("builds evidence-linked candidates only from supplied evidence that matches confirmed terms", () => {
    const candidates = deterministicFallbackCandidates(luzzuInput, [
      evidenceItem("Blue Lagoon swim stops guide", "Best times to visit Comino by boat.", "a"),
      evidenceItem("x", "Too short a title.", "b"),
    ]);
    expect(candidates).toHaveLength(1);
    expect(candidates[0]?.sourceUrl).toBe("https://example.mt/a");
    expect(candidates[0]?.rationale).toContain("Luzzu Cruises");
    expect(candidates[0]?.rationale).toContain("Blue");
    expect(candidates[0]?.scores.evidence).toBeGreaterThan(0.5);
  });

  it("empty evidence stays honestly empty", () => {
    expect(deterministicFallbackCandidates(luzzuInput, [])).toEqual([]);
  });

  it("drops AML/accounting evidence for a postal brand instead of saving it", () => {
    const candidates = deterministicFallbackCandidates(maltaPostInput, [
      evidenceItem(
        "AML rules tighten for accounting firms in Malta",
        "Accounting firms and businesses in Malta face new anti-money laundering compliance duties and customer checks.",
        "aml",
      ),
      evidenceItem(
        "Malta business services update for customers",
        "Local businesses and customers in Malta were told about new service rules this week.",
        "generic",
      ),
      evidenceItem(
        "Parcel delivery delays expected over the holiday week",
        "Postal operators warned households about slower parcel delivery and mail collection times.",
        "parcel",
      ),
    ]);
    expect(candidates.map((candidate) => candidate.sourceUrl)).toEqual(["https://example.mt/parcel"]);
    expect(candidates[0]?.rationale).toContain("Parcel");
  });

  it("drops generic brand-rules evidence for a hotel, keeps hotel evidence", () => {
    const candidates = deterministicFallbackCandidates(hotelInput, [
      evidenceItem(
        "Brand identity rules every business should follow",
        "Hotels and guest houses in Malta were cited as examples of consistent branding for customers.",
        "brand-rules",
      ),
      evidenceItem(
        "Hotel spa weekends draw leisure guests",
        "Malta hotels reported strong demand for spa stays and suite bookings.",
        "spa",
      ),
    ]);
    expect(candidates.map((candidate) => candidate.sourceUrl)).toEqual(["https://example.mt/spa"]);
  });

  it("returns an honest 0 when no confirmed anchors exist or nothing matches them", () => {
    const noProfile: HunterRunInput = {
      accountId: "account-1",
      brand: {
        workspaceId: "workspace-1", brandId: "brand-1", contextVersion: "v1",
        brandName: "Luzzu Cruises", audience: "Visitors and families",
      },
    };
    // Audience words alone cannot prove relevance without confirmed
    // sector/service terms.
    expect(deterministicFallbackCandidates(noProfile, [
      evidenceItem("Blue Lagoon swim stops guide", "Best times for visitors and families to visit Comino.", "a"),
    ])).toEqual([]);
    expect(deterministicFallbackCandidates(maltaPostInput, [
      evidenceItem("Accounting awards announced in Malta", "Firms celebrated audit and tax work.", "awards"),
    ])).toEqual([]);
  });

  it("scans all evidence for relevant items instead of taking the first six", () => {
    const irrelevant = Array.from({ length: 7 }, (_, index) =>
      evidenceItem(`Accounting update number ${index} for Malta firms`, "Audit and tax compliance news.", `irr-${index}`));
    const candidates = deterministicFallbackCandidates(maltaPostInput, [
      ...irrelevant,
      evidenceItem("Post office extends parcel collection hours", "Customers can collect parcels later.", "post-office"),
    ]);
    expect(candidates.map((candidate) => candidate.sourceUrl)).toEqual(["https://example.mt/post-office"]);
  });

  it("drops evidence matching a confirmed excluded topic even when it matches the sector", () => {
    const candidates = deterministicFallbackCandidates(hotelInput, [
      evidenceItem("Hotel gambling weekends draw guests", "Casino packages at Malta hotels.", "gambling"),
    ]);
    expect(candidates).toEqual([]);
  });
});

class FakeTools implements ToolGatewayPort {
  constructor(private readonly output: DiscoveryEvidence[]) {}
  async invoke<TOutput>(request: ToolRequest): Promise<ToolResult<TOutput>> {
    if (request.capability === "public-content-fetch") throw new Error("fetch unavailable");
    return { output: this.output as TOutput, provenance: [] };
  }
}

class FailingRuntime implements AgentRuntimePort {
  calls = 0;
  constructor(private readonly failure: () => Error) {}
  async invoke<TOutput>(): Promise<AgentRuntimeResult<TOutput>> {
    this.calls += 1;
    throw this.failure();
  }
}

class FakeSink {
  records: unknown[] = [];
  async recordCandidate(_accountId: string, _brandId: string, input: unknown) {
    this.records.push(input);
    return { signal: { id: "signal-1" }, opportunity: { id: "opportunity-1" } } as never;
  }
}

describe("Hunter model-unavailable quota behaviour", () => {
  it("spends no model call on irrelevant evidence and saves no fallback idea", async () => {
    const runtime = new FailingRuntime(() =>
      Object.assign(new Error("Model provider returned 429"), {
        kind: "rate-limited", statusCode: 429, providerCode: "quota-exhausted",
      }));
    const sink = new FakeSink();
    const hunter = new HunterOrchestrator(new FakeTools([
      evidenceItem(
        "AML rules tighten for accounting firms in Malta",
        "Accounting firms and businesses face new anti-money laundering compliance duties.",
        "aml",
      ),
    ]), runtime, sink as never);

    const result = await hunter.runForAuthorizedBrand({
      ...maltaPostInput,
      query: "parcel delivery Malta",
    });

    expect(runtime.calls).toBe(0);
    expect(result.candidateCount).toBe(0);
    expect(result.opportunityCount).toBe(0);
    expect(sink.records).toHaveLength(0);
  });

  it("makes one model call, then falls back to relevant evidence only", async () => {
    const runtime = new FailingRuntime(() =>
      Object.assign(new Error("Model provider returned 503"), { kind: "upstream", statusCode: 503 }));
    const sink = new FakeSink();
    const hunter = new HunterOrchestrator(new FakeTools([
      evidenceItem(
        "Parcel delivery delays expected over the holiday week",
        "Postal operators warned households about slower parcel delivery and mail collection times.",
        "parcel",
      ),
    ]), runtime, sink as never);

    const result = await hunter.runForAuthorizedBrand({
      ...maltaPostInput,
      query: "parcel delivery Malta",
    });

    expect(runtime.calls).toBe(1);
    expect(result.candidateCount).toBe(1);
    expect(result.opportunityCount).toBe(1);
    expect(sink.records).toHaveLength(1);
    expect(result.degradedSources).toContain("hunter-model");
  });
});

describe("sector-pack fallback anchors", () => {
  const bankInput: HunterRunInput = {
    accountId: "a", brand: { workspaceId: "w", brandId: "b", contextVersion: "v", brandName: "APS Bank", audience: "People nearby" },
    intelligenceProfile: { sectorPackId: "banking-finance", geographies: ["Malta"], languages: ["English"], audiences: ["People nearby"], topics: [], excludedTopics: [], goals: [], confirmedFacts: ["Banking & finance", "People nearby", "Services people book"] },
  };
  it("keeps mortgage evidence and drops generic storytelling", () => {
    const kept = deterministicFallbackCandidates(bankInput, [
      evidenceItem("Mortgage guidance for first-time buyers", "New mortgage rules explained.", "mortgage"),
      evidenceItem("Brand storytelling: write a story people remember", "APS Bank storytelling advice.", "story"),
    ]);
    expect(kept.map((c) => c.title)).toEqual(["Mortgage guidance for first-time buyers"]);
  });
});

describe("anchored deterministic candidates", () => {
  it("anchors candidate to sector pillar and audience", () => {
    const input: HunterRunInput = { accountId:"a", brand:{workspaceId:"w",brandId:"b",contextVersion:"v",brandName:"APS Bank",audience:"Households and savers"},
      intelligenceProfile:{sectorPackId:"banking-finance",geographies:["Malta"],languages:["English"],audiences:["Households and savers"],topics:[],excludedTopics:[],goals:[],confirmedFacts:["Banking & finance","Households and savers","Mortgages and savings accounts"]} };
    const kept = deterministicFallbackCandidates(input,[evidenceItem("Mortgage guidance for first-time buyers","New mortgage rules explained.","m")]);
    expect(kept[0]?.topic).toMatch(/mortgage/i);
    expect(kept[0]?.targetAudience).toBe("Households and savers");
    expect(kept[0]?.proposedAngle).toMatch(/mortgage/i);
  });
});

describe("strict anchor matching", () => {
  it("drops loose community/events evidence for an NGO brand", () => {
    const input: HunterRunInput = { accountId:"a", brand:{workspaceId:"w",brandId:"b",contextVersion:"v",brandName:"Malta Charity",audience:"Supporters and donors"},
      intelligenceProfile:{sectorPackId:"ngo-charity",geographies:["Malta"],languages:["English"],audiences:["Supporters and donors"],topics:[],excludedTopics:[],goals:[],confirmedFacts:["NGO charity","Supporters and donors","Fundraising"]} };
    const kept = deterministicFallbackCandidates(input,[
      evidenceItem("Community events calendar for December","Local community activities and events.","loose"),
      evidenceItem("Charity fundraising volunteers needed","Donations and volunteering for community support programmes.","ngo"),
    ]);
    expect(kept.map((c)=>c.title)).toEqual(["Charity fundraising volunteers needed"]);
  });
});

describe("evergreen anchored ideas", () => {
  it("builds pillar+offer+audience ideas anchored to brand website", () => {
    const input: HunterRunInput = { accountId:"a", brand:{workspaceId:"w",brandId:"b",contextVersion:"v",brandName:"MAPFRE Middlesea",audience:"Families"},
      intelligenceProfile:{sectorPackId:"banking-finance",geographies:["Malta"],languages:["English"],audiences:["Families"],topics:[],excludedTopics:[],goals:[],websiteUrl:"https://www.mapfre.com.mt/",confirmedFacts:["Banking & finance","Families","Insurance policies"]} };
    const { candidates, evidence } = evergreenAnchoredCandidates(input);
    expect(candidates).toHaveLength(3);
    expect(candidates[0]?.title).toMatch(/Families/);
    expect(evidence[0]?.sourceUrl).toContain("mapfre.com.mt");
    expect(evidence[0]?.provider).toBe("kairo-evergreen");
  });
  it("no website non-demo stays honest 0", () => {
    const input: HunterRunInput = { accountId:"a", brand:{workspaceId:"w",brandId:"b",contextVersion:"v",brandName:"X",audience:"Families"},
      intelligenceProfile:{sectorPackId:"banking-finance",geographies:[],languages:[],audiences:["Families"],topics:[],excludedTopics:[],goals:[],confirmedFacts:["Insurance"]} };
    expect(evergreenAnchoredCandidates(input).candidates).toEqual([]);
  });
  it("bot-block restaurant/salon clean firsts, no website/evidence, Hunter 3; related products junk", () => {
    const mk=(pack:string,name:string,aud:string,offer:string):HunterRunInput=>({accountId:"a",brand:{workspaceId:"w",brandId:"b",contextVersion:"v",brandName:name,audience:aud},
      intelligenceProfile:{sectorPackId:pack as never,geographies:[],languages:[],audiences:[aud],topics:[],excludedTopics:[],goals:[],confirmedFacts:[offer,"Related products"]}});
    for(const input of [mk("hospitality","Olive Restaurant","Local diners","Restaurant dining and menus"),mk("salons-spas","Studio Hair","Local clients","Hair and beauty treatments")]) {
      const {candidates}=evergreenAnchoredCandidates(input);
      expect(candidates).toHaveLength(3);
      expect(JSON.stringify(candidates)).not.toMatch(/related products/i);
    }
  });
});

describe("evergreen first, external supplement only", () => {
  const input: HunterRunInput = { accountId:"a", brand:{workspaceId:"w",brandId:"b",contextVersion:"v",brandName:"MAPFRE Middlesea",audience:"Families"},
    intelligenceProfile:{sectorPackId:"banking-finance",geographies:["Malta"],languages:["English"],audiences:["Families"],topics:[],excludedTopics:[],goals:[],websiteUrl:"https://www.mapfre.com.mt/",confirmedFacts:["Banking & finance","Families","Yes","Insurance policies"]} };
  it("evergreen offer never becomes Yes junk and guarantees three", () => {
    const { candidates } = evergreenAnchoredCandidates(input);
    expect(candidates).toHaveLength(3);
    expect(JSON.stringify(candidates)).not.toMatch(/offer \(Yes\)|Yes explained/);
    expect(JSON.stringify(candidates)).toContain("Insurance policies");
  });
  it("generic pack still guarantees three evergreen ideas", () => {
    const generic: HunterRunInput = { ...input, intelligenceProfile:{...input.intelligenceProfile!,sectorPackId:"generic" as never} };
    expect(evergreenAnchoredCandidates(generic).candidates).toHaveLength(3);
  });
  it("persists evergreen first; strict Malta external supplements, non-Malta dropped", async () => {
    const runtime = new FailingRuntime(() => Object.assign(new Error("429"),{kind:"rate-limited",statusCode:429}));
    const sink = new FakeSink();
    const hunter = new HunterOrchestrator(new FakeTools([
      evidenceItem("Malta insurance policies guidance for families","Insurance policies and banking guidance in Malta.","mt-insurance"),
      { ...evidenceItem("Insurance policies guidance for families","Insurance policies and banking guidance abroad.","foreign"), sourceUrl:"https://example.com/foreign" },
    ]), runtime, sink as never);
    const result = await hunter.runForAuthorizedBrand(input);
    const titles = (sink.records as Array<{title:string}>).map((r)=>r.title);
    expect(result.opportunityCount).toBeGreaterThanOrEqual(3);
    expect(titles.slice(0,3)).toEqual(evergreenAnchoredCandidates(input).candidates.map((c)=>c.title));
    expect(titles).not.toContain("Insurance policies guidance for families");
  });
});

describe("PR347 proof defects", () => {
  const mk = (pack: string, name: string, offer: string): HunterRunInput => ({ accountId:"a", brand:{workspaceId:"w",brandId:"b",contextVersion:"v",brandName:name,audience:"Local community"},
    intelligenceProfile:{sectorPackId:pack as never,geographies:["Malta"],languages:["English"],audiences:["Local community"],topics:["identity.sector-pack-id","logo"],excludedTopics:[],goals:[],websiteUrl:"https://example.mt/",confirmedFacts:[pack,"warm and welcoming","logo","Home",offer]} });
  it("distinct pillars: stock exchange/development bank/transport/arts/police/regulator", () => {
    const cases: Array<[string,string,string,RegExp]> = [
      ["capital-markets","Malta Stock Exchange","Listed securities",/listed|bond|equity|trading/i],
      ["development-bank","Malta Development Bank","SME financing schemes",/SME|guarantee|co-financing/i],
      ["public-transport","Transport Malta","Bus services",/bus|road safety|licensing|mobility/i],
      ["arts-culture","Arts Council Malta","Arts funding",/exhibition|heritage|arts funding|creative/i],
      ["public-safety","Malta Police","Community policing",/crime prevention|community policing|safety|victim/i],
      ["financial-regulation","MFSA","Financial supervision",/consumer protection|licensing|scams|regulatory/i],
    ];
    const pillarSets = cases.map(([pack,name,offer,re]) => {
      const { candidates } = evergreenAnchoredCandidates(mk(pack,name,offer));
      expect(candidates).toHaveLength(3);
      expect(candidates.map((c)=>c.topic).join(" ")).toMatch(re);
      expect(JSON.stringify(candidates)).not.toMatch(/identity\.|sector-pack|warm and welcoming|logo explained|Home explained/);
      return candidates.map((c)=>c.topic).join("|");
    });
    expect(new Set(pillarSets).size).toBe(cases.length);
  });
  it("RSS supplement needs sector+offer in title", () => {
    const input = mk("capital-markets","Malta Stock Exchange","Listed securities");
    const rss = (title:string,summary:string,id:string) => ({ ...evidenceItem(title,summary,id), provider:"rss", platform:"rss", sourceUrl:`https://timesofmalta.com/${id}` });
    const kept = deterministicFallbackCandidates(input,[
      rss("Malta festival programme announced","Listed securities and capital markets trading discussed in Malta.","rss-loose"),
      rss("Malta listed securities trading update","Capital markets listed securities guidance in Malta.","rss-strong"),
    ]);
    expect(kept.map((c)=>c.title)).toEqual(["Malta listed securities trading update"]);
  });
  it("evergreenOnly persists 3 with no discovery", async () => {
    const sink = new FakeSink();
    const hunter = new HunterOrchestrator(new FakeTools([]), new FailingRuntime(() => new Error("must not run")), sink as never);
    const result = await hunter.runForAuthorizedBrand({ ...mk("public-safety","Malta Police","Community policing"), evergreenOnly:true });
    expect(result.opportunityCount).toBe(3);
    expect(result.degradedSources).toContain("low-readiness-evergreen");
  });
});

describe("PR348 proof defects", () => {
  const mk2 = (pack: string, name: string, offer: string): HunterRunInput => ({ accountId:"a", brand:{workspaceId:"w",brandId:"b",contextVersion:"v",brandName:name,audience:"audience.primary Local residents"},
    intelligenceProfile:{sectorPackId:pack as never,geographies:["Malta"],languages:["English"],audiences:["Local residents"],topics:["audience.primary","identity.sector"],excludedTopics:[],goals:[],websiteUrl:"https://example.mt/",confirmedFacts:[offer,"audience.motivations"]} });
  it("sanitizer strips internal keys; Malta in every evergreen title; distinct new pillars", async () => {
    const { sanitizeHunterTitle } = await import("./hunter");
    expect(sanitizeHunterTitle("audience.primary: planning permits identity.sector explained")).not.toMatch(/audience\.|identity\./);
    const cases: Array<[string,string,string,RegExp]> = [
      ["planning-authority","Planning Authority","Development applications",/development applications|planning permits|consultation/i],
      ["taxi-cab","Example Cab Malta","Airport transfers",/airport|cab|pickup/i],
      ["science-research","Xjenza Malta","Research funding",/research|innovation|science/i],
      ["hospice-care","Hospice Malta","Palliative care",/palliative|carers|bereavement/i],
      ["central-bank","Central Bank of Malta","Monetary policy",/monetary|financial stability|currency/i],
      ["government-public-service","Servizz Malta","Public services",/public services|permits|community services/i],
    ];
    const sets = cases.map(([pack,name,offer,re]) => {
      const { candidates } = evergreenAnchoredCandidates(mk2(pack,name,offer));
      expect(candidates).toHaveLength(3);
      for (const c of candidates) {
        expect(c.title).toContain("Malta");
        expect(JSON.stringify(c)).not.toMatch(/audience\.|identity\.|planning-authority|taxi-cab|hospice-care|central-bank/);
      }
      expect(candidates.map((c)=>c.topic).join(" ")).toMatch(re);
      return candidates.map((c)=>c.topic).join("|");
    });
    expect(new Set(sets).size).toBe(cases.length);
  });
  it("external sensitive mismatch rejected, hospice bereavement allowed", () => {
    const cab = mk2("taxi-cab","Example Cab Malta","Airport transfers");
    const rss = (title:string,id:string) => ({ ...evidenceItem(title,`${title} Malta airport transfers cab pickup.`,id), provider:"rss", platform:"rss", sourceUrl:`https://timesofmalta.com/${id}` });
    expect(deterministicFallbackCandidates(cab,[rss("Malta taxi crash leaves driver injured after airport collision","crash")])).toEqual([]);
    const hospice = mk2("hospice-care","Hospice Malta","Palliative care");
    const kept = deterministicFallbackCandidates(hospice,[{ ...evidenceItem("Malta bereavement support for families after hospice palliative care","Bereavement support and palliative care in Malta for families and carers.","h1"), provider:"rss", platform:"rss", sourceUrl:"https://timesofmalta.com/h1" }]);
    expect(kept.length).toBeGreaterThan(0);
  });
});

describe("demo sectors pivot", () => {
  const mk3 = (pack: string, name: string, offer: string): HunterRunInput => ({ accountId:"a", brand:{workspaceId:"w",brandId:"b",contextVersion:"v",brandName:name,audience:"Local clients"},
    intelligenceProfile:{sectorPackId:pack as never,geographies:["Malta"],languages:["English"],audiences:["Local clients"],topics:[],excludedTopics:[],goals:[],websiteUrl:"https://example.mt/",confirmedFacts:[offer]} });
  it("subsector pillars demo-perfect, generic fallback others", () => {
    const cases: Array<[string,string,string,RegExp]> = [
      ["clinics","Smile Dental Malta","Dental implants",/dental|implants|whitening/i],
      ["clinics","Glow Aesthetics Malta","Aesthetic skin treatments",/aesthetic|skin|consultation/i],
      ["hotels-experiences","Harbour Hotel Malta","Hotel rooms and spa",/stay|weekend|guest/i],
      ["hotels-experiences","Blue Cave Tours Malta","Boat tours and experiences",/visit|visitor|booking/i],
      ["hospitality","Olive Restaurant Malta","Restaurant dining menus",/menu|table|chef/i],
      ["hospitality","Corner Cafe Malta","Café brunch and bakery",/coffee|brunch|cafe/i],
      ["real-estate","Island Estates Malta","Property sales",/buying|selling|neighbourhood/i],
      ["salons-spas","Studio Hair Malta","Hair salon colour",/hair|colour|aftercare/i],
      ["fitness-coaching","Core Pilates Malta","Pilates classes",/pilates|mobility|class/i],
      ["generic","Example Malta","Local services",/./],
    ];
    for (const [pack,name,offer,re] of cases) {
      const { candidates } = evergreenAnchoredCandidates(mk3(pack,name,offer));
      expect(candidates).toHaveLength(3);
      expect(candidates.map((c)=>`${c.title} ${c.topic}`).join(" ")).toMatch(re);
      for (const c of candidates) {
        expect(c.title).toContain("Malta");
        expect(c.title).not.toMatch(/audience\.|identity\.|guaranteed|miracle|€|\$/i);
      }
    }
    // dental and aesthetics pillars must differ
    const dental = evergreenAnchoredCandidates(mk3("clinics","Smile Dental","Dental implants")).candidates.map((c)=>c.topic).join("|");
    const aes = evergreenAnchoredCandidates(mk3("clinics","Glow Aesthetics","Skin treatments")).candidates.map((c)=>c.topic).join("|");
    expect(dental).not.toBe(aes);
  });
});

describe("demo Malta anchor, location unknown (bot-blocked)",()=>{
 const input:HunterRunInput={accountId:"a",brand:{workspaceId:"w",brandId:"b",contextVersion:"v",brandName:"Olive Restaurant",audience:"Local diners"},
  intelligenceProfile:{sectorPackId:"hospitality" as never,geographies:[],languages:["English"],audiences:["Local diners"],topics:[],excludedTopics:[],goals:[],websiteUrl:"https://oliverestaurant.com/",confirmedFacts:["Restaurant dining menus"]}};
 it("evergreen anchored Malta, UK/Dubai external dropped",()=>{
  const ever=evergreenAnchoredCandidates(input);
  expect(ever.candidates.length).toBeGreaterThanOrEqual(3);
  expect(ever.candidates.map(c=>c.title).join(" ")).toMatch(/Malta/);
  const uk={...evidenceItem("London restaurant dining menus guide","Restaurant dining menus in London, UK.","uk"),sourceUrl:"https://example.co.uk/uk"};
  const dubai={...evidenceItem("Dubai restaurant dining menus guide","Restaurant dining menus in Dubai.","dxb"),sourceUrl:"https://example.ae/dxb"};
  expect(deterministicFallbackCandidates(input,[uk,dubai])).toEqual([]);
 });
});

describe("restaurant 0 / clinic mismatch regressions",()=>{
 const mk=(pack:string,name:string,facts:string[],website?:string):HunterRunInput=>({accountId:"a",brand:{workspaceId:"w",brandId:"b",contextVersion:"v",brandName:name,audience:"Local customers"},
  intelligenceProfile:{sectorPackId:pack as never,geographies:["Malta"],languages:["English"],audiences:["Local customers"],topics:[],excludedTopics:[],goals:[],...(website?{websiteUrl:website}:{}),confirmedFacts:facts}});
 it("evergreen anchored to evidence when no website stored",()=>{
  const input=mk("hospitality","Olive Restaurant",["Restaurant dining menus"]);
  expect(evergreenAnchoredCandidates(input).candidates).toHaveLength(3);
  const anchored=evergreenAnchoredCandidates(input,"https://example.mt/olive-guide");
  expect(anchored.candidates).toHaveLength(3);
  expect(anchored.evidence[0]?.sourceUrl).toContain("example.mt");
 });
 it("aesthetic clinic offer locks pillars despite dental fact",()=>{
  const input=mk("clinics","Glow Clinic",["Dental implants competitor guide","Aesthetic skin treatments"],"https://example.mt/");
  const {candidates}=evergreenAnchoredCandidates(input);
  expect(candidates.map(c=>c.topic).join(" ")).toMatch(/aesthetic|skin/i);
  expect(candidates.map(c=>c.topic).join(" ")).not.toMatch(/dental implants explained/i);
  expect(JSON.stringify(candidates)).toContain("Aesthetic skin treatments");
 });
});
describe("salon evergreen bypass",()=>{
 it("alias pack, no facts/website still 3, contaminated audience/offer dropped",()=>{
  const input:HunterRunInput={accountId:"a",brand:{workspaceId:"w",brandId:"b",contextVersion:"v",brandName:"Glow Salon",audience:"hotel guests and car buyers"},intelligenceProfile:{sector:"Salons",sectorPackId:"salons-spas-fitness" as never,geographies:[],languages:[],audiences:["hotel guests"],topics:[],excludedTopics:[],goals:[],confirmedFacts:["car sales","hotel stays and rooms","Hair and beauty treatments"]}};
  const {candidates}=evergreenAnchoredCandidates(input);
  expect(candidates).toHaveLength(3);
  expect(candidates.map(c=>c.title).join(" ")).not.toMatch(/\bcar\b|hotel guests/i);
 });
});
describe("real-estate evergreen guarantee",()=>{
 it("non-demo pack + property-sales confirmed text, no website => 3 real-estate pillars",()=>{
  const input:HunterRunInput={accountId:"a",brand:{workspaceId:"w",brandId:"b",contextVersion:"v",brandName:"Chestertons Malta",audience:"Buyers and sellers"},
   intelligenceProfile:{sector:"Property",sectorPackId:"construction-property" as never,geographies:[],languages:[],audiences:["Buyers and sellers"],topics:[],excludedTopics:[],goals:[],confirmedFacts:["Property sales"]}};
  const {candidates}=evergreenAnchoredCandidates(input);
  expect(candidates).toHaveLength(3);
  expect(candidates.map(c=>c.topic).join(" ")).toMatch(/buying|selling|neighbourhood/i);
 });
 it("evergreenOnly 3-tap confirmed never returns 0",()=>{
  const input:HunterRunInput={accountId:"a",brand:{workspaceId:"w",brandId:"b",contextVersion:"v",brandName:"Mystery Brand",audience:"Local customers"},evergreenOnly:true,
   intelligenceProfile:{geographies:[],languages:[],audiences:["Local customers"],topics:[],excludedTopics:[],goals:[],confirmedFacts:["Local services"]}};
  expect(evergreenAnchoredCandidates(input).candidates).toHaveLength(3);
 });
});
