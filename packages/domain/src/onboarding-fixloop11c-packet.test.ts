/**
 * Fix-loop11 Slice C (QA 4b9b08a): measure+concept legit
 * preservation in the hybrid packet PII scrubber. Local only,
 * flag OFF, no live/Places/Groq. A number + measure unit +
 * concept noun ("42 sqm terrace", "42 kg luggage",
 * "19 inch screen") is a quantity phrase, not a street
 * address, and must survive verbatim in the packet while
 * address/phone/ID scrubbing stays intact. Held-out variants
 * per demo sector, beside-address segments, and negative
 * address shapes that share the silhouette.
 */
import { describe, expect, test } from "vitest";
import { scrubHybridPacketPii } from "./hybrid-resolver";

const BARE_LEGIT: Array<[string, string[]]> = [
  // clinics / dental / aesthetics
  ["clinics", [
    "5 ml filler",
    "500 mg dosage",
    "30 g cream",
    "2 litre oxygen tank",
    "15 mm implant",
    "250 millilitres serum",
    "10 cm scar",
    "1.5 litre water bottle",
  ]],
  // hotels / experiences (incl. the three QA shapes verbatim)
  ["hotels", [
    "42 sqm terrace",
    "42 kg luggage",
    "19 inch screen",
    "42 sqm roof terrace",
    "42 kg checked luggage",
    "19 inch flat screen",
    "25 m swimming lane",
    "3 litre kettle",
    "5 km coastal road",
    "500 gb hard drive",
  ]],
  // restaurants / cafes
  ["restaurants", [
    "750 ml wine bottle",
    "500 g steak",
    "30 cm pizza",
    "12 inch pizza",
    "2 litre jug",
    "500 ml olive oil",
    "1 kg coffee beans",
    "330 ml soft drink",
  ]],
  // real estate
  ["real-estate", [
    "120 sqm plot",
    "85 sqm penthouse",
    "15 m frontage",
    "3 m ceiling",
    "200 sqm garden",
    "42 sqm living room",
    "90 sqm open plan living area",
    "42 sqm tennis court",
    "42 sqm flat",
    "500 sqm commercial unit",
  ]],
  // salons / spas / fitness
  ["salons-fitness", [
    "20 kg dumbbells",
    "16 kg kettlebell",
    "45 cm step platform",
    "1 litre water bottle",
    "30 sec sprint",
    "100 m sprint track",
    "2 m resistance band",
    "42 sqm studio space",
  ]],
  // unit spellings / joints / casing, any sector
  ["unit-forms", [
    "42 SQM Terrace",
    "42 Kg Luggage",
    "19 Inch Screen",
    "42sqm terrace",
    "42kg luggage",
    "42-sqm terrace",
    "19-inch screen",
    "42.5 sqm terrace",
    "42 m2 balcony",
    "42 m² balcony",
    "42 sq m terrace",
    "42 square metres terrace",
    "42 square metre roof terrace",
    "750 millilitre bottle",
    "2 kilograms luggage",
    "30 centimetres pizza",
    "19 inches screen",
    "42 ft terrace",
    "2 l bottle",
  ]],
  // concept-first reverse shape, unit after the number
  ["reverse", [
    "terrace 42 sqm",
    "checked luggage 42 kg",
    "flat screen 19 inch",
    "roof terrace 42 sqm",
    "balcony 42 m2",
  ]],
];

