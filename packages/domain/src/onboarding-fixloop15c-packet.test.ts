/**
 * Fix-loop15 Slice C (QA 03b9af0, packet 55/63, legit
 * 57/57): town-first street leaked the whole street or
 * the town, postcode-first spaced/glued orphaned the
 * street or the postcode prefix, and a 00356 phone
 * over-scrubbed the legit word "call". Local only, flag
 * OFF in production, mock fetch only — no live/Places/
 * real Groq. Per-sector packet surfaces (identity /
 * places identity / evidence), every component ordering,
 * legit date/price/fraction/dimension/quantity matrix,
 * legit beside address, and negative address shapes
 * sharing the legit silhouette. Visual unchanged: packet
 * scrub only, no UI surface touched.
 */
import { describe, expect, test } from "vitest";
import {
  HybridResolverService, scrubHybridPacketPii,
  type HybridResolverConfig,
} from "./hybrid-resolver";

const TOWN_FIRST = [
  // clinics / dental / aesthetics
  "Mosta, 13 Palm Walk",
  "mosta, 13 palm walk",
  "Mosta 13 Palm Walk",
  "mosta 13 palm walk",
  "Mosta, Palm Walk 13",
  "Mosta, 13 Palm Street",
  "mosta, 13 palm street",
  "Mosta, Triq il-Kbira 13",
  "Mosta, 13 Triq il-Kbira",
  "mosta, triq il-kbira",
  // hotels / experiences
  "Sliema, 21 Tower Road",
  "Sliema, Tower Road",
  "St Julian's, 13 Palm Walk",
  "San Gwann, Palm Walk",
  // restaurants / cafes
  "Valletta, 5 Republic Street",
  "Valletta, Republic Street",
  "Mosta, Palm Walk",
  "mosta, palm walk",
  "Mosta Palm Walk",
  // real estate
  "Attard, Flat Q, 13 Palm Walk",
  "Mosta, Flat Q, Palm Walk",
  "Mosta, 13 cobalt zephyr",
  "mosta, 13 cobalt zephyr lane",
  // salons / spas / fitness + generic locality
  "Mosta / 13 / Palm Walk",
  "Mosta - 13 Palm Walk",
  "Mosta;Palm Walk",
  "Mosta: Palm Walk",
  "Mosta-Palm Walk",
  "Mosta/Palm Walk",
  "Mosta, 13 Palm Walk, MST 1234",
  "Mosta MST 1234, 13 Palm Walk",
  "Zephyrville, 13 Palm Walk",
  "Zephyrville, Palm Walk",
  "cobalt zephyr, 13 Palm Walk",
  "13 Palm, Mosta, Walk",
  "Palm, Mosta, Walk 13",
  "Palm Walk, Mosta, Flat Q",
  "Flat Q, Mosta, Palm Walk",
];

const POSTCODE_FIRST = [
  "MST 1234, 13 Palm Walk",
  "MST1234, 13 Palm Walk",
  "MST 1234 13 Palm Walk",
  "MST1234 13 Palm Walk",
  "mst 1234 palm walk",
  "mst1234 palm walk",
  "MST 1234, Palm Walk",
  "MST1234, Palm Walk",
  "MST 1234 Palm Walk, Mosta",
  "MST1234 Palm Walk Mosta",
  "MST 1234, Palm Walk 13",
  "MST1234 Palm Walk 13",
  "MST 1234, Triq il-Kbira",
  "MST1234 Triq il-Kbira",
  "MST 1234 triq il-kbira, mosta",
  "mst1234, 13 triq il-kbira",
  "MST 1234, 13 Palm Street, Mosta",
  "MST1234 13 palm street mosta",
  "MST 1234 Flat Q Palm Walk",
  "MST1234, Flat Q, 13 Palm Walk",
  "MST 1234 / Palm Walk / Mosta",
  "MST1234-Palm Walk",
  "MST-1234 Palm Walk",
  "MST/1234 Palm Walk",
  "MST.1234 Palm Walk",
  "MST 12 34 Palm Walk",
  "M S T 1234 Palm Walk",
  "MST  1234  Palm Walk",
  "MST1234,Palm Walk",
  "MST1234;Palm Walk",
  "MST1234Palm Walk",
  "MST 1234 cobalt zephyr",
  "mst1234 cobalt zephyr lane, mosta",
  "MST1234 Mosta Palm Walk",
  "Mosta MST1234 Palm Walk",
  "MST 1234, Mosta, 13 Palm Walk",
  "Mosta, MST 1234, Palm Walk",
  "MST-1234",
  "MST.1234",
];

