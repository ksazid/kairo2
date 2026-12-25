/** Fixloop14 Slice B (QA 5c718e5 Slice B FAIL, Slice C
 *  PASS preserved): novel GenAI providers parity on
 *  source/bare caption/attribution/strip, versioned +
 *  glued family matching, legit non-AI provider relief
 *  (storage/editing/messaging/scanner never ai without
 *  explicit AI generation context), unknown-provider
 *  default ai never owner, JSON recursive caption/
 *  attribution parity + migration 0077 (0066-0076
 *  byte-identical, rerun idempotent, no ai->owner),
 *  verbal price families (second item half price
 *  residual in all 5 sectors), comparative/singular-
 *  market claim block with legit relief, generic-ccTLD
 *  tenant + shared-platform apex denial with own-domain
 *  preservation. Local only, builder recurrence -- not
 *  QA sign-off, hybrid flag OFF, no deploy. */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { confirmedWebsiteDomain } from "./brand-brain-wiring";
import { hasBlockedClaimPhrase } from "./extraction-quality-gate";
import {
  AI_SOURCE_CANONICAL_TOKENS, ATTRIBUTION_JSON_KEY_TOKENS,
  CAPTION_JSON_KEY_TOKENS, GENAI_PROVIDER_CANONICAL_TOKENS,
  NON_AI_PROVIDER_CANONICAL_TOKENS, attributionIndicatesAi,
  attributionTextFromContent, captionTextFromContent,
  captionWithoutStockAttribution, contentWithoutStockAttribution,
  isLegitProviderValue, isUnknownProviderShape,
  mediaSourceFromAttribution, mediaSourceFromPersistedRecord,
  mediaSourceFromRefs, normalizeMediaSource, resolveMediaSource,
} from "./media-source";
import { hasCommercialPriceSignal } from "./price-provenance";
import { resolveTerminology } from "./terminology-resolver";

const SECTOR_CAPTIONS = [
  "Dental implants in Mosta", "Sea-view rooms in Sliema",
  "Wood-fired pizza in Valletta",
  "Penthouse for sale in Attard", "Balayage in Birkirkara",
];
const CAPTION_SHAPES = (label: string) => [
  label, `${label} image`, `Made with ${label}`,
  `Generated via ${label}`, `${label}-generated image`,
  `Source: ${label}`, `Credit: ${label}`,
  `Image by ${label}`, `AI image by ${label}`,
  `Visual created using ${label}`,
  `Sample imagery \u00b7 ${label}`,
  `Licensed stock \u00b7 ${label}`,
];

const PROVIDERS = ["CapCut","Remini","InVideo","FaceApp","Prisma","Tavus","Colossyan","Elai","Fliki","VEED","Facetune","AirBrush","Luminar","Topaz","ElevenLabs","Suno","Udio","Meshy","Tripo","Freepik","Mystic","Reve","HiDream","Akool","Creatify","Arcads","Opus Clip","Submagic","Captions","LetsEnhance","Pixelcut","Claid","Pebblely","Steve AI","Oxolo"];
const VERSIONED = ["CogVideoX-5B","Vidu Q2","Veo 3.1 Fast","Sora 2 Pro","Luma Dream Machine","Kling Elements","Kling 2.1 Master","Pika 2.2","Hailuo 02","Seedream 4.0","Imagen 4 Ultra","Flux 1.1 Pro","Midjourney V6.1","DALL-E 3","Runway Gen-4","Luma Ray 3","Leonardo Phoenix 1.0","CapCut AI","Remini Pro","FaceApp Pro","InVideo AI","Prisma AI","Tavus Phoenix","Veo 3 Fast","Sora 2","Kling 2.5 Turbo","Wan 2.2","Higgsfield DoP","PixVerse V5","Seedance 1.0 Pro","LTX Video 0.9","Mochi 1","SkyReels V2","CogVideoX 5B","Vidu 2.0"];
const GLUED = ["CapCutvideo","Reminiimage","MadewithCapCut","VisualbyPrisma","CogVideoX5B","ViduQ2","Veo31Fast","Sora2Pro","LumaDreamMachine","KlingElements","FaceAppedit","InVideoclip","Tavusavatar","MadeinCapCut","ImagebyRemini","AIgenerated","GenAIvideo","HeyGenavatar","Synthesiavideo","Picsartedit","VisualbyFotor","MadeinSynthesia","NovelAIimage","Kaibervideo","RunwayGen4","FluxPro","Imagen4Ultra","MidjourneyV6","DALLE3","StableDiffusionXL"];
const LEGIT = ["google-photos","Google Photos","Lightroom","Adobe Lightroom","Photoshop","Adobe Photoshop","WhatsApp","scanner","CamScanner","Snapseed","VSCO","Premiere Pro","Final Cut Pro","DaVinci Resolve","iMovie","GIMP","Illustrator","Figma","Canva","iCloud Photos","Apple Photos","Dropbox","Google Drive","Instagram","Facebook","Microsoft Lens","Adobe Scan","Gallery","Camera","Screenshot","Word","PowerPoint"];

