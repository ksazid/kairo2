/**
 * Fix-loop13 Slice C (QA 9270369, packet 129/140): reverse
 * concept+measure + lone lane/gardens/court/place + town
 * leaked whole, dotted sq.m. measure over-scrubbed, and
 * legit closes-date / price-amount-euro / euros-plural /
 * covers-loungers quantities / room-suite numbers
 * over-scrubbed. Local only, flag OFF, no live/Places/Groq.
 * Per-sector surfaces, every component ordering, legit
 * matrix, beside-address segments, and negative address
 * shapes sharing the silhouette. Visual unchanged: packet
 * scrub only, no UI surface touched.
 */
import { describe, expect, test } from "vitest";
import { scrubHybridPacketPii } from "./hybrid-resolver";

const REVERSE_SUFFIX_TOWN = [
  // clinics / dental / aesthetics
  "filler 5 ml lane, mosta",
  "implant 15 mm gardens, attard",
  "serum 30 ml court, sliema",
  "cream 30 g place, valletta",
  // hotels / experiences
  "roof terrace 42 sqm court, mosta",
  "flat screen 19 inch place, sliema",
  "terrace 42 sqm lane, attard",
  "balcony 20 sqm gardens, mosta",
  // restaurants / cafes
  "wine bottle 750 ml gardens, mosta",
  "steak 500 g place, attard",
  "pizza 500 g lane, sliema",
  // real estate
  "maisonette 120 sqm lane, mosta",
  "penthouse 85 sqm gardens, attard",
  "apartment 90 sqm court, sliema",
  "villa 200 sqm place, valletta",
  "townhouse 150 sqm lane, mosta",
  "bungalow 110 sqm gardens, attard",
  // salons / spas / fitness
  "weighted vest 18 kg lane, mosta",
  "kettlebell 16 kg gardens, attard",
  "dumbbells 20 kg court, sliema",
  "treadmill 2 m place, mosta",
];

const ORDERINGS = [
  // forward measure + concept + suffix + town
  "120 sqm maisonette lane, mosta",
  "85 sqm penthouse place, valletta",
  "18 kg weighted vest gardens, mosta",
  "42 sqm roof terrace lane, mosta",
  // measure + suffix + town, no concept
  "120 sqm lane, mosta",
  "42 sqm gardens, attard",
  "42 sqm court, mosta",
  "42 sqm place, mosta",
  // concept + suffix + measure + town
  "maisonette lane 120 sqm, mosta",
  "palm lane 120 sqm, mosta",
  "lane 120 sqm, mosta",
  "gardens 42 sqm, mosta",
  // suffix + concept + measure + town
  "lane maisonette 120 sqm, mosta",
  "gardens penthouse 85 sqm, attard",
  // suffix + measure + concept + town
  "lane 120 sqm maisonette, mosta",
  "court 42 sqm terrace, mosta",
  // town first, comma and bare
  "mosta, maisonette 120 sqm lane",
  "mosta maisonette 120 sqm lane",
  "attard, penthouse 85 sqm gardens",
  // town interleaved
  "maisonette 120 sqm mosta lane",
  "120 sqm maisonette mosta lane",
  "lane mosta maisonette 120 sqm",
  "mosta lane maisonette 120 sqm",
  "maisonette mosta lane 120 sqm",
  // separators
  "maisonette 120 sqm / lane / mosta",
  "maisonette 120 sqm - gardens - mosta",
  "maisonette-120-sqm-lane, mosta",
  "maisonette 120 sqm lane mosta",
  // unit / postcode context instead of town
  "maisonette 120 sqm lane, flat q",
  "maisonette 120 sqm lane, mst 1234",
  "maisonette 120 sqm lane attard flat q",
  "maisonette 120 sqm lane, attard, flat q",
  "attard, flat q, maisonette 120 sqm lane",
];

const SQM_LEGIT = [
  "42 sq.m. terrace",
  "terrace 42 sq.m.",
  "maisonette 120 sq.m.",
  "120 sq.m. maisonette",
  "42 sq. m. terrace",
  "42 sq.m terrace",
  "42 sq m. terrace",
  "42sq.m. terrace",
  "penthouse 85 sq.m.",
  "85 sq.m. penthouse",
  "crown work, 42 sq.m. terrace",
  "42 sq.m. terrace, mosta",
  "maisonette 120 sq.m., mosta",
];

