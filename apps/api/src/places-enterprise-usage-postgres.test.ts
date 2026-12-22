import { readFile } from "node:fs/promises";
import { Pool } from "pg";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { PgPlacesEnterpriseCounter } from "./places-enterprise-usage-postgres";

describe("PgPlacesEnterpriseCounter (fake pool)", () => {
  it("reserves under advisory lock, monthly clamped to 900, NO daily cap (day 32+ allowed)", async () => {
    const queries: string[] = [];
    const query = vi.fn(async (sql: string) => {
      queries.push(sql);
      if (sql.includes("month_calls")) return { rows: [{ month_calls: 899, day_calls: 31 }] };
      return { rows: [] };
    });
    const release = vi.fn();
    const pool = { connect: vi.fn(async () => ({ query, release })) } as never;
    const counter = new PgPlacesEnterpriseCounter(pool);
    // Caller asking monthly 5000 clamped to 900; dailyCap ignored
    // entirely (no daily cap): 899<900 allows this reservation and
    // day count may pass 32 freely under the monthly guard.
    await expect(counter.reserve({ date: "2026-12-22", month: "2026-12",
      dailyCap: 33, monthlyCap: 5000 }))
      .resolves.toEqual({ allowed: true, monthCalls: 900, dayCalls: 32 });
    expect(queries[0]).toBe("begin");
    expect(queries[1]).toContain("pg_advisory_xact_lock");
    // 0065 self-ensure: table created if absent before counting.
    expect(queries[2]).toContain("create table if not exists places_enterprise_daily_usage");
    expect(queries.some((q) => q.includes("insert into places_enterprise_daily_usage"))).toBe(true);
    expect(queries.at(-1)).toBe("commit");
    expect(release).toHaveBeenCalled();
  });

  it("denied at monthly cap writes nothing and rolls back", async () => {
    const queries: string[] = [];
    const query = vi.fn(async (sql: string) => {
      queries.push(sql);
      if (sql.includes("month_calls")) return { rows: [{ month_calls: 900, day_calls: 1 }] };
      return { rows: [] };
    });
    const pool = { connect: vi.fn(async () => ({ query, release: vi.fn() })) } as never;
    const counter = new PgPlacesEnterpriseCounter(pool);
    await expect(counter.reserve({ date: "2026-12-22", month: "2026-12",
      dailyCap: null, monthlyCap: 900 }))
      .resolves.toMatchObject({ allowed: false, reason: "monthly-cap-exceeded" });
    expect(queries.some((q) => q.includes("insert into"))).toBe(false);
    expect(queries.at(-1)).toBe("rollback");
  });

  it("rejects mismatched month key before touching the DB", async () => {
    const pool = { connect: vi.fn() } as never;
    const counter = new PgPlacesEnterpriseCounter(pool);
    await expect(counter.reserve({ date: "2026-12-22", month: "2026-11",
      dailyCap: null, monthlyCap: 900 })).rejects.toThrow(/Invalid Places usage/);
  });
});

const connectionString = process.env.TEST_DATABASE_URL;
const describePostgres = connectionString ? describe : describe.skip;

describePostgres("PgPlacesEnterpriseCounter (real PostgreSQL)", () => {
  const pool = new Pool({ connectionString });
  const counter = new PgPlacesEnterpriseCounter(pool);
  const caps = { dailyCap: null, monthlyCap: 900 };

  beforeAll(async () => {
    const migration = await readFile(
      new URL("../migrations/0065_places_enterprise_usage.sql", import.meta.url), "utf8");
    await pool.query(migration);
  });
  beforeEach(async () => { await pool.query("truncate places_enterprise_daily_usage"); });
  afterAll(async () => { await pool.end(); });

  it("concurrent reserves for the last monthly slot: exactly one wins", async () => {
    await pool.query(
      "insert into places_enterprise_daily_usage(day, calls) values ('2026-12-01', 899)");
    const results = await Promise.all(Array.from({ length: 8 }, () =>
      counter.reserve({ date: "2026-12-22", month: "2026-12", ...caps })));
    expect(results.filter((r) => r.allowed)).toHaveLength(1);
    expect(results.filter((r) => r.reason === "monthly-cap-exceeded")).toHaveLength(7);
    await expect(counter.snapshot({ date: "2026-12-22", month: "2026-12" }))
      .resolves.toEqual({ monthCalls: 900, dayCalls: 1 });
  });

  it("no daily cap: day crosses 32 freely; restart keeps counts", async () => {
    await pool.query(
      "insert into places_enterprise_daily_usage(day, calls) values ('2026-12-22', 31)");
    await expect(counter.reserve({ date: "2026-12-22", month: "2026-12", ...caps }))
      .resolves.toMatchObject({ allowed: true, dayCalls: 32 });
    // "Restart": new pool + counter over the same database. No
    // daily cap (Sazid 2026-12-22): the 33rd call today is allowed
    // under the monthly 900 guard; counts survive the restart.
    const pool2 = new Pool({ connectionString });
    try {
      const restarted = new PgPlacesEnterpriseCounter(pool2);
      await expect(restarted.reserve({ date: "2026-12-22", month: "2026-12", ...caps }))
        .resolves.toMatchObject({ allowed: true, dayCalls: 33 });
      await expect(restarted.snapshot({ date: "2026-12-22", month: "2026-12" }))
        .resolves.toEqual({ monthCalls: 33, dayCalls: 33 });
    } finally { await pool2.end(); }
  });

  it("month rollover: December at cap does not block January", async () => {
    await pool.query(
      "insert into places_enterprise_daily_usage(day, calls) values ('2026-12-01', 900)");
    await expect(counter.reserve({ date: "2026-12-22", month: "2026-12", ...caps }))
      .resolves.toMatchObject({ allowed: false, reason: "monthly-cap-exceeded" });
    await expect(counter.reserve({ date: "2027-01-01", month: "2027-01", ...caps }))
      .resolves.toEqual({ allowed: true, monthCalls: 1, dayCalls: 1 });
  });
});