describe("novel GenAI providers -> ai every surface (5c718e5 B)", () => {
  it.each(PROVIDERS)("%s source/provider/caption/attribution/strip ai", (p) => {
    expect(normalizeMediaSource(p), p).toBe("ai");
    expect(mediaSourceFromPersistedRecord(
      { source: p, kind: "image" }), p).toBe("ai");
    expect(mediaSourceFromPersistedRecord(
      { provider: p, source: "uploaded", kind: "image" }), p)
      .toBe("ai");
    expect(mediaSourceFromPersistedRecord(
      { provider: p, source: "stock", kind: "image" }), p)
      .toBe("ai");
    for (const base of SECTOR_CAPTIONS) {
      for (const shape of CAPTION_SHAPES(p)) {
        expect(resolveMediaSource(
          { caption: `${base}\n${shape}`, hasMedia: true })
          .mediaSource, `${base} / ${shape}`).toBe("ai");
        expect(captionWithoutStockAttribution(
          `${base}\n${shape}`), shape).toBe(base);
      }
    }
    expect(attributionIndicatesAi(p), p).toBe(true);
    expect(attributionIndicatesAi(`Made with ${p}`), p).toBe(true);
    expect(mediaSourceFromAttribution(p).mediaSource, p).toBe("ai");
    // Attribution disclosure beats genuine owner/stock refs.
    expect(mediaSourceFromRefs(
      [{ id: "b", kind: "image", source: "uploaded" }],
      "owner", p, "Brunch").mediaSource, p).toBe("ai");
    expect(mediaSourceFromRefs(
      [{ id: "b", kind: "image", source: "stock" }],
      "stock", `Jane Doe \u00b7 ${p}`, "Brunch").mediaSource, p)
      .toBe("ai");
  });

  it.each(VERSIONED)("versioned %s caption/source ai", (p) => {
    expect(resolveMediaSource(
      { caption: `Brunch\n${p}`, hasMedia: true }).mediaSource, p)
      .toBe("ai");
    expect(resolveMediaSource(
      { caption: `Brunch\nMade with ${p}`, hasMedia: true })
      .mediaSource, p).toBe("ai");
    expect(normalizeMediaSource(p), p).toBe("ai");
    expect(attributionIndicatesAi(p), p).toBe(true);
  });

  it.each(GLUED)("glued %s caption ai + stripped", (p) => {
    expect(resolveMediaSource(
      { caption: `Brunch\n${p}`, hasMedia: true }).mediaSource, p)
      .toBe("ai");
    expect(captionWithoutStockAttribution(`Brunch\n${p}`), p)
      .toBe("Brunch");
  });

  it("unknown provider shapes default ai, never owner", () => {
    for (const p of ["Zynth", "Qorvia", "ZynthAI", "FooBar",
      "ZYNTH", "PixelForge", "DreamWorksAI"]) {
      expect(isUnknownProviderShape(p, "label"), p).toBe(true);
      expect(mediaSourceFromPersistedRecord(
        { provider: p, source: "uploaded", kind: "image" }), p)
        .toBe("ai");
      expect(normalizeMediaSource(p), p).toBe("ai");
      expect(attributionIndicatesAi(p), p).toBe(true);
      expect(resolveMediaSource(
        { caption: `Brunch in Gzira\n${p}`, hasMedia: true })
        .mediaSource, p).toBe("ai");
    }
    for (const p of ["Jane Doe", "Aurora Smith", "Valletta",
      "Breakfast", "Malta", "Gallery"]) {
      expect(isUnknownProviderShape(p, "label"), p).toBe(false);
      expect(attributionIndicatesAi(p), p).toBe(false);
    }
  });
});