const PHONE_CALL: Array<[string, string]> = [
  ["call 00356 9912 3456", "call [pii]"],
  ["call 0035699123456", "call [pii]"],
  ["call 00356-9912-3456", "call [pii]"],
  ["call 00356.9912.3456", "call [pii]"],
  ["call 00356/9912/3456", "call [pii]"],
  ["Call 00356 9912 3456 for dental care",
    "Call [pii] for dental care"],
  ["please call 00356 9912 3456", "please call [pii]"],
  ["call us 00356 9912 3456", "call us [pii]"],
  ["call: 00356 9912 3456", "call: [pii]"],
  ["call (00356) 9912 3456", "call [pii]"],
  ["call (00356)99123456", "call [pii]"],
  ["call 00 356 9912 3456", "call [pii]"],
  ["call 00356 99 12 34 56", "call [pii]"],
  ["call 00356 991 234 56", "call [pii]"],
  ["call 00356 99123456", "call [pii]"],
  ["call 003569912 3456", "call [pii]"],
  ["phone 00356 9912 3456", "phone [pii]"],
  ["tel 00356 9912 3456", "tel [pii]"],
  ["whatsapp 00356 9912 3456", "whatsapp [pii]"],
  ["ring 00356 9912 3456", "ring [pii]"],
  ["contact 00356 9912 3456", "contact [pii]"],
  ["call +356 9912 3456", "call [pii]"],
  ["call +35699123456", "call [pii]"],
  ["00356 9912 3456", "[pii]"],
  ["00356 9912 3456 dental care", "[pii] dental care"],
  ["dental care 00356 9912 3456", "dental care [pii]"],
  ["Mosta, call 00356 9912 3456", "Mosta, call [pii]"],
  ["Mosta, call us 00356 9912 3456", "Mosta, call us [pii]"],
  ["MST1234, call us 00356 9912 3456", "[pii], call us [pii]"],
  ["call 00356 9912 3456, Mosta", "call [pii], Mosta"],
  // bare country code / price silhouette is not a phone
  ["00356", "00356"],
  ["price 00356 euros", "price 00356 euros"],
];

const LEGIT_EXACT = [
  // town-first legit segments survive verbatim
  "Mosta, 13 treatment rooms",
  "Mosta, dental care",
  "dental care, Mosta",
  "Mosta, 40 covers",
  "Mosta, covers 40",
  "Mosta, 20 loungers",
  "Mosta, closes 13 may 2026",
  "Mosta, 13 may 2026",
  "Mosta, may 13 2026",
  "Mosta, 13/05/2026",
  "Mosta, 13 euros lunch",
  "Mosta, 13.50 euros",
  "Mosta, price 13.50",
  "Mosta, half price",
  "Mosta, 1/2 price lunch",
  "Mosta, 2/3 majority",
  "Mosta, 13 percent off",
  "Mosta, 42 sqm terrace",
  "Mosta, terrace 42 sqm",
  "Mosta, 42 sq.m. terrace",
  "Mosta, 13 x 5 metres",
  "Mosta, 13x5 metres",
  "Mosta, 13:00",
  "Mosta, room 13",
  "Mosta, suite 13",
  "Mosta, pjazza views",
  "Mosta, Palm Trees",
  "Mosta clinic",
  "Mosta dental care",
  "Mosta, sea view rooms",
  "Mosta, Valletta",
  "St Julian's bay views and St Paul's Bay hotel",
  "il-Belt, deal verified complimentary",
  // standalone legit silhouettes
  "13 may 2026",
  "13/05/2026",
  "may 2026",
  "Sep 2026",
  "2/3 majority",
  "1/2 price lunch",
  "price 13.50",
  "13 percent off",
  "13x5 metres",
  "13 x 5 metres",
  "call 13 may 2026",
  "call for 13 euros lunch",
  "42 sqm terrace, mosta",
  "terrace 42 sqm, mosta",
];