const LEGIT = [
  // closes date / time
  "closes 13 may 2026",
  "closes 13 may",
  "closes on 13 may 2026",
  "offer closes 13 may 2026",
  "closes may 13 2026",
  "closes 13/05/2026",
  "closes 13-05-2026",
  "closes 13.05.2026",
  "closes 13th may 2026",
  "closing 13 may 2026",
  "starts 13 may 2026",
  "ends 13 may 2026",
  "closes 13:00",
  "open 13 may 2026",
  "13 may 2026",
  // price amount euro / euros plural, every ordering
  "price amount euro 13",
  "price amount euros 13",
  "amount euro 13",
  "euro amount 13",
  "euros amount 13",
  "13 euro amount",
  "13 euros amount",
  "price amount 13 euro",
  "price amount 13 euros",
  "amount 13 euros lunch",
  "13 euros lunch",
  "lunch 13 euros",
  "13.50 euros lunch",
  "13 euro lunch",
  "price 13 euros per person",
  "amount: euro 13.50",
  "price amount €13",
  "€13 lunch deal",
  "13.50 euro lunch",
  // covers / loungers quantities, both orders
  "40 covers",
  "covers 40",
  "40 covers available",
  "covers 40 guests",
  "restaurant 40 covers",
  "dining covers 40",
  "20 loungers",
  "loungers 20",
  "20 sun loungers",
  "sun loungers 20 available",
  "pool 20 loungers",
  // room / suite numbers outside address context
  "room 13",
  "suite 13",
  "rooms 13",
  "suites 13",
  "room number 13",
  "suite no. 13",
  "room 101",
  "suite 101",
  "room 13 available",
  "suite 2 available",
  "sea view room 13",
  "deluxe suite 13",
  "room 13 sea view",
  "13 rooms",
  "13 suites",
  "room 13, mosta",
  "suite 13, mosta",
  "sea views, room 13",
  // prior legit guards: dates/prices/dimensions/concepts
  "13 x 5 metres",
  "13 cm x 5 cm",
  "13 treatment rooms",
  "dental care",
  "sea view rooms",
  "42 sqm garden",
  "42 sqm court",
  "42 sqm lane",
  "42 sqm gardens",
  "42 sqm place",
  "42 sqm garden, mosta",
  "25 m swimming lane",
  "swimming lane 25 m",
  "swimming lane 25 m, mosta",
  "42 sqm tennis court",
  "tennis court 42 sqm",
  "tennis court 42 sqm, mosta",
  "maisonette 120 sqm",
  "120 sqm maisonette",
  "crown work, 18 kg weighted vest",
  "weighted vest 18 kg",
  "garden 42 sqm, mosta",
  "gardens 42 sqm",
  "court 42 sqm",
  "lane 42 sqm",
  "roof garden 42 sqm",
];

const LEGIT_BESIDE_ADDRESS: Array<[string, string[]]> = [
  ["closes 13 may 2026, attard, flat q", ["closes 13 may 2026"]],
  ["attard, flat q, closes 13 may 2026", ["closes 13 may 2026"]],
  ["price amount euro 13, attard, flat q",
    ["price amount euro 13"]],
  ["13 euros lunch, attard, flat q", ["13 euros lunch"]],
  ["40 covers, attard, flat q", ["40 covers"]],
  ["covers 40, attard, flat q", ["covers 40"]],
  ["20 loungers, attard, flat q", ["20 loungers"]],
  ["42 sq.m. terrace, attard, flat q", ["42 sq.m. terrace"]],
  ["maisonette 120 sq.m., attard, flat q",
    ["maisonette 120 sq.m."]],
  ["crown work, maisonette 120 sqm lane, mosta", ["crown work"]],
  ["maisonette 120 sqm lane, mosta, crown work", ["crown work"]],
  ["sea views, penthouse 85 sqm gardens, attard", ["sea views"]],
  // comma-separated legit concept beside lane+town address:
  // concept survives, lane+town scrub
  ["maisonette 120 sqm, lane, mosta", ["maisonette 120 sqm"]],
  ["lane, mosta, maisonette 120 sqm", ["maisonette 120 sqm"]],
];

