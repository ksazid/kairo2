/**
 * Fresh proof on PR401 merge defects (API side):
 * 2 Places usage unavailable / migration 0065 not in receipt
 * 3 fitness+salon stock media wrong (combined sector pool)
 * 5 Pillars save fail first attempt, retry ok (fingerprint conflict)
 */
import { readFile } from "node:fs/promises";
import { describe, expect, it, vi } from "vitest";
import { PgPlacesEnterpriseCounter, PLACES_USAGE_TABLE_DDL } from "./places-enterprise-usage-postgres";
import { SECTOR_STOCK_QUERIES } from "./pexels-stock";
import { parseUnsplashPhotos } from "./unsplash-stock";
import { ManualDraftService } from "./manual-draft";

describe("2 Places counter self-ensures 0065 table", () => {
  it("reserve creates table if absent before counting; DDL matches migration", async () => {
    const queries: string[] = [];
    const query = vi.fn(async (sql: string) => {
      queries.push(sql);
      if (sql.includes("month_calls")) return { rows: [{ month_calls: 0, day_calls: 0 }] };
      return { rows: [] };
    });
    const pool = { connect: vi.fn(async () => ({ query, release: vi.fn() })) } as never;
    const counter = new PgPlacesEnterpriseCounter(pool);
    await expect(counter.reserve({ date: "2026-12-22", month: "2026-12", dailyCap: 32, monthlyCap: 900 }))
      .resolves.toEqual({ allowed: true, monthCalls: 1, dayCalls: 1 });
    const ddlAt = queries.findIndex((q) => q.includes("create table if not exists places_enterprise_daily_usage"));
    const countAt = queries.findIndex((q) => q.includes("month_calls"));
    expect(ddlAt).toBeGreaterThan(-1);
    expect(ddlAt).toBeLessThan(countAt);
    const migration = await readFile(new URL("../migrations/0065_places_enterprise_usage.sql", import.meta.url), "utf8");
    expect(migration).toContain("create table if not exists places_enterprise_daily_usage");
    expect(PLACES_USAGE_TABLE_DDL).toContain("day date primary key");
    const startApi = await readFile(new URL("../../../scripts/start-api.mjs", import.meta.url), "utf8");
    expect(startApi).toContain("0065_places_enterprise_usage.sql");
  });
});

describe("3 split salon/fitness stock sectors", () => {
  it("fitness queries have no hair/spa; salon queries have no gym", () => {
    expect(SECTOR_STOCK_QUERIES["fitness-coaching"].join(" ")).not.toMatch(/hair|spa|salon/i);
    expect(SECTOR_STOCK_QUERIES["salons-spas"].join(" ")).not.toMatch(/gym|fitness/i);
  });
  it("alt lock: hair-salon photo rejected for fitness, gym rejected for salon", () => {
    const photo = (id: string, alt: string) => ({
      id, alt_description: alt,
      urls: { regular: `https://images.unsplash.com/${id}` },
      links: { html: "https://unsplash.com", download_location: "https://api.unsplash.com/dl" },
      user: { name: "Fixture", links: { html: "https://unsplash.com/@f" } },
    });
    const json = { results: [photo("a", "Hair salon styling"), photo("b", "Woman gym training workout")] };
    expect(parseUnsplashPhotos(json, "fitness-coaching", "gym").map((a) => a.providerId)).toEqual(["b"]);
    expect(parseUnsplashPhotos(json, "salons-spas", "hair").map((a) => a.providerId)).toEqual(["a"]);
  });
});

describe("5 save retry fingerprint is copy identity, not artwork outcome", () => {
  it("render-deadline text save and rendered retry share one fingerprint", async () => {
    const fingerprints: string[] = [];
    const repo = {
      saveManualDraft: async (_a: string, c: { id: string }, a: { id: string }, _v: unknown, fingerprint: string) => {
        fingerprints.push(fingerprint);
        return { campaignId: c.id, assetId: a.id };
      },
    };
    const media = { requireAssets: async (_a: string, _b: string, ids: string[]) =>
      ids.map((id) => ({ id, kind: "image", libraryId: "lib", name: id, mimeType: "image/jpeg", indexedAt: "2026-12-22" })) };
    const service = new ManualDraftService(repo as never, media as never);
    const base = {
      requestId: "123e4567-e89b-42d3-a456-426614174000",
      title: "Homes in Sliema", intent: "Free post preview", audience: "", cta: "", format: "image",
    };
    await service.save("acct", "ws", "brand", { ...base,
      caption: "Property sales in Sliema, Malta.", mediaAssetIds: [] });
    await service.save("acct", "ws", "brand", { ...base,
      caption: "Property sales in Sliema, Malta.\n\nSample imagery · Photo by Fixture on Unsplash",
      mediaAssetIds: ["template-abc"] });
    expect(fingerprints).toHaveLength(2);
    expect(fingerprints[0]).toBe(fingerprints[1]);
  });
});
