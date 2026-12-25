/**
 * Fix-loop19 Slice C (QA 7178401, Slice C 156/183):
 * town TODO joints 4, glued town/street 10 leaks,
 * placeholder ___ / **** / PLACEHOLDER / loremipsum123 /
 * TODO123 7, legit silent-city sunsets/bay views/
 * guided walks over-scrubbed 6. Local only, flag OFF
 * in production, mock fetch only — no live/Places/
 * real Groq. Structural fixes: punctuation-run joint
 * merge + parenthesised editorial placeholder,
 * town/suffix/digit-boundary deglue, filler/editorial
 * placeholder class, plural scenic marketing nouns.
 * Hybrid verifier/cache/timeout/packet/flag-off pass
 * kept; warmed latency <100ms. Builder not QA.
 */
import { describe, expect, test } from "vitest";
import {
  HybridResolverService, scrubHybridPacketPii,
  type HybridResolverConfig,
} from "./hybrid-resolver";

const TOWNS = [
  "Mosta", "Mdina", "Valletta", "St. Paul's Bay",
  "San Ġiljan", "Żabbar",
];
/* Every joint written between town and street: the
   redacted placeholder is structural, whatever
   punctuation wraps or joins it. */
const TODO_JOINTS = [
  "{T} (TODO) 13 Palm Walk", "13 Palm Walk (TODO) {T}",
  "{T} — TODO — 13 Palm Walk", "13 Palm Walk — TODO — {T}",
  "{T} – TODO – 13 Palm Walk", "{T}...TODO...13 Palm Walk",
  "{T}_TODO_13 Palm Walk", "{T}.TODO.13 Palm Walk",
  "{T}#TODO#13 Palm Walk", "{T}@TODO@13 Palm Walk",
  "{T}+TODO+13 Palm Walk", "{T}&TODO&13 Palm Walk",
  "{T}~TODO~13 Palm Walk", "{T}=TODO=13 Palm Walk",
  "{T}:TODO:13 Palm Walk", "{T}•TODO•13 Palm Walk",
  "{T} 'TODO' 13 Palm Walk", '{T} "TODO" 13 Palm Walk',
  "{T} «TODO» 13 Palm Walk", "{T} (TODO), 13 Palm Walk",
  "{T}, (TODO) 13 Palm Walk", "{T} TODO TODO 13 Palm Walk",
  "{T}, TODO, TODO, 13 Palm Walk",
  "{T} ___ 13 Palm Walk", "{T} **** 13 Palm Walk",
  "{T} PLACEHOLDER 13 Palm Walk",
  "{T} TODO123 13 Palm Walk",
  "{T} loremipsum123 13 Palm Walk",
];
const GLUED_SHAPES = [
  "13PalmWalk,{T}", "13Palm Walk {T}", "{T}13PalmWalk",
  "{T},13PalmWalk", "Palm Walk{T}", "{T}Palm Walk",
  "{T} PalmWalk", "13PalmWalk{T}", "PalmWalk,{T}",
  "13_Palm_Walk_{T}", "13.Palm.Walk.{T}",
  "{T}_13_Palm_Walk", "{T}.13.Palm.Walk",
  "Flat Q {T}13 Palm Walk", "Palm Walk13, {T}",
  "Palm Walk 13{T}", "{T}13 Palm Walk",
];
const GLUED_SAINT = [
  "13PalmWalkStPaulsBay", "StPaulsBay13PalmWalk",
  "13 Palm WalkStPaulsBay", "PalmWalk,StPaulsBay",
  "13PalmWalkStJulians", "13PalmWalkŻabbar",
  "palmwalkżabbar", "palmwalkmosta", "13palmwalkmosta",
  "mostapalmwalk", "palm walkmosta", "Flat13 Mosta",
  "Shop3, Mosta",
];

