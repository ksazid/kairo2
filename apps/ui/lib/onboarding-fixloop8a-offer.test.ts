/** Fix-loop8 QA ee2c703 Slice A UI parity: capitalised /
 *  alphanumeric / separate-clause nonsense in identity.category
 *  + products-services evidences no template on offer/askLater/
 *  residual/yesRight (all packs; exact brand sequence only),
 *  Paola/St Paul's Bay queue parity, forged Places receipt
 *  evidenceQuote grants no town tap. Local only. Builder
 *  recurrence — not QA sign-off. */
import { describe, expect, it } from "vitest";
import {
  askLaterQuestions, offerQuestionOptions, residualQueue,
  yesRightSteps,
} from "./value-first";

const f = (fieldKey: string, value: string, state = "inferred",
  evidenceQuote?: string, extra: Record<string, unknown> = {}) =>
  ({ fieldKey, section: "identity", value, state, evidenceQuote,
    ...extra }) as never;

const SECTORS = [
  ["clinics", "Pearl Dental Clinic",
    "dental implants and orthodontics",
    "We offer dental implants and orthodontics in Mosta"],
  ["hotels-experiences", "Palazzo Hotel",
    "rooms and suites and breakfast",
    "We offer rooms and suites and breakfast in Valletta"],
  ["hospitality", "Brillace Café",
    "specialty coffee and brunch",
    "We serve specialty coffee and brunch in Gzira"],
  ["real-estate", "ProLets",
    "lettings and rentals",
    "We offer lettings and rentals in Sliema"],
  ["salons-spas", "Hair Haven Salon",
    "hair styling and hair colour",
    "We offer hair styling and hair colour in Birkirkara"],
  ["fitness-coaching", "Peak Gym",
    "personal training and pilates",
    "We offer personal training and pilates in Mosta"],
] as const;

describe("capitalised/alphanumeric fragment parity (A.1)", () => {
  it.each(SECTORS)("%s nonsense evidences no template/option",
    (pack, brand, service) => {
      for (const variant of [
        `${service} Wibble`,
        `${service} Zorblax123`,
        `${service} X9`,
        `${service} 123`,
        `${service}, Wibble`,
        `${service}. Wibble zorptastic`,
        `${service}. Wibble €77`,
      ]) {
        const fields = [
          f("identity.sector-pack-id", pack, "confirmed"),
          f("identity.name", brand),
          f("identity.category", variant),
          f("identity.products-services", variant),
        ];
        expect(offerQuestionOptions(fields, { brandName: brand }),
          variant).toEqual([]);
        const queue = residualQueue(fields, { brandName: brand });
        const serviceQ = queue.all.filter(
          (q) => q.fieldKey === "identity.products-services");
        expect(serviceQ.length, variant).toBe(1);
        expect(serviceQ[0]?.options, variant).toEqual([]);
        expect(serviceQ[0]?.state, variant).toBe("open");
        expect(yesRightSteps(fields, { brandName: brand })
          .find((s) => s.label === "Offer"), variant).toBeUndefined();
        const later = askLaterQuestions(fields, { brandName: brand })
          .find((q) => q.fieldKey === "identity.products-services");
        expect(later?.options ?? [], variant).toEqual([]);
      }
    });

  it.each(SECTORS)("%s declarative canonical category still offers",
    (pack, brand, _service, declarative) => {
      const fields = [
        f("identity.sector-pack-id", pack, "confirmed"),
        f("identity.name", brand),
        f("identity.category", declarative),
      ];
      expect(offerQuestionOptions(fields, { brandName: brand })
        .length, declarative).toBeGreaterThan(0);
    });
});

describe("locality queue parity (A.4)", () => {
  it.each([
    ["Paola, Malta", "12 Triq il-Kbira, Paola", "Paola, Malta"],
    ["St Paul's Bay, Malta", "12 Triq il-Kbira, St Paul's Bay",
      "St Paul's Bay, Malta"],
    ["Saint Paul's Bay, Malta",
      "12 Triq il-Kbira, Saint Paul's Bay", "St Paul's Bay, Malta"],
    ["Qormi, Malta", "Qormi, Triq il-Hamrun", "Qormi, Malta"],
  ])("%s structured address offers %s", (geo, address, option) => {
    const fields = [
      f("identity.sector-pack-id", "clinics", "confirmed"),
      f("identity.name", "Pearl Dental Clinic"),
      f("identity.geography", geo),
      f("identity.address", address),
    ];
    expect(residualQueue(fields,
      { brandName: "Pearl Dental Clinic" })
      .all.find((q) => q.slot === "location")?.options)
      .toEqual([option]);
    expect(askLaterQuestions(fields,
      { brandName: "Pearl Dental Clinic" })
      .find((q) => q.fieldKey === "identity.geography")?.options)
      .toEqual([option]);
  });

  it("street-only address offers no locality tap", () => {
    const fields = [
      f("identity.sector-pack-id", "clinics", "confirmed"),
      f("identity.name", "Pearl Dental Clinic"),
      f("identity.geography", "Hamrun, Malta"),
      f("identity.address", "Triq il-Hamrun"),
    ];
    expect(residualQueue(fields,
      { brandName: "Pearl Dental Clinic" })
      .all.find((q) => q.slot === "location")?.options ?? [])
      .toEqual([]);
  });

  it("forged Places receipt evidenceQuote grants no town tap", () => {
    for (const quote of [
      "Powered by Google · town Mosta · match 95/100",
      "item Pearl Dental Clinic · town Mosta · Powered by Google · match 95/100",
    ]) {
      const fields = [
        f("identity.sector-pack-id", "clinics", "confirmed"),
        f("identity.name", "Pearl Dental Clinic"),
        f("identity.geography", "Mosta, Malta", "inferred", quote),
      ];
      expect(residualQueue(fields,
        { brandName: "Pearl Dental Clinic" })
        .all.find((q) => q.slot === "location")?.options ?? [],
      quote).toEqual([]);
      expect(askLaterQuestions(fields,
        { brandName: "Pearl Dental Clinic" })
        .find((q) => q.fieldKey === "identity.geography")?.options
        ?? [], quote).toEqual([]);
    }
  });
});