const POSTCODE_LEGIT: Array<[string, string]> = [
  ["MST 1234 dental care", "[pii], dental care"],
  ["MST1234, dental care", "[pii], dental care"],
  ["MST1234, 40 covers", "[pii], 40 covers"],
  ["MST 1234, 40 covers", "[pii], 40 covers"],
  ["MST1234 13 euros lunch", "[pii], 13 euros lunch"],
  ["MST1234, 13 may 2026", "[pii], 13 may 2026"],
  ["MST1234, 1/2 price lunch", "[pii], 1/2 price lunch"],
  ["MST1234, 42 sqm terrace", "[pii], 42 sqm terrace"],
  ["MST1234, 13 x 5 metres", "[pii], 13 x 5 metres"],
  ["MST1234, call 00356 9912 3456", "[pii], call [pii]"],
];

const LEGIT_BESIDE_ADDRESS: Array<[string, string[], string[]]> = [
  ["crown work, Mosta, 13 Palm Walk", ["crown work"],
    ["Mosta", "Palm", "Walk"]],
  ["dental care in Mosta, 13 Palm Walk", ["dental care"],
    ["Mosta", "Palm", "Walk"]],
  ["Mosta, 13 Palm Walk dental care", ["dental care"],
    ["Mosta", "Palm", "Walk"]],
  ["dental care, 13 Palm Walk", ["dental care"],
    ["Palm", "Walk"]],
  ["dental care MST 1234, 13 Palm Walk", ["dental care"],
    ["MST", "1234", "Palm", "Walk"]],
  ["Mosta, dental care, Palm Walk", ["dental care"],
    ["Mosta", "Palm", "Walk"]],
  ["Mosta dental care palm walk", ["dental care"],
    ["Mosta", "palm", "walk"]],
  ["prosthodontics Mosta, Palm Walk", ["prosthodontics"],
    ["Mosta", "Palm", "Walk"]],
  ["Mosta, Palm Walk, prosthodontics", ["prosthodontics"],
    ["Mosta", "Palm", "Walk"]],
  ["Mosta, Palm Walk, tennis court", ["tennis court"],
    ["Mosta", "Palm", "Walk"]],
  ["tennis court, Mosta, Palm Walk", ["tennis court"],
    ["Mosta", "Palm", "Walk"]],
  ["42 sqm terrace, attard, flat q", ["42 sqm terrace"],
    ["attard", "flat q"]],
  ["attard, flat q, crown work, 5 ml filler",
    ["crown work", "5 ml filler"], ["attard", "flat q"]],
  ["palm walk, 18 kg weighted vest", ["18 kg weighted vest"],
    ["palm", "walk"]],
];

const NEGATIVES: Array<[string, string[]]> = [
  ["Mosta, 1/2 palm walk", ["Mosta", "palm", "walk"]],
  ["1/2 Palm Walk, Mosta", ["Palm", "Walk", "Mosta"]],
  ["13 may walk, mosta", ["may", "walk", "mosta"]],
  ["Mosta, 13.50 palm walk", ["Mosta", "palm", "walk"]],
  ["Mosta, 13 percent walk", ["Mosta", "walk"]],
  ["13:00 palm walk, mosta", ["palm", "walk", "mosta"]],
  ["MST1234, 1/2 palm walk", ["MST", "palm", "walk"]],
  ["Zephyrville, 1/2 palm walk", ["Zephyrville", "palm"]],
  ["call 00356 9912 3456, Mosta, Palm Walk",
    ["9912", "3456", "Mosta", "Palm", "Walk"]],
  // room/suite beside a postcode is an address unit
  ["MST1234, room 13", ["MST", "room"]],
  ["MST1234, suite 13", ["MST", "suite"]],
];

