/**
 * fresh7457r2 defects: Kempinski drafts contained foreign brand
 * Ta' Cenc; claims garble "proces"/"BlackNovember"; TEST strip
 * leaks. UI generation must drop foreign proper-name inputs,
 * strip TEST labels on every surface, and suppress garbled claims.
 */
import { describe, expect, it } from "vitest";
import { doDont, foreignProperName, freePosts } from "./value-first";

type F = { fieldKey: string; value: string; state: string; section: string };
const hotelFields = (products: string, extra: F[] = []): F[] => [
  { fieldKey: "identity.sector-pack-id", value: "hotels-experiences", state: "confirmed", section: "identity" },
  { fieldKey: "identity.geography", value: "San Lawrenz, Malta", state: "confirmed", section: "identity" },
  { fieldKey: "identity.products-services", value: products, state: "confirmed", section: "identity" },
  { fieldKey: "audience.primary", value: "Couples and leisure travellers", state: "confirmed", section: "audience" },
  ...extra,
];
const allCopy = (brand: string, fields: ReturnType<typeof hotelFields>) =>
  freePosts(brand, fields).flatMap((p) => [p.headline, p.caption, p.why, p.cta]).join(" | ");

describe("fresh7457r2 foreign-brand contamination (UI freePosts)", () => {
  it("foreign Ta' Cenc product part drops, own products still draft", () => {
    const posts = freePosts("Kempinski Hotel San Lawrenz",
      hotelFields("Ta' Cenc Hotel & Spa stays, Kempinski spa days, rooms and suites"));
    expect(posts).toHaveLength(3);
    expect(allCopy("Kempinski Hotel San Lawrenz",
      hotelFields("Ta' Cenc Hotel & Spa stays, Kempinski spa days, rooms and suites")))
      .not.toMatch(/Ta' Cenc/i);
  });

  it("foreign venue phrase in offer/audience/geography never reaches copy", () => {
    const copy = allCopy("Kempinski", [
      { fieldKey: "identity.sector-pack-id", value: "hotels-experiences", state: "confirmed", section: "identity" },
      { fieldKey: "identity.geography", value: "Ta' Cenc, Gozo", state: "confirmed", section: "identity" },
      { fieldKey: "identity.products-services", value: "Hotel stays and rooms", state: "confirmed", section: "identity" },
      { fieldKey: "identity.offers", value: "Corinthia Palace Hotel weekend — EUR 180 (website · 2026-12-22)", state: "confirmed", section: "identity" },
      { fieldKey: "audience.primary", value: "Guests of Ta' Cenc", state: "confirmed", section: "audience" },
    ]);
    expect(copy).not.toMatch(/Corinthia|Ta' Cenc/i);
    expect(copy).toContain("Kempinski");
  });

  it("own brand / place names are not foreign", () => {
    expect(foreignProperName("Kempinski Hotel San Lawrenz", "Kempinski")).toBeUndefined();
    expect(foreignProperName("St Julian's, Malta", "Kempinski")).toBeUndefined();
    expect(foreignProperName("Ta' Cenc Hotel & Spa", "Kempinski")).toBeTruthy();
    expect(foreignProperName("Julian's Restaurant", "Manouche")).toBeTruthy();
  });

  it("TEST label in confirmed values and brand never reaches copy", () => {
    const copy = allCopy("TEST Hotel — 7457abc Kempinski",
      hotelFields("TEST 7457abc Hotel - Kempinski spa days, rooms and suites"));
    expect(copy).not.toMatch(/\bTEST\b|7457abc/);
    expect(copy).toContain("Kempinski");
  });
});

describe("fresh7457r2 claims garble (doDont)", () => {
  const claims = (value: string) =>
    doDont([{ fieldKey: "boundaries.claims-to-avoid", value, state: "confirmed" }]).claims;

  it("glued BlackNovember claims suppress to generic fallback", () => {
    expect(claims("Verify before repeating: BlackNovember offers and proces")).toBe("");
  });

  it("truncated / concatenated claims suppress; clean claims render TEST-stripped", () => {
    expect(claims("Verify before repeating: best spa in Malta and")).toBe("");
    expect(claims("Home, About, Menu, Gallery, Reviews, Contact")).toBe("");
    expect(claims("TEST Hotel — 7457abc Verify before repeating: best in Malta"))
      .toBe("Verify before repeating: best in Malta");
  });
});