describe("legit non-AI providers never ai (5c718e5 B)", () => {
  it.each(LEGIT)("%s relief on every surface", (p) => {
    expect(isLegitProviderValue(p), p).toBe(true);
    expect(normalizeMediaSource(p), p).not.toBe("ai");
    expect(mediaSourceFromPersistedRecord(
      { source: p, kind: "image" }), p).not.toBe("ai");
    expect(mediaSourceFromPersistedRecord(
      { provider: p, source: "uploaded", kind: "image" }), p)
      .toBe("owner");
    expect(mediaSourceFromPersistedRecord(
      { provider: p, source: "stock", kind: "image" }), p)
      .toBe("stock");
    expect(resolveMediaSource(
      { caption: `Brunch\n${p}`, hasMedia: true }).mediaSource, p)
      .not.toBe("ai");
    expect(resolveMediaSource(
      { caption: `Brunch\nMade with ${p}`, hasMedia: true })
      .mediaSource, p).not.toBe("ai");
    expect(attributionIndicatesAi(p), p).toBe(false);
    expect(attributionIndicatesAi(`Made with ${p}`), p).toBe(false);
    expect(mediaSourceFromAttribution(p), p).toEqual({});
    expect(captionWithoutStockAttribution(
      `Brunch\nMade with ${p}`), p)
      .toBe(`Brunch\nMade with ${p}`);
  });

  it.each(["AI-generated in Photoshop", "Photoshop AI",
    "Generative Fill in Photoshop", "AI image from Lightroom",
    "Generated with Photoshop AI", "Made with AI in CapCut",
    "Edited with AI", "Generative Expand in Photoshop"])(
    "explicit AI context %s is ai", (p) => {
      expect(resolveMediaSource(
        { caption: `Brunch\n${p}`, hasMedia: true }).mediaSource, p)
        .toBe("ai");
    });
});

describe("JSON recursive caption/attribution parity (5c718e5 B)", () => {
  const unknown = [{ id: "x", kind: "image" }];
  const owner = [{ id: "b", kind: "image", source: "uploaded" }];
  it.each([
    JSON.stringify({ reelPlan: { caption: "Brunch\nCapCut" } }),
    JSON.stringify([{ caption: "Brunch" },
      { alt_text: "x\nRemini" }]),
    JSON.stringify({ post_caption: "Brunch\nFaceApp",
      caption: "Brunch" }),
    JSON.stringify({ caption: "Brunch",
      description: "Brunch\nPrisma" }),
    JSON.stringify({ Caption: "Brunch\nTavus" }),
    JSON.stringify({ media: { captionText: "Brunch\nInVideo" } }),
  ])("nested/array/any-key caption %s ai", (content) => {
    expect(captionTextFromContent(content)).toContain("Brunch");
    expect(mediaSourceFromRefs(unknown, "stock", undefined, content)
      .mediaSource).toBe("ai");
    expect(resolveMediaSource({ caption: content, hasMedia: true })
      .mediaSource).toBe("ai");
  });

  it.each([
    JSON.stringify({ caption: "Brunch", attribution: "CapCut" }),
    JSON.stringify({ caption: "Brunch",
      media: { provider: "Tavus" } }),
    JSON.stringify({ caption: "Brunch",
      credits: [{ credit: "Made with InVideo" }] }),
    JSON.stringify({ caption: "Brunch",
      generatedBy: "Remini" }),
    JSON.stringify({ caption: "Brunch",
      source: { tool: "FaceApp" } }),
  ])("nested/array attribution %s beats owner refs", (content) => {
    expect(attributionTextFromContent(content).length)
      .toBeGreaterThan(0);
    expect(mediaSourceFromRefs(owner, "owner", undefined, content)
      .mediaSource).toBe("ai");
  });

  it("legit JSON attribution + non-ai attribution never overrides ai", () => {
    expect(mediaSourceFromRefs(owner, "owner", undefined,
      JSON.stringify({ caption: "Brunch",
        attribution: "Photoshop" })).mediaSource).toBe("owner");
    expect(mediaSourceFromRefs(
      [{ id: "b", kind: "image", provider: "CapCut",
        source: "uploaded" }],
      "owner", "Jane Doe", "Brunch").mediaSource).toBe("ai");
    expect(contentWithoutStockAttribution(JSON.stringify(
      { caption: "Brunch\nCapCut", other: "keep" })))
      .toContain("Brunch");
    expect(contentWithoutStockAttribution(JSON.stringify(
      { caption: "Brunch\nCapCut" }))).not.toContain("CapCut");
  });
});

