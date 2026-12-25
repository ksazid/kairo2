/**
 * Fix-loop18 Slice C (QA 5a107cc, Slice C 290/330):
 * saint town packet scrub 168/192 — parenthesised town
 * 0/6, TODO between town/street 0/2, "St Pauls' Bay"
 * orphan, "Ta'.Xbiex", diacritic "San Ġiljan" / "Santa
 * Luċija" leaks; legit silent-city evenings/guided
 * walks and implants-and-crowns over-scrubbed; glued
 * placeholder "X_X_X" / "loremipsum" leaked. Local
 * only, flag OFF in production, mock fetch only — no
 * live/Places/real Groq. Whole-span sentinel scrub in
 * every glued/parenthesised/postcode/street ordering,
 * legit preservation with negative address shapes,
 * per-sector packet surfaces, warmed latency, flag-off.
 */
import { describe, expect, test } from "vitest";
import {
  HybridResolverService, scrubHybridPacketPii,
  type HybridResolverConfig,
} from "./hybrid-resolver";

const TOWNS = [
  "St. Paul's Bay", "St.Paul's Bay", "St Pauls' Bay",
  "St. Pauls' Bay", "StPaul's Bay", "stpaulsbay",
  "St/Paul's Bay", "St_Paul's_Bay", "Saint Paul's Bay",
  "St. Julian's", "San Ġiljan", "San Giljan",
  "Saint Lucia", "Santa Luċija", "Sta. Lucia",
  "San Ġwann", "St Gwann", "Ta'.Xbiex", "Ta' Xbiex",
  "TaXbiex", "Santa Venera", "San Pawl il-Baħar",
  "Mosta", "Żabbar", "Siġġiewi", "Ħal Safi", "Pietà",
];
const ADDRESS_SHAPES = [
  "13 Palm Walk, {T}", "13 Palm Walk {T}",
  "{T}, 13 Palm Walk", "{T} 13 Palm Walk",
  "Palm Walk, {T}", "{T}, Palm Walk",
  "13 Palm Walk ({T})", "({T}) 13 Palm Walk",
  "({T}), 13 Palm Walk", "13 Palm Walk, ({T})",
  "Palm Walk ({T})", "13 Palm Walk [{T}]",
  "Shop 3 ({T})", "Acme Dental ({T})",
  "SPB 1234 ({T}) 13 Palm Walk",
  "13 Palm Walk ({T}, SPB 1234)",
  "{T} TODO 13 Palm Walk", "13 Palm Walk TODO {T}",
  "{T}, TODO, 13 Palm Walk",
  "13 Palm Walk, TODO, {T}",
  "{T}, SPB 1234, 13 Palm Walk",
  "13 Palm Walk, {T}, SPB 1234",
  "Flat Q, {T}, 13 Palm Walk",
];
const LEGIT_TOWN_SHAPES = [
  "dental care, {T}", "{T} nightlife",
  "dental care ({T})", "({T}) nightlife",
  "nightlife ({T})", "{T}, dental care",
];

