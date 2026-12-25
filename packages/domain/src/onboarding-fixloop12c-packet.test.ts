/**
 * Fix-loop12 Slice C (QA 72fe152, packet 40/43): measure+concept
 * preservation after a preceding segment ("crown work, 18 kg
 * weighted vest"), reverse concept+measure order
 * ("maisonette/penthouse/apartment/weighted vest + measure"),
 * and spaced/grouped IBAN full redaction ("MT84 … 456" leaked
 * head+tail). Local only, flag OFF, no live/Places/Groq.
 * Held-out variants per demo sector, beside-address segments,
 * legit date/price/dimension/quantity/concept shapes, and
 * negative address shapes sharing the silhouette.
 */
import { describe, expect, test } from "vitest";
import { scrubHybridPacketPii } from "./hybrid-resolver";

const PRECEDING_BARE = [
  // clinics / dental / aesthetics
  "crown work, 18 kg weighted vest",
  "crown work, 5 ml filler",
  "implant work, 15 mm implant",
  "hygiene appointment, 5 ml filler",
  "teeth cleaning, 5 ml filler",
  // hotels / experiences
  "sea views, 42 sqm roof terrace",
  "breakfast included, 19 inch flat screen",
  "roof terrace, 42 sqm balcony",
  "airport transfer, 42 kg luggage",
  "late checkout, 19 inch screen",
  "baggage storage, 42 kg luggage",
  // restaurants / cafes
  "wine list, 750 ml wine bottle",
  "fresh pasta, 500 g steak",
  "wood fired pizza, 750 ml wine bottle",
  // real estate
  "sea views, 120 sqm maisonette",
  "open plan, 90 sqm apartment",
  // salons / spas / fitness
  "strength training, 18 kg weighted vest",
  "group classes, 16 kg kettlebell",
  "hot stone massage, 18 kg weighted vest",
  "lash extensions, 30 g cream",
  "spray tans, 30 g cream",
  // joints
  "crown work 18 kg weighted vest",
  "crown work / 18 kg weighted vest",
  "crown work - 18 kg weighted vest",
  "crown work, 18kg weighted vest",
];

const REVERSE_BARE = [
  "filler 5 ml",
  "implant 15 mm",
  "roof terrace 42 sqm",
  "flat screen 19 inch",
  "wine bottle 750 ml",
  "steak 500 g",
  "maisonette 120 sqm",
  "penthouse 85 sqm",
  "apartment 90 sqm",
  "flat 90 sqm",
  "studio 42 sqm",
  "garage 30 sqm",
  "villa 200 sqm",
  "townhouse 150 sqm",
  "bungalow 110 sqm",
  "warehouse 500 sqm",
  "living room 42 sqm",
  "tennis court 42 sqm",
  "swimming lane 25 m",
  "weighted vest 18 kg",
  "kettlebell 16 kg",
  "dumbbells 20 kg",
  "crown work 5 ml",
  // joints / unit forms / casing
  "maisonette-120-sqm",
  "penthouse/85/sqm",
  "apartment 90sqm",
  "weighted-vest 18-kg",
  "maisonette 120 m²",
  "penthouse 85 sq m",
  "apartment 90 square metres",
  "Maisonette 120 SQM",
];

