/** Fixloop4 Slice B (QA f9db1f9 B.1/B.2): migration probe
 *  ::text cast (UNION varchar(64) truncation made probe
 *  permanently false on real Postgres) and competitor host
 *  authority = dedicated confirmed identity.website only,
 *  never free-text identity.* fields.
 *  NOTE: true PGlite 0066-68 probe test NOT included — no
 *  PGlite dep in tree (checked package.jsons + node_modules)
 *  and no local Postgres binary; adding a dependency was
 *  out of scope. SQL-shape + truncation-simulation tests
 *  below pin the cast; fresh PGlite re-QA still required. */
import { describe, expect, it } from "vitest";
import { isBrandDomainPhotoUrl, brandHostsFromFields } from "./template-media";
import { hasMediaSourceColumn, resetMediaSourceColumnCache } from "./media-source-column";

describe("migration probe cast (f9db1f9 B.1)", () => {
  it("probe SQL casts both UNION branches to text", async () => {
    resetMediaSourceColumnCache();
    let sql = "";
    const client = { query: async (q: string) => { sql = q; return { rows: [
      { column_name: "media_source" }, { column_name: "media_attribution" },
      { column_name: "constraint:CHECK ((media_source IS NULL) OR (media_source = ANY (ARRAY['owner'::text, 'brand'::text, 'stock'::text, 'ai'::text, 'none'::text])))" },
    ] }; } };
    expect(await hasMediaSourceColumn(client)).toBe(true);
    expect(sql).toContain("column_name::text");
    expect(sql).toContain("pg_get_constraintdef(oid))::text");
  });
  it("63-char truncated constraint (pre-cast Postgres) reads false, full reads true", async () => {
    const full = "constraint:CHECK ((media_source IS NULL) OR (media_source = ANY (ARRAY['owner'::text, 'brand'::text, 'stock'::text, 'ai'::text, 'none'::text])))";
    const mk = (row: string) => ({ query: async () => ({ rows: [
      { column_name: "media_source" }, { column_name: "media_attribution" },
      { column_name: row }] }) });
    resetMediaSourceColumnCache();
    expect(await hasMediaSourceColumn(mk(full.slice(0, 63)))).toBe(false);
    resetMediaSourceColumnCache();
    expect(await hasMediaSourceColumn(mk(full))).toBe(true);
  });
});

describe("competitor host dedicated website field only (f9db1f9 B.2)", () => {
  const rival = "https://rivalclinic.example/a.jpg";
  it.each([
    "identity.description", "identity.contact", "identity.offers",
    "identity.geography", "identity.products-services", "identity.category",
    "identity.name", "identity.cta-link", "identity.location",
  ])("confirmed free-text %s with rival URL never self-certifies", (fieldKey) => {
    const fields = [{ fieldKey, state: "confirmed",
      value: `Partner clinic https://rivalclinic.example in Sliema` }];
    expect(isBrandDomainPhotoUrl(rival, fields as never)).toBe(false);
    expect(brandHostsFromFields(fields as never)).toEqual([]);
  });
  it("confirmed contact URL alone is not host authority", () => {
    const fields = [{ fieldKey: "identity.contact", state: "confirmed",
      value: "https://apexclinic.example.mt · +356 2100" }];
    expect(isBrandDomainPhotoUrl("https://apexclinic.example.mt/a.jpg", fields as never)).toBe(false);
  });
  it("dedicated confirmed identity.website (URL or bare domain) is authority", () => {
    for (const value of ["https://apexclinic.example.mt", "apexclinic.example.mt",
      "www.apexclinic.example.mt", "https://www.apexclinic.example.mt/"]) {
      const fields = [{ fieldKey: "identity.website", state: "confirmed", value }];
      expect(isBrandDomainPhotoUrl("https://apexclinic.example.mt/a.jpg", fields as never)).toBe(true);
      expect(isBrandDomainPhotoUrl("https://cdn.apexclinic.example.mt/a.jpg", fields as never)).toBe(true);
      expect(isBrandDomainPhotoUrl(rival, fields as never)).toBe(false);
    }
  });
  it.each(["inferred", "stale", "suggested"])(
    "%s identity.website is not authority", (state) => {
      const fields = [{ fieldKey: "identity.website", state,
        value: "https://rivalclinic.example" }];
      expect(isBrandDomainPhotoUrl(rival, fields as never)).toBe(false);
    });
  it.each([
    "See https://rivalclinic.example for details",
    "https://apexclinic.example.mt https://rivalclinic.example",
    "apexclinic.example.mt rivalclinic.example",
    "https://user:pass@apexclinic.example.mt",
    "not a domain",
  ])("prose/multi-URL/credential website value rejected: %s", (value) => {
    const fields = [{ fieldKey: "identity.website", state: "confirmed", value }];
    expect(brandHostsFromFields(fields as never)).toEqual([]);
  });
});
