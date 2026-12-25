/**
 * Fix-loop16 Slice C (QA 6dfffc7, packet 105/111):
 * dotted possessive town leaked ("St. Julian's",
 * "St. Paul's Bay" orphaning "Bay"), legit placeholder
 * corruption invented text into the packet, scrub latency
 * 1723ms, and legit town marketing phrases over-scrubbed.
 * Local only, flag OFF in production, mock fetch only —
 * no live/Places/real Groq. Per-sector packet surfaces,
 * dotted/curly/glued town orderings, placeholder-like
 * source text, internal sentinel corruption regressions,
 * legit town marketing preservation with negative address
 * shapes, and a warmed benchmark. Visual unchanged:
 * packet scrub only, no UI surface touched.
 */
import { describe, expect, test } from "vitest";
import {
  HybridResolverService, scrubHybridPacketPii,
  type HybridResolverConfig,
} from "./hybrid-resolver";

const DOTTED_TOWN_ADDRESSES = [
  // clinics / dental / aesthetics
  "St. Julian's, 13 Palm Walk",
  "13 Palm Walk, St. Julian's",
  "St. Julian’s, 13 Palm Walk",
  "13 Palm Walk, St. Julian’s",
  // hotels / experiences
  "St. Paul's Bay, 13 Palm Walk",
  "13 Palm Walk, St. Paul's Bay",
  "St. Paul’s Bay, Palm Walk",
  "Palm Ave., St. Paul's Bay",
  // restaurants / cafes
  "St.Julian's, Palm Walk",
  "St . Julian's, Palm Walk",
  "Flat Q, St. Julian's, 13 Palm Walk",
  // real estate
  "St. Venera, 13 Palm Walk",
  "13 Palm Walk, Sta. Lucia",
  "San Gwann, 13 Palm Walk",
  // salons / spas / fitness
  "St. Paul's, Palm Walk",
  "Palm Walk, St. Paul's",
];

const PLACEHOLDER_LIKE: Array<[string, string]> = [
  ["[town] dental care", "[pii] dental care"],
  ["{{name}} dental care", "[pii] dental care"],
  ["${price} dental care", "[pii] dental care"],
  ["lorem ipsum dental care", "[pii] dental care"],
  ["TBD dental care", "[pii] dental care"],
  ["[TOWN] clinic", "[pii] clinic"],
  ["[town], Mosta, dental care", "[pii], Mosta, dental care"],
  ["[dental care] clinic", "[dental care] clinic"],
];

const SENTINEL_REGRESSIONS: Array<[string, string]> = [
  ["42 sqm terrace, 13 may 2026",
    "42 sqm terrace, 13 may 2026"],
  ["42 sqm terrace, Mosta, 13 Palm Walk",
    "42 sqm terrace, [pii]"],
  ["Mosta, 42 sqm terrace, 13 Palm Walk",
    "[pii], 42 sqm terrace, [pii]"],
  ["palm walk, 18 kg weighted vest",
    "[pii], 18 kg weighted vest"],
  ["roof terrace, 42 sqm balcony",
    "roof terrace, 42 sqm balcony"],
];

const LEGIT_TOWN_MARKETING = [
  "victoria sponge",
  "mdina glass",
  "safi bread and fontana fountain",
  "Valletta waterfront dining",
  "Mellieha bay beach club",
  "Qawra promenade walks",
  "St Julian's nightlife",
  "St Paul's Bay diving",
  "Mosta, nightlife",
  "nightlife, St Julian's",
];

const NEGATIVE_ADDRESSES = [
  "Mosta, Palm Walk",
  "Mosta Palm Walk",
  "Mosta, cobalt zephyr",
  "Valletta, Republic Street",
  "Sliema, Tower Road",
  "St Julian's, Palm Walk",
];