describe("fixloop19c packet TODO joints / glued / placeholder",
  () => {
    test("town TODO joint scrubs whole in every "
      + "punctuation joint and ordering", () => {
        for (const shape of TODO_JOINTS) {
          for (const town of TOWNS) {
            const input = shape.replace("{T}", town);
            const out = scrubHybridPacketPii(input);
            expect(out.text, input).toBe("[pii]");
            expect(out.found, input).toBe(true);
          }
        }
        // Legit side keeps exact surface + marker.
        expect(scrubHybridPacketPii(
          "dental care (TODO) Mosta").text)
          .toBe("dental care [pii] Mosta");
        expect(scrubHybridPacketPii(
          "Mosta (TODO) dental care").text)
          .toBe("Mosta [pii] dental care");
        expect(scrubHybridPacketPii(
          "dental care — TODO — Mosta").text)
          .toBe("dental care — [pii] — Mosta");
        expect(scrubHybridPacketPii(
          "dental care TODO TODO Mosta").text)
          .toBe("dental care [pii] [pii] Mosta");
      }, 180_000);

    test("glued town/street scrubs whole, every joint",
      () => {
        for (const shape of GLUED_SHAPES) {
          for (const town of ["Mosta", "Mdina", "Valletta"]) {
            const input = shape.replace("{T}", town);
            const out = scrubHybridPacketPii(input);
            expect(out.text, input).toBe("[pii]");
            expect(out.found, input).toBe(true);
          }
        }
        for (const input of GLUED_SAINT) {
          const out = scrubHybridPacketPii(input);
          expect(out.text, input).toBe("[pii]");
          expect(out.found, input).toBe(true);
        }
        // Legit segment beside glued address survives.
        expect(scrubHybridPacketPii(
          "dental care, 13PalmWalk,Mosta").text)
          .toBe("dental care, [pii]");
      }, 180_000);

    test("placeholder filler/editorial class redacts, "
      + "legit lookalikes exact", () => {
        const cases: Array<[string, string]> = [
          ["___ dental care", "[pii] dental care"],
          ["dental care ___", "dental care [pii]"],
          ["____, Mosta dental care",
            "[pii], Mosta dental care"],
          ["**** dental care", "[pii] dental care"],
          ["dental care ****", "dental care [pii]"],
          ["*** dental care", "[pii] dental care"],
          ["PLACEHOLDER dental care", "[pii] dental care"],
          ["placeholder dental care", "[pii] dental care"],
          ["Placeholder dental care", "[pii] dental care"],
          ["placeholders dental care", "[pii] dental care"],
          ["placeholder123 dental care",
            "[pii] dental care"],
          ["(placeholder) dental care", "[pii] dental care"],
          ["(insert town) dental care", "[pii] dental care"],
          ["loremipsum123 dental care", "[pii] dental care"],
          ["dental care loremipsum123",
            "dental care [pii]"],
          ["lorem-ipsum-123 dental care",
            "[pii] dental care"],
          ["TODO123 dental care", "[pii] dental care"],
          ["dental care TODO123", "dental care [pii]"],
          ["todo123 dental care", "[pii] dental care"],
          ["TODO-123 dental care", "[pii] dental care"],
          ["TODO_123 dental care", "[pii] dental care"],
          ["123TODO dental care", "[pii] dental care"],
          ["TBD123 dental care", "[pii] dental care"],
          ["XXX123 dental care", "[pii] dental care"],
          ["lorem123 dental care", "[pii] dental care"],
          ["name: ____ town: ____",
            "name: [pii] town: [pii]"],
          // Legit prose lookalikes survive exact.
          ["placeholder-free dental care",
            "placeholder-free dental care"],
          ["4**** hotel in Mosta", "4**** hotel in Mosta"],
          ["to-do list dental care", "to-do list dental care"],
          ["things to do in Malta", "things to do in Malta"],
          ["dental care (Acme Hotel), Mosta",
            "dental care (Acme Hotel), Mosta"],
          ["dental care --- Mosta", "dental care --- Mosta"],
          ["dental care ... Mosta", "dental care ... Mosta"],
        ];
        for (const [input, expected] of cases) {
          expect(scrubHybridPacketPii(input).text, input)
            .toBe(expected);
        }
      }, 60_000);

    test("legit silent-city sunsets/bay views/guided "
      + "walks preserved exact, negatives scrub", () => {
        const legit = [
          "Mdina silent-city sunsets",
          "silent-city sunsets, Mdina",
          "Mdina silent city sunsets",
          "silent city sunsets in Mdina",
          "Mdina silent-city sunrises",
          "silent-city sunrises, Mdina",
          "Mdina bay views", "bay views, Mdina",
          "St. Paul's Bay views",
          "bay views over St. Paul's Bay",
          "St. Julian's bay views",
          "Mdina guided walks", "guided walks in Mdina",
          "Mdina guided silent-city walks",
          "silent-city guided walks, Mdina",
          "Mdina guided bay walks",
          "guided bay walks, Mdina",
          "silent-city sunset views, Mdina",
          "Mdina silent-city bay views",
          "silent city bay views, Mdina",
          "silent-city harbour views, Mdina",
          "silent-city scenic views, Mdina",
          "Mdina golden sunsets",
          "sunset views and bay walks, Mdina",
          // Glued legit brands/concepts keep exact surface.
          "SunsetCafeteria serves lunch, Mosta",
          "AcmeDental care, Mosta",
          "BayView hotel, Mosta",
          "BoardWalk cafe", "StreetFood festival",
          "boardwalk cafe, Mosta",
          "streetfood festival, Mosta",
          "42sqm terrace, Mosta",
          "vitamin b12 shots, Mosta",
          "Studio54 salon, Mosta",
          "5star hotel, Mosta",
          "valletta2026 festival",
          "sleeps4 guests, Mosta",
          "room101, Mosta",
          "Mostar bridge tours",
          "Mosta nightlife",
        ];
        for (const input of legit) {
          const out = scrubHybridPacketPii(input);
          expect(out.text, input).toBe(input);
          expect(out.found, input).toBe(false);
        }
        // Legit scenic segment beside an address survives.
        expect(scrubHybridPacketPii(
          "silent-city sunsets, 13 Palm Walk, Mdina").text)
          .toBe("silent-city sunsets, [pii]");
        expect(scrubHybridPacketPii(
          "bay views, 13PalmWalk,Mdina").text)
          .toBe("bay views, [pii]");
        for (const input of ["Palm Walk, Mdina",
          "Palm Sunsets, Mdina", "13 Palm Walk, Mdina",
          "Mdina silent city sunsets, Flat Q"]) {
          expect(scrubHybridPacketPii(input).text, input)
            .toBe("[pii]");
        }
      }, 60_000);

    test("benchmark: warmed 4000-char avg under 100ms",
      () => {
        const cases: Array<[string, string]> = [
          ["legit-4000", ("42 sqm terrace with sea views, "
            + "open daily, from €49, sleeps 4 guests, "
            + "13 may 2026, victoria sponge and mdina glass. ")
            .repeat(34).slice(0, 4000)],
          ["glued-4000", ("13PalmWalk,Mosta TODO ___ "
            + "PLACEHOLDER loremipsum123 silent-city "
            + "sunsets, Mdina bay views, guided walks. ")
            .repeat(40).slice(0, 4000)],
          ["camel-4000", ("SunsetCafeteria BoardWalk "
            + "StreetFood AcmeDental BayView serves lunch "
            + "daily in Mosta. ").repeat(45).slice(0, 4000)],
          ["town-4000", ("13 Palm Walk (St.Paul's Bay) "
            + "TODO, San Ġiljan, 13 Palm Walk, Santa "
            + "Luċija nightlife, Ta'.Xbiex diving. ")
            .repeat(40).slice(0, 4000)],
          ["long-token-4000", "a".repeat(4000)],
        ];
        for (const [name, text] of cases) {
          for (let i = 0; i < 3; i++) scrubHybridPacketPii(text);
          const start = performance.now();
          const n = 10;
          for (let i = 0; i < n; i++) scrubHybridPacketPii(text);
          const avg = (performance.now() - start) / n;
          expect(avg, `${name} avg ${avg.toFixed(1)}ms`)
            .toBeLessThan(100);
        }
      }, 120_000);
  });