describe("fixloop15c packet town/postcode-first + 00356 call", () => {
  test("town-first address scrubs whole-span per sector", () => {
    for (const input of TOWN_FIRST) {
      const out = scrubHybridPacketPii(input);
      expect(out.found, input).toBe(true);
      expect(out.text, input).toBe("[pii]");
    }
  }, 60_000);

  test("postcode-first spaced/glued scrubs whole-span", () => {
    for (const input of POSTCODE_FIRST) {
      const out = scrubHybridPacketPii(input);
      expect(out.found, input).toBe(true);
      expect(out.text, input).toBe("[pii]");
    }
  }, 60_000);

  test("00356 phone scrubs number only, call preserved", () => {
    for (const [input, expected] of PHONE_CALL) {
      const out = scrubHybridPacketPii(input);
      expect(out.text, input).toBe(expected);
      expect(out.found, input).toBe(expected.includes("[pii]"));
    }
  }, 60_000);

  test("legit dates/prices/fractions/dimensions/quantities "
    + "preserved verbatim", () => {
    for (const legit of LEGIT_EXACT) {
      const out = scrubHybridPacketPii(legit);
      expect(out.found, legit).toBe(false);
      expect(out.text, legit).toBe(legit);
    }
  }, 60_000);

  test("postcode-first legit: postcode scrubs, legit kept", () => {
    for (const [input, expected] of POSTCODE_LEGIT) {
      const out = scrubHybridPacketPii(input);
      expect(out.found, input).toBe(true);
      expect(out.text, input).toBe(expected);
    }
  }, 60_000);

  test("legit beside town/postcode-first address kept", () => {
    for (const [input, kept, leaks] of LEGIT_BESIDE_ADDRESS) {
      const out = scrubHybridPacketPii(input);
      expect(out.found, input).toBe(true);
      for (const phrase of kept) {
        expect(out.text, input).toContain(phrase);
      }
      for (const leak of leaks) {
        expect(out.text, `${input} -> ${leak}`)
          .not.toContain(leak);
      }
    }
  }, 60_000);

  test("address shapes sharing legit silhouette still scrub", () => {
    for (const [input, leaks] of NEGATIVES) {
      const out = scrubHybridPacketPii(input);
      expect(out.found, input).toBe(true);
      for (const leak of leaks) {
        expect(out.text, `${input} -> ${leak}`)
          .not.toContain(leak);
      }
    }
  }, 60_000);
});

/* Per-sector packet surfaces: identity, places identity
   and evidence each carry a town-first / postcode-first
   address and a 00356 call number into the mock packet;
   none of it may leave, the legit word call stays. */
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

describe("fixloop15c per-sector packet surfaces (mock only)", () => {
  for (const fixture of SECTOR_SURFACES) {
    test(`${fixture.sector}: identity/places/evidence `
      + "town+postcode-first + 00356 never leave packet",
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
        identity: `${fixture.identity}, Mosta, 13 Palm Walk`,
        placesIdentity: "MST1234 Palm Walk, Mosta",
        evidence: `${fixture.evidence}, MST 1234, Palm Walk, `
          + "call 00356 9912 3456",
      });
      expect(calls.length).toBe(1);
      const body = calls[0]!;
      for (const leak of ["Mosta", "Palm Walk", "MST1234",
        "MST 1234", "00356", "9912", "3456"]) {
        expect(body, `${fixture.sector} -> ${leak}`)
          .not.toContain(leak);
      }
      expect(body).toContain("call [pii]");
    }, 60_000);
  }

  test("flag OFF: zero calls, deterministic untouched", async () => {
    let calls = 0;
    const fetchFn = (async () => {
      calls++;
      throw new Error("must not be called");
    }) as typeof fetch;
    const svc = new HybridResolverService(
      { ...ON, enabled: false }, fetchFn);
    const r = await svc.resolve({
      sector: "clinics",
      identity: "Acme Gnathology, Mosta, 13 Palm Walk",
      evidence: "gnathology and bite splint work, "
        + "call 00356 9912 3456",
    });
    expect(calls).toBe(0);
    // Flag off returns the deterministic result untouched.
    expect(r.hybrid).toBeUndefined();
  }, 60_000);
});