describe("fixloop16c packet dotted town / placeholder / legit", () => {
  test("dotted possessive town scrubs whole-span per sector",
    () => {
      for (const input of DOTTED_TOWN_ADDRESSES) {
        const out = scrubHybridPacketPii(input);
        expect(out.found, input).toBe(true);
        expect(out.text, input).toBe("[pii]");
      }
    }, 60_000);

  test("placeholder-like text redacts, never invented facts",
    () => {
      for (const [input, expected] of PLACEHOLDER_LIKE) {
        const out = scrubHybridPacketPii(input);
        expect(out.text, input).toBe(expected);
        expect(out.text).not.toContain("zzlegitphrasezz");
        expect(out.text).not.toContain("13 kg rooms");
      }
      for (const input of ["lorem ipsum, 13 Palm Walk",
        "TBD, 13 Palm Walk"]) {
        const out = scrubHybridPacketPii(input);
        expect(out.text, input).not.toContain("Palm Walk");
        expect(out.text, input).not.toContain("lorem");
        expect(out.text, input).not.toContain("TBD");
      }
    }, 60_000);

  test("internal legit sentinel never corrupts or invents",
    () => {
      for (const [input, expected] of SENTINEL_REGRESSIONS) {
        const out = scrubHybridPacketPii(input);
        expect(out.text, input).toBe(expected);
        expect(out.text).not.toContain("zzlegitphrasezz");
        expect(out.text).not.toContain("13 kg rooms");
      }
      const long = ("42 sqm terrace, open daily, from €49, "
        + "sleeps 4 guests, 13 may 2026. ").repeat(6).trim();
      expect(scrubHybridPacketPii(long).text).toBe(long);
    }, 60_000);

  test("legit town marketing preserved, addresses scrub",
    () => {
      for (const input of LEGIT_TOWN_MARKETING) {
        const out = scrubHybridPacketPii(input);
        expect(out.text, input).toBe(input);
        expect(out.found, input).toBe(false);
      }
      for (const input of NEGATIVE_ADDRESSES) {
        const out = scrubHybridPacketPii(input);
        expect(out.text, input).toBe("[pii]");
        expect(out.found, input).toBe(true);
      }
    }, 60_000);

  test("benchmark: warmed scrub well under 1723ms", () => {
    const cases: Array<[string, string]> = [
      ["legit-4000", ("42 sqm terrace with sea views, "
        + "open daily, from €49, sleeps 4 guests, "
        + "13 may 2026, victoria sponge and mdina glass. ")
        .repeat(34).slice(0, 4000)],
      ["address-4000", ("Flat Q, St. Paul's Bay, "
        + "13 Palm Walk, Mosta MST 1234, "
        + "call +356 2123 4567. ").repeat(54).slice(0, 4000)],
      ["town-marketing-4000", ("St Julian's nightlife, "
        + "Valletta waterfront dining, Mellieha bay "
        + "beach club, Qawra promenade walks. ")
        .repeat(40).slice(0, 4000)],
      ["placeholder-4000", ("[town] {{name}} lorem ipsum "
        + "TBD dental care, 42 sqm terrace. ")
        .repeat(66).slice(0, 4000)],
      ["long-token-4000", "a".repeat(4000)],
      ["short-address", "Flat Q, St. Paul's Bay, 13 Palm Walk"],
    ];
    for (const [name, text] of cases) {
      for (let i = 0; i < 3; i++) scrubHybridPacketPii(text);
      const start = performance.now();
      const n = 10;
      for (let i = 0; i < n; i++) scrubHybridPacketPii(text);
      const avg = (performance.now() - start) / n;
      // QA latency was 1723ms; warmed average must stay
      // well under it even on shared/throttled CPU.
      expect(avg, `${name} avg ${avg.toFixed(1)}ms`)
        .toBeLessThan(250);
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

describe("fixloop16c per-sector packet surfaces (mock only)", () => {
  for (const fixture of SECTOR_SURFACES) {
    test(`${fixture.sector}: dotted town + placeholder `
      + "never leave packet, nothing invented",
    async () => {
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
        identity: `${fixture.identity}, St. Julian's, `
          + "13 Palm Walk",
        placesIdentity: "13 Palm Walk, St. Paul's Bay",
        evidence: `${fixture.evidence}, `
          + "42 sqm terrace, 13 may 2026",
      });
      expect(calls.length).toBe(1);
      const body = calls[0]!;
      for (const leak of ["Julian", "Paul", "Palm Walk",
        "[town]", "{{name}}", "lorem", "TBD",
        "zzlegitphrasezz", "13 kg rooms"]) {
        expect(body, `${fixture.sector} -> ${leak}`)
          .not.toContain(leak);
      }
    }, 60_000);
  }

  test("placeholder-like evidence: zero calls, "
    + "nothing leaves packet", async () => {
      let calls = 0;
      const fetchFn = (async () => {
        calls++;
        throw new Error("must not be called");
      }) as typeof fetch;
      const svc = new HybridResolverService(ON, fetchFn);
      await svc.resolve({
        sector: "clinics",
        identity: "Acme Gnathology, St. Julian's, "
          + "13 Palm Walk",
        evidence: "gnathology and bite splint work, "
          + "[town] {{name}} lorem ipsum TBD",
      });
      expect(calls).toBe(0);
    }, 60_000);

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
        identity: "Acme Gnathology, St. Julian's, "
          + "13 Palm Walk",
        evidence: "gnathology and bite splint work",
      });
      expect(calls).toBe(0);
      expect(r.hybrid).toBeUndefined();
    }, 60_000);
});