const NEGATIVES: Array<[string, string[]]> = [
  // sq.m. in address context still scrubs whole
  ["42 sq.m. palm walk, mosta", ["palm", "walk", "mosta", "sq"]],
  ["maisonette 120 sq.m. lane, mosta",
    ["maisonette", "lane", "mosta", "sq"]],
  ["42 sq.m. lane, mosta", ["lane", "mosta", "sq"]],
  ["42 sq.m. terrace, palm walk, mosta", ["palm", "walk", "mosta"]],
  // room/suite as address unit scrubs
  ["room 13, palm walk, mosta", ["room", "palm", "walk", "mosta"]],
  ["suite 13 palm walk, mosta", ["suite", "palm", "mosta"]],
  ["palm walk, room 13, mosta", ["room", "palm", "mosta"]],
  ["room 13, attard, flat q", ["room", "attard", "flat q"]],
  ["suite 13 lane, mosta", ["suite", "lane", "mosta"]],
  // legit phrase riding on suffix+town address line scrubs
  ["40 covers lane, mosta", ["covers", "lane", "mosta"]],
  ["20 loungers gardens, mosta", ["loungers", "gardens", "mosta"]],
  ["closes 13 may lane, mosta", ["may", "lane", "mosta"]],
  ["price amount euro 13 lane, mosta",
    ["price", "lane", "mosta"]],
  // prior passes preserved: street/phone/ID/wa.me/IBAN
  ["13 palm walk, mosta", ["palm", "walk", "mosta"]],
  ["palm walk 18 kg weighted vest", ["palm", "walk"]],
  ["cobalt zephyr 18 kg", ["cobalt", "zephyr"]],
  ["maisonette 120 sqm street, mosta",
    ["maisonette", "street", "mosta"]],
  ["42 sqm palm walk, mosta", ["palm", "walk", "mosta"]],
  ["wa.me/35699123456", ["wa.me", "99123456"]],
  ["call +356 9912 3456", ["9912", "3456"]],
  ["id 123456m", ["123456"]],
  ["MT84 MALT 0110 0001 2345 6789 0123 456",
    ["MT84", "MALT", "456"]],
  ["triq il-kbira, mosta", ["triq", "kbira", "mosta"]],
  ["flat b, cobalt zephyr, mosta", ["flat b", "cobalt", "mosta"]],
  ["room 13 mst 1234", ["room", "mst", "1234"]],
  ["mst 1234 room 13", ["mst", "1234", "room"]],
  ["palm garden 42 sqm, mosta", ["palm", "garden"]],
];

describe("fixloop13c packet suffix-town/sq.m./legit guards", () => {
  test("reverse concept+measure+lane/gardens/court/place+town "
    + "scrubs whole per sector", () => {
    for (const input of REVERSE_SUFFIX_TOWN) {
      const out = scrubHybridPacketPii(input);
      expect(out.found, input).toBe(true);
      expect(out.text, input).toBe("[pii]");
    }
  }, 60_000);

  test("whole address span scrubs in every ordering", () => {
    for (const input of ORDERINGS) {
      const out = scrubHybridPacketPii(input);
      expect(out.found, input).toBe(true);
      expect(out.text, input).toBe("[pii]");
    }
  }, 60_000);

  test("sq.m. measure legit preserved verbatim", () => {
    for (const legit of SQM_LEGIT) {
      const out = scrubHybridPacketPii(legit);
      expect(out.found, legit).toBe(false);
      expect(out.text, legit).toBe(legit);
    }
  }, 60_000);

  test("legit closes/price/euros/covers/loungers/room/suite "
    + "and prior guards preserved verbatim", () => {
    for (const legit of LEGIT) {
      const out = scrubHybridPacketPii(legit);
      expect(out.found, legit).toBe(false);
      expect(out.text, legit).toBe(legit);
    }
  }, 60_000);

  test("legit beside address kept, address scrubbed", () => {
    for (const [input, kept] of LEGIT_BESIDE_ADDRESS) {
      const out = scrubHybridPacketPii(input);
      expect(out.found, input).toBe(true);
      for (const phrase of kept) {
        expect(out.text, input).toContain(phrase);
      }
      for (const leak of ["attard", "flat q", "lane", "mosta",
        "gardens"]) {
        if (kept.some((k) => k.includes(leak))) continue;
        expect(out.text, `${input} -> ${leak}`)
          .not.toContain(leak);
      }
    }
  }, 60_000);

  test("address shapes sharing the silhouette still scrub", () => {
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
