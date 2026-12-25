/** Fix-loop5 QA 8a72518 Slice A UI surfaces: generic-absence
 * (held-out + fresh idioms), direct fragments/reordered labels,
 * and free-text town provenance on offer/askLater/residual/
 * yesRight. Local only. Builder recurrence — not QA sign-off. */
import { describe, expect, it } from "vitest";
import {
  askLaterQuestions, offerQuestionOptions, residualQueue, yesRightSteps,
} from "./value-first";

const f = (fieldKey: string, value: string, state = "inferred",
  evidenceQuote?: string) =>
  ({ fieldKey, section: "identity", value, state, evidenceQuote }) as never;

const PACKS = [
  ["clinics", "Pearl Dental Clinic", "Dental implants", "Clinics/aesthetics/clinics"],
  ["hotels-experiences", "Palazzo Hotel", "Rooms and suites", "Hotels/experiences/hotels"],
  ["hospitality", "Brillace Café", "Specialty coffee", "Restaurants/cafes/restaurants"],
  ["real-estate", "ProLets", "Lettings", "Estate/real/estate"],
  ["salons-spas", "Hair Haven Salon", "Hair styling", "Salons/spas/salons"],
  ["fitness-coaching", "Peak Gym", "Personal training", "Fitness/coaching/fitness"],
] as const;
const GENERICS = [
  "oodles of choice", "whatever you fancy", "complete lineup",
  "soup to nuts", "full monty", "the whole shebang",
  "bits and bobs galore", "a proper mixed bag",
];

describe("generic-absence on UI surfaces (A.1)", () => {
  it.each(PACKS)("%s confirmed generic still asks, no Yes tap",
    (pack, brand, canonical) => {
      for (const generic of GENERICS) {
        const fields = [
          f("identity.sector-pack-id", pack, "confirmed"),
          f("identity.name", brand),
          f("identity.products-services", `${brand} ${generic}`, "confirmed"),
        ];
        const queue = residualQueue(fields, { brandName: brand });
        const service = queue.all.filter(
          (q) => q.fieldKey === "identity.products-services");
        expect(service.length, generic).toBe(1);
        // Identity-cluster tap may be offered; the generic
        // phrase itself never is, and the question stays open.
        expect(service[0]?.options, generic).not.toContain(generic);
        expect(service[0]?.state, generic).toBe("open");
        expect(yesRightSteps(fields, { brandName: brand })
          .find((s) => s.label === "Offer"), generic).toBeUndefined();
        const later = askLaterQuestions(fields, { brandName: brand })
          .find((q) => q.fieldKey === "identity.products-services");
        expect(later?.options ?? [], generic).not.toContain(generic);
      }
      const answered = [
        f("identity.sector-pack-id", pack, "confirmed"),
        f("identity.name", brand),
        f("identity.products-services", canonical, "confirmed"),
      ];
      const queue = residualQueue(answered, { brandName: brand });
      expect(queue.all.some(
        (q) => q.fieldKey === "identity.products-services")).toBe(false);
      expect(yesRightSteps(answered, { brandName: brand })
        .find((s) => s.label === "Offer")?.value).toBe(canonical);
    });

  it.each(PACKS)("%s reordered label fragment evidences no option",
    (pack, _brand, _canonical, label) => {
      const fields = [
        f("identity.sector-pack-id", pack, "confirmed"),
        f("identity.name", "Acme"),
        f("identity.description", label),
        f("identity.subsector", label),
        f("identity.products-services", label),
      ];
      expect(offerQuestionOptions(fields, { brandName: "Acme" }), label)
        .toEqual([]);
      const queue = residualQueue(fields, { brandName: "Acme" });
      const service = queue.all.filter(
        (q) => q.fieldKey === "identity.products-services");
      expect(service.length, label).toBe(1);
      expect(service[0]?.options, label).toEqual([]);
      expect(yesRightSteps(fields, { brandName: "Acme" })
        .find((s) => s.label === "Offer"), label).toBeUndefined();
    });
});

describe("town provenance on UI surfaces (A.2)", () => {
  it("free-text geography is typed residual, no tap candidate", () => {
    const fields = [
      f("identity.sector-pack-id", "salons-spas", "confirmed"),
      f("identity.name", "Hair Haven Salon"),
      f("identity.description", "hair styling in Fgura per owner verbal go-ahead"),
      f("identity.geography", "Fgura, Malta"),
    ];
    const queue = residualQueue(fields, { brandName: "Hair Haven Salon" });
    expect(queue.all.find((q) => q.slot === "location")?.options).toEqual([]);
    expect(askLaterQuestions(fields, { brandName: "Hair Haven Salon" })
      .find((q) => q.fieldKey === "identity.geography")).toBeUndefined();
  });

  it("Places/explicit-structured geography remains a tap option", () => {
    // Fix-loop6 A.3: structured provenance only from an
    // explicit caller field; an address-shaped quote grants
    // nothing. OLD PATH DISABLED: quote shape granted it.
    const placesFields = [
      f("identity.sector-pack-id", "clinics", "confirmed"),
      f("identity.name", "Pearl Dental Clinic"),
      f("identity.geography", "Mosta, Malta", "inferred",
        "Powered by Google · match 92/100 · town Mosta · slot placesReceipt"),
      // Fix-loop8 A.4: receipt text never grants; the
      // caller-structured places-fallback VALUE grants.
      f("identity.places-fallback",
        "suggested|live|attempted|Mosta|92", "inferred"),
    ];
    const structuredFields = [
      f("identity.sector-pack-id", "clinics", "confirmed"),
      f("identity.name", "Pearl Dental Clinic"),
      f("identity.geography", "Mosta, Malta", "inferred",
        "12 Triq il-Kbira, Mosta"),
      f("identity.address", "12 Triq il-Kbira, Mosta"),
    ];
    for (const fields of [placesFields, structuredFields]) {
      const queue = residualQueue(fields, { brandName: "Pearl Dental Clinic" });
      expect(queue.all.find((q) => q.slot === "location")?.options)
        .toEqual(["Mosta, Malta"]);
      expect(askLaterQuestions(fields, { brandName: "Pearl Dental Clinic" })
        .find((q) => q.fieldKey === "identity.geography")?.options)
        .toEqual(["Mosta, Malta"]);
    }
    const quotedOnly = structuredFields.slice(0, 3);
    expect(residualQueue(quotedOnly, { brandName: "Pearl Dental Clinic" })
      .all.find((q) => q.slot === "location")?.options).toEqual([]);
  });
});