const ON: HybridResolverConfig = {
  enabled: true, provider: "groq",
  baseUrl: "https://api.groq.com/openai/v1",
  model: "openai/gpt-oss-120b", apiKey: "mock-key-not-real",
  timeoutMs: 1_000, maxTokens: 600,
};
const SECTOR_SURFACES = [
  { sector: "clinics", identity: "Acme Gnathology",
    evidence: "gnathology and bite splint work" },
  { sector: "hotels", identity: "Casa Agriturismo",
    evidence: "agriturismo among olive groves, "
      + "silent-city sunsets and bay views" },
  { sector: "restaurants", identity: "Sunset Estaminet",
    evidence: "estaminet serves estaminet fare daily" },
  { sector: "real-estate", identity: "Acme Emphyteusis",
    evidence: "emphyteusis and laudemium transfers" },
  { sector: "salons-spas-fitness", identity: "Henna Artistry Studio",
    evidence: "henna artistry and body painting" },
] as const;

describe("fixloop19c per-sector packet surfaces (mock)",
  () => {
    for (const fixture of SECTOR_SURFACES) {
      test(`${fixture.sector}: TODO joint + glued town + `
        + "placeholder class never leave packet, "
        + "nothing invented", async () => {
          const calls: string[] = [];
          const fetchFn = (async (_url: unknown,
            init?: { body?: unknown }) => {
            calls.push(String(init?.body ?? ""));
            return {
              ok: true, status: 200,
              json: async () => ({
                choices: [{ message: { content: "{}" } }],
              }),
            } as Response;
          }) as typeof fetch;
          const svc = new HybridResolverService(ON, fetchFn);
          await svc.resolve({
            sector: fixture.sector,
            identity: `${fixture.identity}, `
              + "13PalmWalk,Mosta TODO",
            placesIdentity: "StPaulsBay13PalmWalk TODO123",
            evidence: `${fixture.evidence}, `
              + "PLACEHOLDER loremipsum123, "
              + "13_Palm_Walk_Mdina",
          });
          expect(calls.length).toBe(1);
          const body = calls[0]!;
          for (const leak of ["Mosta", "Mdina", "PalmWalk",
            "Palm Walk", "TODO", "PLACEHOLDER",
            "loremipsum", "StPaulsBay",
            "zzsainttownzz", "zzlegitphrasezz", "zzunitzz"]) {
            expect(body, `${fixture.sector} -> ${leak}`)
              .not.toContain(leak);
          }
        }, 60_000);
    }

    test("flag OFF: zero calls, deterministic untouched",
      async () => {
        let calls = 0;
        const fetchFn = (async () => {
          calls++;
          throw new Error("must not be called");
        }) as typeof fetch;
        const svc = new HybridResolverService(
          { ...ON, enabled: false }, fetchFn);
        const r = await svc.resolve({
          sector: "clinics",
          identity: "Acme Gnathology, "
            + "Mosta (TODO) 13PalmWalk ___",
          evidence: "silent-city sunsets, Mdina",
        });
        expect(calls).toBe(0);
        expect(r.hybrid).toBeUndefined();
      }, 60_000);
  });
