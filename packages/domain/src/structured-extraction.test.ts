import { describe, expect, it } from "vitest";
import {
  STRUCTURED_EXTRACTION_SCHEMA, validateStructuredExtraction, validateWithRetry,
  type StructuredExtractionError, type StructuredFieldInput,
} from "./structured-extraction";

const brandUrl = "https://brand.example/";
const field = (over: Partial<StructuredFieldInput> = {}): StructuredFieldInput => ({
  value: "Divers and snorkellers",
  evidenceQuote: "Courses for divers and snorkellers of all levels",
  sourceUrl: "https://brand.example/",
  confidence: 0.9,
  ...over,
});
const goodPayload = () => ({
  sector: field({
    value: "Dive centre",
    evidenceQuote: "A PADI dive centre in Malta for all levels",
    confidence: 0.92,
  }),
  audience: field(),
  offer: field({
    value: "Guided dives and PADI courses",
    evidenceQuote: "Guided dives and PADI courses every day of the week",
  }),
  category: null,
  tone: null,
  location: field({
    value: "St Julians, Malta",
    evidenceQuote: "Our dive centre is in St Julians, Malta",
  }),
  objective: null,
});

describe("structured extraction — schema is not truth", () => {
  it("confirms validator-clean fields and keeps null fields honestly unknown", () => {
    const result = validateStructuredExtraction(goodPayload(), { brandUrl, sectorHint: "dive" });
    expect(result.ok).toBe(true);
    expect(result.errors).toEqual([]);
    expect(Object.keys(result.fields).sort()).toEqual(["audience", "location", "offer", "sector"]);
    expect(result.fields.sector?.value).toBe("Dive centre");
    // Unknown fields stay unknown: not an error, never invented.
    expect(result.unknown).toEqual(["category", "tone", "objective"]);
  });

  it("accepts a raw JSON string payload", () => {
    const result = validateStructuredExtraction(JSON.stringify(goodPayload()), { brandUrl });
    expect(result.ok).toBe(true);
    expect(result.fields.offer?.value).toBe("Guided dives and PADI courses");
  });

  it("rejects nav-junk offers through the evidence validator", () => {
    const result = validateStructuredExtraction({
      offer: field({
        value: "Brands, Book a Treatment, Gift Vouchers, Cart 0",
        evidenceQuote: "Brands book a treatment gift vouchers and cart",
      }),
    }, { brandUrl });
    expect(result.ok).toBe(false);
    expect(result.fields.offer).toBeUndefined();
    expect(result.unknown).toContain("offer");
    expect(result.errors).toHaveLength(1);
    expect(result.errors[0]).toMatchObject({ field: "offer", code: "validator-rejected" });
    expect(result.errors[0]?.reasons).toContain("nav-chrome");
  });

  it("rejects price and proof claims without channel+date provenance", () => {
    const result = validateStructuredExtraction({
      offer: field({
        value: "Dive course €300, 5-star rated",
        evidenceQuote: "Dive course three hundred euros five star rated centre",
      }),
    }, { brandUrl });
    expect(result.ok).toBe(false);
    expect(result.fields.offer).toBeUndefined();
    expect(result.errors[0]?.code).toBe("validator-rejected");
    expect(result.errors[0]?.reasons).toEqual(expect.arrayContaining([
      "price-without-channel-date", "claim-without-provenance",
    ]));
  });

  it("rejects a hotel leak for a dive brand even when the JSON is well-formed", () => {
    const result = validateStructuredExtraction({
      sector: field({
        value: "Hotel",
        evidenceQuote: "Hotel guests can book rooms and stays here",
      }),
    }, { brandUrl, sectorHint: "dive" });
    expect(result.ok).toBe(false);
    expect(result.fields.sector).toBeUndefined();
    expect(result.errors[0]?.reasons).toContain("hotel-location-leak");
  });

  it("rejects unknown top-level fields, unknown keys, wrong types and oversized values", () => {
    const unknownField = validateStructuredExtraction(
      { ...goodPayload(), price: field() }, { brandUrl },
    );
    expect(unknownField.ok).toBe(false);
    expect(unknownField.errors).toContainEqual(expect.objectContaining({ code: "unknown-field" }));

    const unknownKey = validateStructuredExtraction(
      { audience: { ...field(), channel: "website" } }, { brandUrl },
    );
    expect(unknownKey.errors).toContainEqual(
      expect.objectContaining({ field: "audience", code: "unknown-key" }),
    );
    expect(unknownKey.fields.audience).toBeUndefined();

    const wrongType = validateStructuredExtraction(
      { audience: { ...field(), confidence: "high" } }, { brandUrl },
    );
    expect(wrongType.errors).toContainEqual(
      expect.objectContaining({ field: "audience", code: "wrong-type" }),
    );

    const missing = validateStructuredExtraction(
      { audience: { value: "Divers and snorkellers" } }, { brandUrl },
    );
    expect(missing.errors.map((error) => error.code)).toContain("missing-key");

    const oversized = validateStructuredExtraction(
      { audience: field({ value: "Divers ".repeat(100) }) }, { brandUrl },
    );
    expect(oversized.errors).toContainEqual(
      expect.objectContaining({ field: "audience", code: "oversized" }),
    );

    const outOfRange = validateStructuredExtraction(
      { audience: field({ confidence: 1.5 }) }, { brandUrl },
    );
    expect(outOfRange.errors).toContainEqual(
      expect.objectContaining({ field: "audience", code: "confidence-out-of-range" }),
    );

    expect(validateStructuredExtraction([goodPayload()], { brandUrl }).errors[0]?.code)
      .toBe("not-an-object");
    expect(validateStructuredExtraction("{not json", { brandUrl }).errors[0]?.code)
      .toBe("invalid-json");
  });

  it("exports a strict JSON schema covering exactly the canonical fields", () => {
    expect(STRUCTURED_EXTRACTION_SCHEMA.additionalProperties).toBe(false);
    expect(Object.keys(STRUCTURED_EXTRACTION_SCHEMA.properties).sort()).toEqual([
      "audience", "category", "location", "objective", "offer", "sector", "tone",
    ]);
  });
});