describe("SQL 0087 recursive parity (5c718e5 B)", () => {
  const sql = readFileSync(new URL(
    "../../../apps/api/migrations/0087_content_version_media_source_genai_default_deny_parity.sql",
    import.meta.url), "utf8");
  it("every registry token, generated, range + preservation stated", () => {
    for (const token of [...GENAI_PROVIDER_CANONICAL_TOKENS,
      ...AI_SOURCE_CANONICAL_TOKENS,
      ...NON_AI_PROVIDER_CANONICAL_TOKENS]) {
      expect(sql, token).toContain(`'${token}'`);
    }
    expect(sql).toContain("GENERATED by");
    expect(sql).toContain("scripts/genai-media-source-sql.mjs");
    expect(sql).toContain("0066-0086 are left byte-identical");
    expect(sql).toContain("0077 + 0078 + 0079 + 0080 + 0081 + 0082 + 0083 + 0084");
    expect(sql).toContain("with recursive json_walk");
    expect(sql).toContain("pg_input_is_valid");
    for (const key of CAPTION_JSON_KEY_TOKENS) {
      expect(sql, key).toContain(`'${key}'`);
    }
    for (const key of ATTRIBUTION_JSON_KEY_TOKENS) {
      expect(sql, key).toContain(`'${key}'`);
    }
    expect(sql).toContain("media_source_ai_preservation");
    expect(sql).toContain("evidence_kind = 'resolved-ai'");
    expect(sql).toContain("evidence_kind = 'attribution'");
    expect(sql).toContain("no ai->owner ever on");
    expect(sql).toContain("Hybrid flag OFF is a");
    // Attribution branch before genuine stock/brand/owner;
    // preservation before stock; zero refs none first.
    expect(sql.indexOf("when p.content_version_id is not null"))
      .toBeLessThan(sql.indexOf("when rc.has_stock then 'stock'"));
    expect(sql).toContain("when rc.ref_count = 0 then 'none'");
  });
});

const PRICES = ["second item half price","second treatment half price","buy one get one half price","second guest half price","second night half price","two treatments for the price of one","3 for 2","three for two","cheapest free","free cheapest item","spend and save","save more when you spend more","up to fifty percent off","up to 50% off","as much as half off","half off","50 percent discount","discounted by half","price cut by a third","third off","a third off treatments","members pay less","loyalty pricing","student pricing","pensioner discount","blue light discount","NHS discount","forces discount","bring a friend half price","couples offer","date night deal","kids go free","children under five free","seniors eat free","free dessert with every main","free starter when you order","complimentary upgrade subject to availability","room upgrade from","late checkout available for a fee","early check-in fee","pet fee","parking charges apply","resort fee per night","city tax per person per night","tourist tax payable","eco tax","service charge discretionary","optional gratuity","tips welcome","cash only","card payments accepted","contactless accepted","minimum card spend","no cash accepted","pay at reception","pay on arrival","pay on the day","payment on completion","invoice available","monthly direct debit","annual membership","rolling contract","no contract membership","cancel anytime","pause your membership","freeze your membership","joining fee waived","no sign-up fee","sign up fee","activation fee","admin fee applies","booking fee per ticket","ticket prices from","admission charges","entry fee applies","cover charge","minimum order value","delivery charge","delivery fee applies","free delivery over","collection discount","takeaway discount","online ordering discount","app exclusive offer","app-only deal","website exclusive rate","book direct best rate","price match promise","find it cheaper","we beat any quote","quote matched","estimate free","free consultation worth","worth fifty euros","valued at","rrp","was fifty now thirty","was €50 now €30","save €20","save twenty euros","twenty euros off","€20 off","20 euro discount","half-price Tuesdays","two-for-Tuesday","midweek saver","weekday saver","off-peak pricing","peak pricing","dynamic pricing","surge pricing","early bird pricing","advance purchase rate","prepay and save","pay now save more","non-refundable saver","flexible rate","cancellation charges apply","no-show fee","late cancellation fee","rescheduling fee","amendment fee","change fee","deposit of fifty euros","fifty percent deposit","full payment required","balance payable on arrival","instalments available","spread over twelve months","interest free credit","0% finance","finance available subject to status"];
const LEGIT_PRICES = ["half marathon","second floor","second treatment room","free wifi","free parking","rate our service","five-star rated","charge your phone","deposit your luggage","plan your stay","special menu","quote of the day","minimum age","half day tour","two treatments available","second item on the menu","item half way down","kids welcome","children menu","seniors welcome","student area","members lounge","loyalty to our guests","cash desk","card games","pay attention","cancel your plans","join us for dinner","ticket office","admission desk","delivery entrance","collection point","app available","website coming soon","book direct flights","find it here","estimate your arrival","worth visiting","valued guests","was built in 1900","save the date","third floor","a third of our rooms","price of fish","market prices"];

