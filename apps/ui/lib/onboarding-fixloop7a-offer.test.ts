/** Fix-loop7 QA de6323e Slice A UI parity: novel-filler /
 *  galore+town/now fragments in identity.category +
 *  products-services evidence no template on offer/askLater/
 *  residual/yesRight (all packs incl. hospitality, raw
 *  real-estate fragment never the residual option), and a
 *  structured street-town address grants only the locality
 *  segment tap. Local only. Builder recurrence — not QA. */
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
  ["clinics", "Zorblax dental treatments", "Mosta",
    "We offer dental implants and orthodontics in Mosta"],
  ["hotels-experiences", "Zorblax hotel stays", "Valletta",
    "We offer rooms and suites and breakfast in Valletta"],
  ["hospitality", "Zorblax restaurant dining", "Gzira",
    "We serve specialty coffee and brunch in Gzira"],
  ["real-estate", "Zorblax lettings", "Sliema",
    "We offer lettings and rentals in Sliema"],
  ["salons-spas", "Zorblax spa treatments", "Birkirkara",
    "We offer hair styling and hair colour in Birkirkara"],
  ["fitness-coaching", "Zorblax gym memberships", "Mosta",
    "We offer personal training and pilates in Mosta"],
] as const;

describe("novel-filler fragment parity (A.1)", () => {
  it.each(SECTORS)("%s fragment evidences no template/option",
    (pack, fragment, town) => {
      for (const variant of [
        `${fragment} wibble`,
        `${fragment} zorptastic`,
        `${fragment} galore in ${town}`,
        `${fragment} galore now`,
        `Zorblax wibble ${fragment.replace("Zorblax ", "")}`,
      ]) {
        const fields = [
          f("identity.sector-pack-id", pack, "confirmed"),
          f("identity.name", "Zorblax"),
          f("identity.category", variant),
          f("identity.products-services", variant),
        ];
        expect(offerQuestionOptions(fields, { brandName: "Zorblax" }),
          variant).toEqual([]);
        const queue = residualQueue(fields, { brandName: "Zorblax" });
        const service = queue.all.filter(
          (q) => q.fieldKey === "identity.products-services");
        expect(service.length, variant).toBe(1);
        expect(service[0]?.options, variant).toEqual([]);
        expect(service[0]?.state, variant).toBe("open");
        expect(yesRightSteps(fields, { brandName: "Zorblax" })
          .find((s) => s.label === "Offer"), variant).toBeUndefined();
        const later = askLaterQuestions(fields,
          { brandName: "Zorblax" })
          .find((q) => q.fieldKey === "identity.products-services");
        expect(later?.options ?? [], variant).toEqual([]);
      }
    });

  it.each(SECTORS)("%s declarative canonical category still offers",
    (pack, _fragment, _town, declarative) => {
      const fields = [
        f("identity.sector-pack-id", pack, "confirmed"),
        f("identity.name", "Zorblax"),
        f("identity.category", declarative),
      ];
      expect(offerQuestionOptions(fields, { brandName: "Zorblax" })
        .length, declarative).toBeGreaterThan(0);
    });
});

describe("structured street-town parity (A.3)", () => {
  it("Triq il-Hamrun, Qormi offers Qormi only, no false conflict",
    () => {
      const fields = [
        f("identity.sector-pack-id", "clinics", "confirmed"),
        f("identity.name", "Pearl Dental Clinic"),
        f("identity.geography", "Qormi, Malta"),
        f("identity.address", "Triq il-Hamrun, Qormi"),
      ];
      expect(residualQueue(fields,
        { brandName: "Pearl Dental Clinic" })
        .all.find((q) => q.slot === "location")?.options)
        .toEqual(["Qormi, Malta"]);
      expect(askLaterQuestions(fields,
        { brandName: "Pearl Dental Clinic" })
        .find((q) => q.fieldKey === "identity.geography")?.options)
        .toEqual(["Qormi, Malta"]);
    });
});
