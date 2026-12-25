/** Loop18 integration residual (full domain serial
 *  5776/5779 at 3697017): bare garages/garage dropped
 *  from the real-estate pack in Slice A, and the Slice B
 *  acquisition head claimed a sentence tail as stock
 *  attribution. Builder recurrence + held-out paraphrases
 *  -- not QA sign-off. Local only, hybrid flag OFF, no
 *  deploy/live/Places/Groq/publish/spend. */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  detectSectorHint, resolveTerminology,
} from "./terminology-resolver";
import {
  hasCanonicalServiceTerm, isGenericServicePhrase,
  straightSectorPack,
} from "./straight-path";
import { specificServiceNames } from "./brand-brain-wiring";
import {
  ACQUISITION_SENTENCE_TAIL, acquisitionLabelClass,
  captionWithoutStockAttribution, mediaSourceLabel,
  resolveMediaSource, stockAttributionFromCaption,
} from "./media-source";

describe("bare garage real-estate, governed garage not", () => {
  it.each(["garage", "garages"])(
    "%s hint/pack/loaded/concepts/specific", (term) => {
      expect(detectSectorHint(term), term).toBe("real-estate");
      expect(straightSectorPack(term), term).toBe("real-estate");
      const r = resolveTerminology({
        identity: term, evidence: term,
      });
      expect(r.loadedPack, term).toBe("real-estate");
      expect(r.concepts.length, term).toBeGreaterThan(0);
      for (const concept of r.concepts) {
        expect(concept.state, term).toBe("Suggested");
        expect(concept.confirmable, term).toBe(false);
      }
      expect(specificServiceNames(term, "real-estate", "Zorblax"),
        term).toEqual([term]);
      expect(hasCanonicalServiceTerm(term, "real-estate", "Zorblax"),
        term).toBe(true);
      expect(isGenericServicePhrase(term, "real-estate", "Zorblax"),
        term).toBe(false);
    });

  it.each([
    "parking garage", "parking garages", "car garage",
    "auto garage", "MOT garage", "garage repairs",
    "garage door", "garage parking",
    "garage for guests", "parking-garage",
  ])("governed %s residual, never real-estate", (term) => {
    expect(detectSectorHint(term), term).toBeUndefined();
    expect(straightSectorPack(term), term).toBe("generic");
    const r = resolveTerminology({
      identity: term, evidence: term,
    });
    expect(r.loadedPack, term).toBeNull();
    expect(r.concepts, term).toEqual([]);
    expect(specificServiceNames(term, "real-estate", "Zorblax"),
      term).toEqual([]);
    expect(hasCanonicalServiceTerm(term, "real-estate", "Zorblax"),
      term).toBe(false);
  });

  it.each([
    "hotel parking garage",
    "secure parking garage for guests",
    "underground parking garage",
    "Sunset Hotel rooms suites parking garage",
  ])("hotel amenity %s stays hotels", (term) => {
    expect(detectSectorHint(term), term).toBe("hotels");
    expect(straightSectorPack(term), term)
      .toBe("hotels-experiences");
    const r = resolveTerminology({
      identity: term, evidence: term,
    });
    expect(r.loadedPack, term).toBe("hotels");
    expect(r.concepts.some((c) => c.cluster === "sales"
      || c.cluster === "lettings"), term).toBe(false);
    expect(specificServiceNames(term, "real-estate", "Zorblax"),
      term).toEqual([]);
  });

  it.each([
    "garages for sale", "parking garage for sale",
    "car garage to let", "lock up garages",
    "We offer garages in Sliema",
  ])("listing %s stays real-estate", (term) => {
    expect(detectSectorHint(term), term).toBe("real-estate");
    expect(straightSectorPack(term), term).toBe("real-estate");
    expect(resolveTerminology({
      identity: term, evidence: term,
    }).loadedPack, term).toBe("real-estate");
  });

  it("unit designator still not evidence", () => {
    expect(detectSectorHint("Garage 4, Mosta"))
      .not.toBe("real-estate");
    expect(detectSectorHint("garage unit 4"))
      .not.toBe("real-estate");
  });
});

describe("acquisition sentence tail is not a label", () => {
  const SENTENCES = [
    "Stock photo · credits go to the photographer.",
    "Stock photo · credits go to Jane.",
    "Licensed stock · Jane Doe is our photographer.",
    "Footage credit · credits go to the photographer.",
    "Stock source · this footage shows the harbour",
    "Stock photo · never used here",
    "Downloaded from the archive we keep",
    "Stock photo · Jane Doe shot this in Malta",
  ];
  it.each(SENTENCES)("%s relief, no attribution, preserved",
    (shape) => {
      expect(acquisitionLabelClass(shape)?.kind, shape)
        .toBe("relief");
      expect(stockAttributionFromCaption(shape), shape)
        .toBeUndefined();
      expect(captionWithoutStockAttribution(`Brunch\n${shape}`),
        shape).toBe(`Brunch\n${shape}`);
      const owner = resolveMediaSource({
        caption: `Brunch\n${shape}`, hasMedia: true,
        mediaSource: "owner",
        refs: [{ id: "o", kind: "image", source: "uploaded" }],
      });
      expect(owner.mediaSource, shape).toBe("owner");
      expect(mediaSourceLabel(owner), shape).toBe("Your photo");
      expect(resolveMediaSource({
        caption: `Brunch\n${shape}`, hasMedia: true,
        mediaSource: "owner", refs: [],
      }).mediaSource, shape).toBe("none");
    });

  it.each([
    ["Footage credit: Velmora", "stock"],
    ["Footage credit — Velmora", "stock"],
    ["Delivered by Velmora", "stock"],
    ["Licensed from Unsplash", "stock"],
    ["Stock source: Unsplash", "stock"],
    ["Licensed stock · Jane Doe", "stock"],
    ["Stock photo · Jane Doe", "stock"],
    ["Licensed stock · Photo by Jane Doe", "stock"],
    ["Footage credit: Jane Doe", "relief"],
    ["Downloaded from our archive", "relief"],
    ["Licensed stock · A I generated", "ai"],
    ["Stock photo · Foo A I", "ai"],
    ["Footage credit: Midjourney", "ai"],
  ] as const)("acquisition %s stays %s", (shape, kind) => {
    expect(acquisitionLabelClass(shape)?.kind, shape).toBe(kind);
  });

  it("SQL 0081 carries the single-source sentence guard", () => {
    const sql = readFileSync(new URL(
      "../../../apps/api/migrations/0081_content_version_media_source_genai_acquisition_disclosure_parity.sql",
      import.meta.url), "utf8");
    expect(ACQUISITION_SENTENCE_TAIL).toContain("credits?");
    // Postgres ARE spelling of the same class.
    expect(sql).toContain("credits?|goes|go|belongs?");
    expect(sql).toContain("shot|took|captured|filmed|recorded");
    expect(sql).toContain("all[ \\t]+rights[ \\t]+reserved");
  });
});