describe("verbal price families (5c718e5 B)", () => {
  it.each(PRICES)("detector: %s", (p) => {
    expect(hasCommercialPriceSignal(p), p).toBe(true);
  });
  it.each(LEGIT_PRICES)("legit no signal: %s", (p) => {
    expect(hasCommercialPriceSignal(p), p).toBe(false);
  });
  it("second item half price residual in all 5 sectors", () => {
    for (const [sector, base] of [
      ["clinics", "Dental implants in Mosta"],
      ["hotels", "Hotel rooms in Valletta"],
      ["restaurants", "Pizza in Valletta"],
      ["real-estate", "Penthouse in Attard"],
      ["salons-spas-fitness", "Balayage in Birkirkara"],
    ] as const) {
      const r = resolveTerminology({
        sector,
        identity: `Pearl ${base} pearl.example.mt`,
        evidence: `${base}. second item half price in Valletta.`,
        placesTown: "Valletta",
      });
      expect(r.residuals, sector).toContainEqual(expect.objectContaining(
        { field: "price", reason: "volatile-price-owner-confirm" }));
    }
  });
  it.each(["second treatment half price", "cheapest free",
    "members pay less", "pet fee", "tourist tax payable",
    "cash only", "pay on arrival", "find it cheaper",
    "two treatments for the price of one"])(
    "resolver price residual: %s", (p) => {
      const r = resolveTerminology({
        sector: "clinics",
        identity: "Pearl Dental pearl.example.mt",
        evidence: `Dental implants in Mosta. ${p} in Valletta.`,
        placesTown: "Valletta",
      });
      expect(r.residuals, p).toContainEqual(expect.objectContaining(
        { field: "price", reason: "volatile-price-owner-confirm" }));
    });
});

const CLAIMS_BLOCK = ["The best in town","Best in Malta","Number one in Malta","No.1 choice","Top choice in town","The finest in Gozo","Malta's favourite","Everyone's favourite","The people's choice","Award-winning clinic","World-class service","Five-star service","5-star rated","Highest rated in Malta","Most trusted name","Most popular choice","Most loved salon","Most recommended clinic","Leading name in Malta","Market leader","Industry leader","The leader in dental care","Pioneers in Malta","First of its kind in Malta","Only one in Malta","Unique in Malta","Unrivalled quality","Unmatched service","Second to none","None better","Better than the rest","Better than everyone","Better than anybody","More popular than any other","Cheaper than anyone","Faster than the competition","Friendlier than other salons","More trusted than other clinics","The preferred choice","Preferred by locals","Chosen by thousands","Trusted by thousands","Loved by locals","Rated number one","Voted best in Malta","Voted number one","Best-rated","Top-rated","Highest-rated","Premier clinic in Malta","Premier destination","Ultimate destination","Ultimate experience in Malta","Finest quality in Malta","Superior quality","Superior service in Malta","Exceptional service in Malta","Outstanding clinic in Malta","Legendary status","Iconic hotel in Malta","Famous throughout Malta","Renowned across Malta","Celebrated across the island","Malta's best kept secret","Best kept secret in Malta","Hidden gem in Malta","Go-to place","The place to be","Place to be seen","Must-visit destination","Bucket-list stay","First choice for locals","First name in Malta","Name synonymous with quality","Synonymous with luxury","Standard bearer","Gold standard in Malta","Benchmark for quality","Sets the standard","Setting the standard in Malta","Raising the bar","Raises the bar","Bar none","In a class of its own","Class apart","A cut above the rest","Head and shoulders above","League of its own","Out in front","Front runner","Frontrunner in Malta","Ahead of the pack","Leading the field","Top of the field","Cream of the crop","Pick of the bunch","Best of the bunch","Jewel in the crown","Crown jewel of Malta","Flagship clinic","Flagship hotel in Malta","Singular market leader","The market's favourite","Market favourite","Market's leading clinic","Island's best clinic","Town's favourite salon","Village's top restaurant","Country's leading hotel","Nation's favourite","Malta's leading clinic","Gozo's finest hotel","Sliema's best restaurant","Valletta's top clinic","Attard's favourite salon","Birkirkara's leading gym"];
const CLAIMS_LEGIT = ["Ultimate relaxation in Valletta","Most requested treatment in Mosta","Most popular dish in Valletta","Most popular treatment","Most requested service","Ultimate relaxation experience","Ultimate comfort","Ultimate indulgence","Most loved dish","Favourite dish","Our favourite specials","Best enjoyed with friends","Best served chilled","Top floor suite","Highest floor rooms","Leading patients through treatment","Award winning recipes","World class wines","Five star anise","First floor apartment","Second floor clinic","Unique flavours","Unique menu","Exceptional wines","Outstanding views","Iconic landmarks nearby","Famous for pastizzi","Renowned for fresh fish","Celebrated chef","Premier league football","Leading edge technology","Best wines chosen by sommelier","Most iconic landmarks","Ultimate frisbee","Better sleep","Larger rooms than standard","Closer to beach than harbour","More space than studio","Faster wifi than before","Cheaper than eating out","Friendlier atmosphere","Warmer welcome","Most treatments","Most clients","Most days","Popular dish","Requested treatment","Relaxation experience","Ultimate relaxation treatment","Most popular pizza","Most requested hairstyle","Most loved dessert","Favourite pizza","Best pizza toppings","Top quality ingredients","Finest ingredients","Superior rooms","Exceptional breakfast","Outstanding breakfast","Legendary breakfast","Iconic views","Famous harbour views"];