describe("fixloop18c packet town whole-span / legit", () => {
  test("town variants scrub whole-span in every "
    + "glued/parenthesised/postcode/street/TODO ordering",
    () => {
      for (const shape of ADDRESS_SHAPES) {
        for (const town of TOWNS) {
          const input = shape.replace("{T}", town);
          const out = scrubHybridPacketPii(input);
          expect(out.text, input).toBe("[pii]");
          expect(out.found, input).toBe(true);
        }
      }
      // Legit segment beside the address survives exact.
      expect(scrubHybridPacketPii(
        "dental care, 13 Palm Walk (St. Paul's Bay)").text)
        .toBe("dental care, [pii]");
      expect(scrubHybridPacketPii(
        "42 sqm terrace, (San Ġiljan), 13 Palm Walk").text)
        .toBe("42 sqm terrace, [pii]");
      expect(scrubHybridPacketPii(
        "dental care (13 Palm Walk, Mosta)").text)
        .toBe("dental care, [pii]");
      expect(scrubHybridPacketPii(
        "13 Palm Walk (Flat Q), Mosta").text).toBe("[pii]");
    }, 180_000);

  test("legit town marketing preserved exact, "
    + "wrapper included", () => {
    for (const shape of LEGIT_TOWN_SHAPES) {
      for (const town of TOWNS) {
        const input = shape.replace("{T}", town);
        const out = scrubHybridPacketPii(input);
        expect(out.text, input).toBe(input);
        expect(out.found, input).toBe(false);
      }
    }
  }, 180_000);

  test("TODO joint: legit/town-locality sides keep "
    + "the redacted marker exact", () => {
    const cases: Array<[string, string]> = [
      ["dental care TODO Mosta", "dental care [pii] Mosta"],
      ["Mosta TODO dental care", "Mosta [pii] dental care"],
      ["dental care, TODO, Mosta",
        "dental care, [pii], Mosta"],
      ["TODO Mosta", "[pii] Mosta"],
      ["Mosta TODO", "Mosta [pii]"],
      ["TODO, 13 Palm Walk", "[pii]"],
      ["13 Palm Walk, TODO", "[pii]"],
      ["call 00356 9912 3456, Mosta", "call [pii], Mosta"],
    ];
    for (const [input, expected] of cases) {
      expect(scrubHybridPacketPii(input).text, input)
        .toBe(expected);
    }
  }, 60_000);

  test("glued placeholder X_X_X / loremipsum redact",
    () => {
      const cases: Array<[string, string]> = [
        ["X_X_X dental care", "[pii] dental care"],
        ["x_x_x dental care", "[pii] dental care"],
        ["X_X_X_X dental care", "[pii] dental care"],
        ["X/X/X dental care", "[pii] dental care"],
        ["loremipsum dental care", "[pii] dental care"],
        ["LoremIpsum dental care", "[pii] dental care"],
        ["lorem_ipsum dental care", "[pii] dental care"],
        ["loremipsumdolorsitamet dental care",
          "[pii] dental care"],
        ["dental care X_X_X", "dental care [pii]"],
        ["dental care loremipsum", "dental care [pii]"],
        ["T_O_D_O dental care", "[pii] dental care"],
        // Legit prose lookalikes survive.
        ["things to do in Malta", "things to do in Malta"],
        ["to-do list dental care", "to-do list dental care"],
      ];
      for (const [input, expected] of cases) {
        expect(scrubHybridPacketPii(input).text, input)
          .toBe(expected);
      }
    }, 60_000);

  test("legit silent-city evenings/guided walks and "
    + "implants-and-crowns preserved, negatives scrub",
    () => {
      const legit = [
        "Mdina silent-city evenings",
        "Mdina, silent-city evenings",
        "silent-city evenings, Mdina",
        "Mdina silent city evenings",
        "Mdina silent city guided walks",
        "silent city guided walks, Mdina",
        "Mdina guided silent-city walks",
        "Mdina guided walks", "guided walks, Mdina",
        "implants and crowns, Mosta",
        "implants-and-crowns, Mosta",
        "dental implants and crowns, Valletta",
        "implants and crowns, St. Julian's",
        "13 palm trees and dental care",
      ];
      for (const input of legit) {
        const out = scrubHybridPacketPii(input);
        expect(out.text, input).toBe(input);
        expect(out.found, input).toBe(false);
      }
      // Legit segment beside an address survives exact.
      expect(scrubHybridPacketPii(
        "implants and crowns, 13 Palm Walk, Mosta").text)
        .toBe("implants and crowns, [pii]");
      expect(scrubHybridPacketPii(
        "silent-city evenings, 13 Palm Walk, Mdina").text)
        .toBe("silent-city evenings, [pii]");
      expect(scrubHybridPacketPii(
        "implants and crowns, Flat Q").text)
        .toBe("implants and crowns, [pii]");
      for (const input of ["Palm Walk, Mdina",
        "Palm Walks, Mdina", "Mdina, Palm Walk",
        "13 Palm Walk, Mdina",
        "Mdina silent city walks, Flat Q"]) {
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
        ["town-variants-4000", ("13 Palm Walk (St.Paul's Bay) "
          + "TODO, San Ġiljan, 13 Palm Walk, Santa Luċija "
          + "nightlife, Ta'.Xbiex diving. ")
          .repeat(40).slice(0, 4000)],
        ["placeholder-glued-4000", ("X_X_X loremipsum TODO "
          + "dental care, implants and crowns, silent-city "
          + "evenings. ").repeat(57).slice(0, 4000)],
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
      + "silent-city evenings" },
  { sector: "restaurants", identity: "Sunset Cafeteria",
    evidence: "Sunset Cafeteria serves estaminet fare daily" },
  { sector: "real-estate", identity: "Acme Emphyteusis",
    evidence: "emphyteusis and laudemium transfers" },
  { sector: "salons-spas-fitness", identity: "Henna Artistry Studio",
    evidence: "henna artistry and body painting" },
] as const;

describe("fixloop18c per-sector packet surfaces (mock)",
  () => {
    for (const fixture of SECTOR_SURFACES) {
      test(`${fixture.sector}: parenthesised/diacritic `
        + "town + TODO + glued placeholder never leave "
        + "packet, nothing invented", async () => {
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
              + "13 Palm Walk (St Pauls' Bay) TODO",
            placesIdentity: "San Ġiljan TODO 13 Palm Walk",
            evidence: `${fixture.evidence}, `
              + "Santa Luċija, 13 Palm Walk",
          });
          expect(calls.length).toBe(1);
          const body = calls[0]!;
          for (const leak of ["Pauls", "Ġiljan", "Luċija",
            "Palm Walk", "TODO", "X_X_X", "loremipsum",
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
            + "13 Palm Walk (St Pauls' Bay) TODO",
          evidence: "implants and crowns",
        });
        expect(calls).toBe(0);
        expect(r.hybrid).toBeUndefined();
      }, 60_000);
  });
