/**
 * Fix-loop17 Slice C (QA bb66961, Slice C 214/220, UI
 * 757/758): glued dotted town orphaned "Bay" after a
 * street ("13 Palm Walk St.Paul's Bay"), postcode-first
 * forms orphaned the town/house number, bare TODO leaked
 * into the packet, and legit "est. 2019" / "Mdina silent
 * city walks" over-scrubbed. Local only, flag OFF in
 * production, mock fetch only — no live/Places/real Groq.
 * All dotted/possessive saint towns in every ordering,
 * placeholder variants, over-scrub relief with negative
 * address shapes, per-sector packet surfaces, warmed
 * latency, and flag-off parity.
 */
import { describe, expect, test } from "vitest";
import {
  HybridResolverService, scrubHybridPacketPii,
  type HybridResolverConfig,
} from "./hybrid-resolver";

const SAINT_TOWNS = [
  "St. Paul's Bay", "St.Paul's Bay", "St Paul's Bay",
  "St. Julian's", "St.Julian's", "St Julian's",
  "Sta. Lucia", "Sta.Lucia", "San Gwann", "San.Gwann",
  "St. Venera", "Santa Venera", "Ta' Xbiex",
];
const ADDRESS_SHAPES = [
  "13 Palm Walk, {T}", "13 Palm Walk {T}",
  "Palm Walk, {T}", "Palm Walk {T}",
  "{T}, 13 Palm Walk", "{T} 13 Palm Walk",
  "{T}, Palm Walk", "Flat Q, {T}, 13 Palm Walk",
  "13 Palm Walk, Flat Q, {T}",
  "SPB 1234, 13 Palm Walk, {T}",
  "SPB1234 13 Palm Walk {T}",
  "13 Palm Walk, SPB 1234, {T}",
  "{T}, SPB 1234, 13 Palm Walk",
  "13 Palm Walk, {T}, SPB 1234",
  "Acme Dental, {T}", "Shop 3, {T}",
  "13 Palm Walk {T} SPB 1234",
  "13 Palm Walk/{T}", "13 Palm Walk - {T}",
  "{T}/13 Palm Walk",
];
const LEGIT_TOWN_SHAPES = [
  "dental care, {T}", "{T} diving", "{T}, dental care",
  "nightlife, {T}", "{T} nightlife",
];