describe("claims comparative/singular-market (5c718e5 B)", () => {
  it.each(CLAIMS_BLOCK)("blocked: %s", (c) => {
    expect(hasBlockedClaimPhrase(c), c).toBe(true);
  });
  it.each(CLAIMS_LEGIT)("legit relief: %s", (c) => {
    expect(hasBlockedClaimPhrase(c), c).toBe(false);
  });
});

const TENANTS = ["qorvia.st","pearl.qorvia.st","qorvia.vc","pearl.qorvia.vc","qorvia.bz","qorvia.mu","qorvia.ag","qorvia.sc","qorvia.tc","qorvia.vg","qorvia.ms","qorvia.lc","qorvia.mn","qorvia.as","pearl.qorvia.bz","pearl.qorvia.mu","pearl.qorvia.ag","pearl.qorvia.sc","pearl.qorvia.tc","pearl.qorvia.vg","pearl.qorvia.ms","pearl.qorvia.lc","pearl.qorvia.mn","pearl.qorvia.as","typedream.com","pearl.typedream.com","castos.com","pearl.castos.com","flodesk.com","pearl.flodesk.com","typedream.app","castos.fm","flodesk.page"];
const OWN = ["pearldental.mt","pearldental.com","pearldental.io","pearldental.st","pearldental.vc","pearldental.bz","pearldental.mu","pearldental.ag","pearldental.sc","pearldental.tc","pearldental.vg","pearldental.ms","pearldental.lc","pearldental.mn","pearldental.as","shop.pearldental.mt","sliema.pearldental.mt","pearlhotel.com.mt","www.pearldental.mt","pearldental.co.uk","pearldental.de","pearldental.fr","pearldental.it","pearldental.es"];

describe("tenant/shared host (5c718e5 B)", () => {
  it.each(TENANTS.filter((h) => h.startsWith("pearl.")
    || ["typedream.com", "castos.com", "flodesk.com",
      "typedream.app", "castos.fm", "flodesk.page"].includes(h)))(
    "denied: %s", (h) => {
      expect(confirmedWebsiteDomain(`https://${h}`), h)
        .toBeUndefined();
    });
  it.each(OWN)("own domain preserved: %s", (h) => {
    expect(confirmedWebsiteDomain(`https://${h}`), h)
      .toBeDefined();
  });
  it("own generic-ccTLD apex + shop subdomain confirm", () => {
    expect(confirmedWebsiteDomain("https://pearldental.st"))
      .toBe("pearldental.st");
    expect(confirmedWebsiteDomain("https://shop.pearldental.st"))
      .toBeDefined();
    expect(confirmedWebsiteDomain("https://sliema.pearldental.mt"))
      .toBeDefined();
  });
});