describe("validateWithRetry", () => {
  it("retries malformed JSON with structured errors fed back, then succeeds", async () => {
    const seenErrors: StructuredExtractionError[][] = [];
    const result = await validateWithRetry(({ attempt, errors }) => {
      seenErrors.push(errors);
      return attempt === 1 ? "{not json" : JSON.stringify(goodPayload());
    }, { brandUrl, sectorHint: "dive", maxAttempts: 3 });
    expect(result.ok).toBe(true);
    expect(result.attempts).toBe(2);
    expect(result.errors).toEqual([]);
    expect(result.fields.sector?.value).toBe("Dive centre");
    expect(seenErrors[0]).toEqual([]);
    expect(seenErrors[1]?.[0]?.code).toBe("invalid-json");
  });

  it("feeds validator rejections back so the generator can null the field", async () => {
    const result = await validateWithRetry(({ attempt, errors }) => {
      if (attempt === 1) {
        return {
          offer: field({
            value: "Order Online",
            evidenceQuote: "Order online from our website today",
          }),
        };
      }
      expect(errors[0]?.reasons).toContain("nav-chrome");
      return { offer: null }; // honest unknown beats invented offer
    }, { brandUrl, maxAttempts: 3 });
    expect(result.ok).toBe(true);
    expect(result.attempts).toBe(2);
    expect(result.fields.offer).toBeUndefined();
    expect(result.unknown).toContain("offer");
  });

  it("stops at maxAttempts and never confirms the rejected value", async () => {
    let calls = 0;
    const result = await validateWithRetry(() => {
      calls += 1;
      return {
        offer: field({
          value: "Brands, Book a Treatment, Gift Vouchers, Cart 0",
          evidenceQuote: "Brands book a treatment gift vouchers and cart",
        }),
      };
    }, { brandUrl, maxAttempts: 3 });
    expect(calls).toBe(3);
    expect(result.ok).toBe(false);
    expect(result.attempts).toBe(3);
    expect(result.fields.offer).toBeUndefined();
    expect(result.errors[0]?.reasons).toContain("nav-chrome");
  });

  it("retries when the generator itself throws", async () => {
    const result = await validateWithRetry(({ attempt, errors }) => {
      if (attempt === 1) throw new Error("model unavailable");
      expect(errors[0]?.code).toBe("generator-error");
      return goodPayload();
    }, { brandUrl, maxAttempts: 2 });
    expect(result.ok).toBe(true);
    expect(result.attempts).toBe(2);
  });
});