describe("fixloop17c packet dotted town / TODO / legit", () => {
  test("dotted/possessive towns scrub whole-span, "
    + "no Bay/Paul/Julian orphan, every ordering", () => {
      for (const shape of ADDRESS_SHAPES) {
        for (const town of SAINT_TOWNS) {
          const input = shape.replace("{T}", town);
          const out = scrubHybridPacketPii(input);
          expect(out.text, input).toBe("[pii]");
          expect(out.found, input).toBe(true);
        }
      }
      // Legit segment beside the address survives exact.
      expect(scrubHybridPacketPii(
        "42 sqm terrace, St.Paul's Bay, 13 Palm Walk").text)
        .toBe("42 sqm terrace, [pii]");
      expect(scrubHybridPacketPii(
        "dental care, 13 Palm Walk, St.Paul's Bay").text)
        .toBe("dental care, [pii]");
      expect(scrubHybridPacketPii(
        "13 Palm Walk, SPB 1234, Mosta").text).toBe("[pii]");
    }, 120_000);

  test("legit saint-town marketing preserved exact", () => {
    for (const shape of LEGIT_TOWN_SHAPES) {
      for (const town of SAINT_TOWNS) {
        const input = shape.replace("{T}", town);
        const out = scrubHybridPacketPii(input);
        expect(out.text, input).toBe(input);
        expect(out.found, input).toBe(false);
      }
    }
  }, 120_000);

  test("TODO/TBD/XXX/lorem variants redact, never packet",
    () => {
      const cases: Array<[string, string]> = [
        ["TODO dental care", "[pii] dental care"],
        ["TODO: dental care", "[pii] dental care"],
        ["todo dental care", "[pii] dental care"],
        ["[todo] dental care", "[pii] dental care"],
        ["T.O.D.O. dental care", "[pii] dental care"],
        ["TBD dental care", "[pii] dental care"],
        ["T.B.D. dental care", "[pii] dental care"],
        ["XXX dental care", "[pii] dental care"],
        ["X X X dental care", "[pii] dental care"],
        ["x-x-x dental care", "[pii] dental care"],
        ["lorem ipsum dental care", "[pii] dental care"],
        ["lorem-ipsum dental care", "[pii] dental care"],
        ["dental care TODO", "dental care [pii]"],
        // Legit prose lookalikes survive.
        ["things to do in Malta", "things to do in Malta"],
        ["to-do list dental care", "to-do list dental care"],
      ];
      for (const [input, expected] of cases) {
        expect(scrubHybridPacketPii(input).text, input)
          .toBe(expected);
      }
      for (const input of ["TODO, 13 Palm Walk",
        "TODO St.Paul's Bay, 13 Palm Walk"]) {
        const out = scrubHybridPacketPii(input);
        expect(out.text, input).not.toContain("TODO");
        expect(out.text, input).not.toContain("Palm");
        expect(out.text, input).not.toContain("Bay");
      }
    }, 60_000);

  test("est. year + Mdina silent city preserved, "
    + "address negatives still scrub", () => {
      const legit = [
        "est. 2019", "est 2019", "est.2019",
        "Est. 2019 dental care", "family run est. 2019",
        "Mosta, est. 2019", "est. 2019, Mosta",
        "Mdina silent city walks",
        "mdina silent city walks",
        "Mdina, silent city walks",
        "silent city walks, Mdina",
        "Mdina silent-city walks",
        "Mdina guided walks", "Mdina heritage tours",
        "silent city, Mdina", "Mdina silent city",
      ];
      for (const input of legit) {
        const out = scrubHybridPacketPii(input);
        expect(out.text, input).toBe(input);
        expect(out.found, input).toBe(false);
      }
      expect(scrubHybridPacketPii(
        "est. 2019, 13 Palm Walk").text)
        .toBe("est. 2019, [pii]");
      expect(scrubHybridPacketPii(
        "13 Palm Walk, est. 2019").text)
        .toBe("[pii], est. 2019");
      for (const input of ["Palm Walk, Mdina",
        "Mdina, Palm Walk", "13 Palm Walk, Mdina",
        "Mdina silent city walks, Flat Q"]) {
        expect(scrubHybridPacketPii(input).text, input)
          .toBe("[pii]");
      }
    }, 60_000);

  test("benchmark: warmed 4000-char avg under 100ms", () => {
    const cases: Array<[string, string]> = [
      ["legit-4000", ("42 sqm terrace with sea views, "
        + "open daily, from €49, sleeps 4 guests, "
        + "13 may 2026, victoria sponge and mdina glass. ")
        .repeat(34).slice(0, 4000)],
      ["saint-glued-4000", ("13 Palm Walk St.Paul's Bay "
        + "SPB1234, Palm Walk St.Julian's, Sta.Lucia "
        + "nightlife, St.Paul's Bay diving. ")
        .repeat(40).slice(0, 4000)],
      ["placeholder-4000", ("TODO TBD XXX lorem ipsum "
        + "[town] {{name}} dental care, 42 sqm terrace. ")
        .repeat(57).slice(0, 4000)],
      ["est-mdina-4000", ("est. 2019, Mdina silent city "
        + "walks, family run since 2019, guided heritage "
        + "tours. ").repeat(48).slice(0, 4000)],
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
    evidence: "agriturismo among olive groves" },
  { sector: "restaurants", identity: "Sunset Cafeteria",
    evidence: "Sunset Cafeteria serves estaminet fare daily" },
  { sector: "real-estate", identity: "Acme Emphyteusis",
    evidence: "emphyteusis and laudemium transfers" },
  { sector: "salons-spas-fitness", identity: "Henna Artistry Studio",
    evidence: "henna artistry and body painting" },
] as const;

describe("fixloop17c per-sector packet surfaces (mock)", () => {
  for (const fixture of SECTOR_SURFACES) {
    test(`${fixture.sector}: glued town + TODO never `
      + "leave packet, nothing invented", async () => {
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
          + "13 Palm Walk St.Paul's Bay TODO",
        placesIdentity: "SPB1234 13 Palm Walk St.Julian's",
        evidence: `${fixture.evidence}, est. 2019, `
          + "Mdina silent city walks, TODO TBD",
      });
      expect(calls.length).toBe(1);
      const body = calls[0]!;
      for (const leak of ["Julian", "Paul", "Palm Walk",
        "TODO", "TBD", "zzsainttownzz",
        "zzlegitphrasezz"]) {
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
          + "13 Palm Walk St.Paul's Bay TODO",
        evidence: "gnathology and bite splint work",
      });
      expect(calls).toBe(0);
      expect(r.hybrid).toBeUndefined();
    }, 60_000);
});