const BESIDE_ADDRESS: Array<[string, string[]]> = [
  ["crown work, 18 kg weighted vest, attard, flat q",
    ["crown work", "18 kg weighted vest"]],
  ["attard, flat q, crown work, 5 ml filler",
    ["crown work", "5 ml filler"]],
  ["crown work, attard, flat q, 18 kg weighted vest",
    ["crown work", "18 kg weighted vest"]],
  ["sea views, 42 sqm roof terrace, attard, flat q",
    ["sea views", "42 sqm roof terrace"]],
  ["wine list, 750 ml wine bottle, attard, flat q",
    ["wine list", "750 ml wine bottle"]],
  ["open plan, 90 sqm apartment, attard, flat q",
    ["open plan", "90 sqm apartment"]],
  ["strength training, 18 kg weighted vest, attard, flat q",
    ["strength training", "18 kg weighted vest"]],
  ["crown work / 5 ml filler / attard / flat q",
    ["crown work", "5 ml filler"]],
  ["crown work - 18 kg weighted vest - attard - flat q",
    ["crown work", "18 kg weighted vest"]],
  ["42 sqm terrace - attard - flat q", ["42 sqm terrace"]],
  ["42 sqm terrace / attard / flat q", ["42 sqm terrace"]],
  ["maisonette 120 sqm, attard, flat q", ["maisonette 120 sqm"]],
  ["penthouse 85 sqm, attard, flat q", ["penthouse 85 sqm"]],
  ["apartment 90 sqm, attard, flat q", ["apartment 90 sqm"]],
  ["weighted vest 18 kg, attard, flat q", ["weighted vest 18 kg"]],
  ["attard, flat q, maisonette 120 sqm", ["maisonette 120 sqm"]],
  ["roof terrace 42 sqm, attard, flat q", ["roof terrace 42 sqm"]],
  ["wine bottle 750 ml, attard, flat q", ["wine bottle 750 ml"]],
  ["kettlebell 16 kg, attard, flat q", ["kettlebell 16 kg"]],
  ["maisonette 120 sqm with 42 sqm terrace, attard, flat q",
    ["maisonette 120 sqm", "42 sqm terrace"]],
  ["weighted vest 18 kg and dumbbells 20 kg, attard, flat q",
    ["weighted vest 18 kg", "dumbbells 20 kg"]],
];

const IBAN_GROUPED = [
  "MT84 MALT 0110 0001 2345 6789 0123 456",
  "MT 84 MALT 0110 0001 2345 6789 0123 456",
  "M T 8 4 M A L T 0 1 1 0 0 0 0 1 2 3 4 5 6 7 8 9 0 1 2 3 4 5 6",
  "MT84M ALT01 10000 12345 67890 12345 6",
  "MT84/MALT/0110/0001/2345/6789/0123/456",
  "MT84_MALT_0110_0001_2345_6789_0123_456",
  "MT84: MALT: 0110: 0001: 2345: 6789: 0123: 456",
  "MT84.MALT.0110.0001.2345.6789.0123.456",
  "MT84  MALT  0110  0001  2345  6789  0123  456",
  "MT84\tMALT\t0110\t0001\t2345\t6789\t0123\t456",
  "mt84 malt 0110 0001 2345 6789 0123 456",
  "MT84MALT01100001234567890123456",
  "GB29 NWBK 6016 1331 9268 19",
  "DE89 3704 0044 0532 0130 00",
  "FR14 2004 1010 0505 0001 3M02 606",
  "IT60 X054 2811 1010 0000 0123 456",
  "ES91 2100 0418 4502 0005 1332",
  "NL91 ABNA 0417 1643 00",
  "CH93 0076 2011 6238 5295 7",
  // truncated / overlong grouped runs redact whole in packet
  "MT84 MALT 0110 0001 2345 6789 0123 45",
  "MT84 MALT 0110 0001 2345 6789 0123 456 789",
  "MT84 MALT 0110 0001 2345",
];

const LEGIT = [
  "open 13 may 2026",
  "13.50 euro lunch",
  "€13 lunch deal",
  "13 x 5 metres",
  "13 cm x 5 cm",
  "13 rooms available",
  "13 treatment rooms",
  "dental care",
  "sea view rooms",
  "42 sqm garden",
  "42 sqm court",
  "25 m swimming lane",
  "5 km coastal road",
  "500 gb hard drive",
  "42 sqm tennis court",
  "MT84 42 sqm terrace",
  "DE89 42 kg luggage",
  "GB29 19 inch screen",
  "ab12cd34 product code",
];

const NEGATIVES: Array<[string, string[]]> = [
  ["13 palm walk, mosta", ["palm", "walk", "mosta"]],
  ["palm walk 13, mosta", ["palm", "walk", "mosta"]],
  ["palm terrace, mosta", ["palm", "terrace", "mosta"]],
  ["cobalt zephyr, attard, flat q", ["cobalt", "zephyr", "attard"]],
  ["cobalt zephyr 18 kg", ["cobalt", "zephyr"]],
  ["cobalt zephyr 18 kg dumbbells", ["cobalt", "zephyr"]],
  ["palm walk 18 kg weighted vest", ["palm", "walk"]],
  ["palm walk, 18 kg weighted vest", ["palm", "walk"]],
  ["palm street, 42 sqm terrace, attard, flat q",
    ["palm", "street", "attard"]],
  ["42 sqm palm walk, mosta", ["palm", "walk", "mosta"]],
  ["42 sqm terrace street, mosta", ["terrace street", "mosta"]],
  ["maisonette 120 sqm street, mosta", ["maisonette", "street", "mosta"]],
  ["42 sqm flat b, mosta", ["flat b", "mosta"]],
  ["42 sqm flat 2, mosta", ["flat 2", "mosta"]],
  ["13 kg mosta", ["kg", "mosta"]],
  ["penthouse 2, mosta", ["penthouse", "mosta"]],
  ["maisonette 120, mosta", ["maisonette", "mosta"]],
  ["flat b, cobalt zephyr, mosta", ["flat b", "cobalt", "mosta"]],
  ["triq il-kbira, mosta", ["triq", "kbira", "mosta"]],
  ["weighted vest 18 kg, palm walk, mosta", ["palm", "walk", "mosta"]],
];

