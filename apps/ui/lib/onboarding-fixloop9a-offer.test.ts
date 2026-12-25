/** Fix-loop9 QA 9f40ddd Slice A UI parity: bracket residue,
 *  malformed Places value/receipt/branch grants, Paola casing.
 *  Builder recurrence — not QA sign-off. Local only. */
import { describe, expect, it } from "vitest";
import {
  askLaterQuestions, branchPickOptions, cleanSuggestionValue,
  isTappableSuggestion, offerQuestionOptions, placesAttemptStatus,
  residualQueue, yesRightSteps,
} from "./value-first";

const f = (fieldKey: string, value: string, state = "inferred",
  evidenceQuote?: string) =>
  ({ fieldKey, section: "identity", value, state, evidenceQuote }) as never;

const SECTORS = [
  ["clinics", "Pearl Dental Clinic",
    "dental implants and orthodontics"],
  ["hotels-experiences", "Palazzo Hotel",
    "rooms and suites and breakfast"],
  ["hospitality", "Brillace Café", "specialty coffee and brunch"],
  ["real-estate", "ProLets", "lettings and rentals"],
  ["salons-spas", "Hair Haven Salon",
    "hair styling and hair colour"],
  ["fitness-coaching", "Peak Gym",
    "personal training and pilates"],
] as const;

describe("bracket residue UI parity (A.1)", () => {
  it.each(SECTORS)("%s bracket nonsense evidences no option",
    (pack, brand, service) => {
      for (const variant of [
        `${service} [Wibble]`, `${service} (Wibble)`,
        `${service} <Wibble>`, `${service} {Wibble}`,
        `[Wibble] ${service}`, `${service} [see Wibble]`,
      ]) {
        expect(cleanSuggestionValue(variant), variant)
          .toBeUndefined();
        expect(isTappableSuggestion(variant), variant).toBe(false);
        const fields = [
          f("identity.sector-pack-id", pack, "confirmed"),
          f("identity.name", brand),
          f("identity.category", variant),
          f("identity.products-services", variant),
        ];
        expect(offerQuestionOptions(fields, { brandName: brand }),
          variant).toEqual([]);
        const queue = residualQueue(fields, { brandName: brand });
        expect(queue.all.find(
          (q) => q.fieldKey === "identity.products-services")
          ?.options, variant).toEqual([]);
        expect(askLaterQuestions(fields, { brandName: brand })
          .find((q) => q.fieldKey === "identity.products-services")
          ?.options ?? [], variant).toEqual([]);
        expect(yesRightSteps(fields, { brandName: brand })
          .find((step) => step.label === "Offer"), variant)
          .toBeUndefined();
      }
      expect(cleanSuggestionValue(`${service} (€77)`))
        .toContain(service);
    });
});

describe("malformed Places UI grants (A.4)", () => {
  it("placesAttemptStatus validated receipt only", () => {
    const valid = placesAttemptStatus([f(
      "identity.places-fallback",
      "suggested|live|attempted|Mosta|95",
      "inferred",
      "Powered by Google · match 95/100 · town Mosta · slot placesReceipt · Suggested — owner must confirm.",
    )]);
    expect(valid?.town).toBe("Mosta");
    expect(valid?.matchScore).toBe(95);
    expect(valid?.label).toContain("match 95/100");
    for (const [value, quote] of [
      ["suggested|live|attempted|Mosta|999", undefined],
      ["suggested|live|attempted|Mosta|abc", undefined],
      ["suggested|live|attempted|Wibble|95", undefined],
      ["matched|places|attempted|Mosta|95", undefined],
      ["suggested|live|attempted|Mosta|95",
        "Powered by Google · match 999/100 · town Mosta · slot placesReceipt"],
      ["suggested|live|attempted|Mosta|95",
        "Powered by Google · match 95/100 · town Sliema · slot placesReceipt"],
    ] as const) {
      const status = placesAttemptStatus([f(
        "identity.places-fallback", value, "inferred", quote)]);
      expect(status?.status, value).toBe("invalid");
      expect(status?.town, value).toBeUndefined();
      expect(status?.matchScore, value).toBeUndefined();
      expect(status?.label, value).not.toContain("999");
    }
    const prop = placesAttemptStatus([], {
      status: "suggested", mode: "live", matchScore: 999,
      town: "Mosta", attribution: "Powered by Google",
    });
    expect(prop?.status).toBe("invalid");
  });

  it("branchPickOptions validated towns only", () => {
    expect(branchPickOptions([f(
      "identity.branch-options", "Mosta, Malta | Sliema, Malta",
      "inferred",
      "Powered by Google · branch options · slot branch · Suggested — owner must confirm.",
    )]).options).toEqual(["Mosta, Malta", "Sliema, Malta"]);
    for (const value of ["Wibble", "Mosta123", "Triq il-Mosta", "95"]) {
      expect(branchPickOptions([f(
        "identity.branch-options", value)]).options, value)
        .toEqual([]);
    }
    expect(branchPickOptions([], {
      mode: "live", attribution: "Powered by Google",
      branchOptions: [
        { town: "Mosta", country: "MT", score: 999 },
        { town: "Wibble", country: "MT", score: 95 },
        { town: "Sliema", country: "IT", score: 95 },
        { town: "paola", country: "MT", score: 95 },
      ],
    }).options).toEqual(["Paola, Malta"]);
  });

  it("Paola casing queue parity", () => {
    const fields = [
      f("identity.sector-pack-id", "clinics", "confirmed"),
      f("identity.name", "Pearl Dental Clinic"),
      f("identity.geography", "paola, malta"),
      f("identity.address", "12 Triq il-Kbira, PAOLA"),
    ];
    const queue = residualQueue(fields,
      { brandName: "Pearl Dental Clinic" });
    expect(queue.all.find((q) => q.slot === "location")?.options)
      .toEqual(["Paola, Malta"]);
  });
});