describe("fixloop11c packet measure+concept preservation", () => {
  for (const [sector, cases] of BARE_LEGIT) {
    test(`${sector}: bare measure+concept preserved verbatim`, () => {
      for (const legit of cases) {
        const out = scrubHybridPacketPii(legit);
        expect(out.found, legit).toBe(false);
        expect(out.text, legit).toBe(legit);
      }
    });
  }

  test("measure+concept in prose preserved, surrounding prose intact", () => {
    for (const legit of [
      "a 42 sqm terrace with sea views",
      "rooms with a 19 inch screen and 42 kg luggage allowance",
      "the 42 sqm terrace overlooking the harbour",
      "42 kg luggage allowance included",
      "dental care with 5 ml filler available",
    ]) {
      const out = scrubHybridPacketPii(legit);
      expect(out.found, legit).toBe(false);
      expect(out.text, legit).toBe(legit);
    }
  });

  const BESIDE_ADDRESS: Array<[string, Array<[string, string]>]> = [
    ["sector shapes", [
      ["42 sqm terrace, attard, flat q", "42 sqm terrace"],
      ["attard, flat q, 42 kg luggage", "42 kg luggage"],
      ["attard, 19 inch screen, flat q", "19 inch screen"],
      ["5 ml filler, attard, flat q", "5 ml filler"],
      ["750 ml wine bottle, attard, flat q", "750 ml wine bottle"],
    ]],
    ["attached/m2/generic-town joints", [
      ["120 sqm plot, attard, flat q", "120 sqm plot"],
      ["20 kg dumbbells, attard, flat q", "20 kg dumbbells"],
      ["42sqm terrace, attard, flat q", "42sqm terrace"],
      ["42 m2 balcony, attard, flat q", "42 m2 balcony"],
      ["42 m² balcony, attard, flat q", "42 m² balcony"],
      ["42 sqm terrace, quilltown, flat q", "42 sqm terrace"],
    ]],
    ["street segment beside measure", [
      ["42 sqm terrace, 13 palm walk, mosta", "42 sqm terrace"],
      ["13 palm walk, mosta, 42 kg luggage", "42 kg luggage"],
      ["cobalt zephyr, attard, flat q, 42 sqm terrace",
        "42 sqm terrace"],
      ["42 sqm terrace, cobalt zephyr, attard, flat q",
        "42 sqm terrace"],
      ["terrace 42sqm, attard, flat q", "terrace 42sqm"],
      ["terrace 42 sqm, attard, flat q", "terrace 42 sqm"],
    ]],
  ];
  for (const [label, cases] of BESIDE_ADDRESS) {
    for (const [input, kept] of cases) {
      test(`measure+concept beside address (${label}): ${input}`,
        () => {
          const out = scrubHybridPacketPii(input);
          expect(out.found, input).toBe(true);
          expect(out.text, input).toContain(kept);
          for (const leak of ["attard", "flat q", "quilltown",
            "palm walk", "cobalt", "zephyr"]) {
            expect(out.text, `${input} -> ${leak}`)
              .not.toContain(leak);
          }
        });
    }
  }

  test("measure+concept with town alone or unit alone", () => {
    const town = scrubHybridPacketPii("42 sqm terrace, mosta");
    expect(town.found).toBe(false);
    expect(town.text).toBe("42 sqm terrace, mosta");
    const unit = scrubHybridPacketPii("42 sqm terrace, flat b");
    expect(unit.found).toBe(true);
    expect(unit.text).toContain("42 sqm terrace");
    expect(unit.text).not.toContain("flat b");
    const m2Town = scrubHybridPacketPii("42 m2 terrace, mosta");
    expect(m2Town.found).toBe(false);
    expect(m2Town.text).toBe("42 m2 terrace, mosta");
    for (const input of ["42 sqm terrace, flat 2, mosta",
      "42 sqm terrace flat b"]) {
      const out = scrubHybridPacketPii(input);
      expect(out.found, input).toBe(true);
      expect(out.text, input).toContain("42 sqm terrace");
      expect(out.text, input).not.toContain("flat");
      expect(out.text, input).not.toContain("mosta");
    }
  });

  test("address shapes sharing the silhouette still scrub", () => {
    const cases: Array<[string, string[]]> = [
      ["13 palm walk, mosta", ["palm", "walk", "mosta"]],
      ["13 palm terrace, mosta", ["palm", "terrace", "mosta"]],
      ["42 palm terrace, mosta", ["palm", "terrace", "mosta"]],
      ["palm terrace 42, mosta", ["palm", "terrace", "mosta"]],
      ["cobalt zephyr 27b, attard flat q",
        ["cobalt", "zephyr", "attard", "flat q"]],
      ["flat b, cobalt zephyr, mosta",
        ["flat b", "cobalt", "zephyr", "mosta"]],
      ["13 cobalt zephyr, attard, flat q",
        ["cobalt", "zephyr", "attard", "flat q"]],
      ["42 sqm terrace street, mosta", ["terrace street", "mosta"]],
      ["13 palm court, mosta", ["palm", "court", "mosta"]],
      ["42 sqm palm court, mosta", ["palm", "court", "mosta"]],
      ["42 sqm palm walk, mosta", ["palm", "walk", "mosta"]],
      ["13 kg mosta", ["kg", "mosta"]],
      ["42 sqm flat b, mosta", ["flat b", "mosta"]],
    ];
    for (const [input, leaks] of cases) {
      const out = scrubHybridPacketPii(input);
      expect(out.found, input).toBe(true);
      for (const leak of leaks) {
        expect(out.text, `${input} -> ${leak}`).not.toContain(leak);
      }
    }
  });

  test("phone/ID scrubbing intact beside measure+concept", () => {
    const cases: Array<[string, string, string[]]> = [
      ["42 sqm terrace, wa.me/35699123456", "42 sqm terrace",
        ["wa.me", "99123456"]],
      ["42 kg luggage, ID 123-456M", "42 kg luggage",
        ["123-456M", "123", "456M"]],
      ["19 inch screen, ID 123456M", "19 inch screen", ["123456M"]],
    ];
    for (const [input, kept, leaks] of cases) {
      const out = scrubHybridPacketPii(input);
      expect(out.found, input).toBe(true);
      expect(out.text, input).toContain(kept);
      for (const leak of leaks) {
        expect(out.text, `${input} -> ${leak}`).not.toContain(leak);
      }
    }
    // 6 digits + unit letter is the Malta ID shape, not a measure.
    const id = scrubHybridPacketPii("123456 g cream");
    expect(id.found).toBe(true);
    expect(id.text).not.toContain("123456");
  });
});