describe("fixloop12c packet preceding/reverse/IBAN", () => {
  test("measure+concept after preceding segment preserved verbatim",
    () => {
      for (const legit of PRECEDING_BARE) {
        const out = scrubHybridPacketPii(legit);
        expect(out.found, legit).toBe(false);
        expect(out.text, legit).toBe(legit);
      }
    }, 60_000);

  test("reverse concept+measure preserved verbatim", () => {
    for (const legit of REVERSE_BARE) {
      const out = scrubHybridPacketPii(legit);
      expect(out.found, legit).toBe(false);
      expect(out.text, legit).toBe(legit);
    }
  }, 60_000);

  test("preceding/reverse measure beside address: kept, address scrubbed",
    () => {
      for (const [input, kept] of BESIDE_ADDRESS) {
        const out = scrubHybridPacketPii(input);
        expect(out.found, input).toBe(true);
        for (const phrase of kept) {
          expect(out.text, input).toContain(phrase);
        }
        for (const leak of ["attard", "flat q"]) {
          expect(out.text, `${input} -> ${leak}`).not.toContain(leak);
        }
        expect(out.text, input).not.toContain("rooms available");
      }
    }, 60_000);

  test("spaced/grouped IBAN fully redacted, no head/tail leak", () => {
    for (const iban of IBAN_GROUPED) {
      const out = scrubHybridPacketPii(iban);
      expect(out.found, iban).toBe(true);
      expect(out.text, iban).toBe("[pii]");
    }
  }, 60_000);

  test("IBAN beside legit/address: legit kept, IBAN+address scrubbed",
    () => {
      const cases: Array<[string, string[], string[]]> = [
        ["42 sqm terrace, MT84 MALT 0110 0001 2345 6789 0123 456, crown work",
          ["42 sqm terrace", "crown work"],
          ["MT84", "MALT", "456"]],
        ["crown work, MT84 MALT 0110 0001 2345 6789 0123 456, 5 ml filler",
          ["crown work", "5 ml filler"], ["MT84", "456"]],
        ["MT84 MALT 0110 0001 2345 6789 0123 456, attard, flat q",
          [], ["MT84", "456", "attard", "flat q"]],
        ["attard, flat q, GB29 NWBK 6016 1331 9268 19",
          [], ["GB29", "NWBK", "attard", "flat q"]],
        ["pay DE89 3704 0044 0532 0130 00 today",
          ["pay", "today"], ["DE89", "3704"]],
      ];
      for (const [input, kept, leaks] of cases) {
        const out = scrubHybridPacketPii(input);
        expect(out.found, input).toBe(true);
        for (const phrase of kept) {
          expect(out.text, input).toContain(phrase);
        }
        for (const leak of leaks) {
          expect(out.text, `${input} -> ${leak}`).not.toContain(leak);
        }
      }
    }, 60_000);

  test("legit date/price/dimension/quantity/concept preserved", () => {
    for (const legit of LEGIT) {
      const out = scrubHybridPacketPii(legit);
      expect(out.found, legit).toBe(false);
      expect(out.text, legit).toBe(legit);
    }
  }, 60_000);

  test("address shapes sharing the silhouette still scrub", () => {
    for (const [input, leaks] of NEGATIVES) {
      const out = scrubHybridPacketPii(input);
      expect(out.found, input).toBe(true);
      for (const leak of leaks) {
        expect(out.text, `${input} -> ${leak}`).not.toContain(leak);
      }
      expect(out.text, input).not.toContain("rooms available");
    }
  }, 60_000);
});
