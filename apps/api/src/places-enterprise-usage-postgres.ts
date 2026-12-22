import type { Pool } from "pg";
import {
  PLACES_ENTERPRISE_DAILY_HARD_CAP, PLACES_ENTERPRISE_MONTHLY_HARD_CAP,
  type PlacesEnterpriseCounter,
} from "@kairo/domain/places-fallback";

/**
 * Shared persistent Places Enterprise counter (migration 0065).
 * reserve() runs in one transaction under a global advisory lock:
 * read UTC month + day counts, check hard caps (900/month,
 * 32/day — clamped here too, env may only lower), increment the
 * day row, commit. Concurrent processes therefore cannot both
 * take the last slot, and counts survive restarts/deploys.
 * A denied reservation writes nothing. Any DB error propagates:
 * the caller fails closed for Enterprise and returns the Pro
 * result / manual onboarding instead.
 */
const COUNTS_SQL = `
select coalesce(sum(calls) filter (
    where day >= date_trunc('month', $1::date)
      and day < date_trunc('month', $1::date) + interval '1 month'), 0)::int as month_calls,
  coalesce(max(calls) filter (where day = $1::date), 0)::int as day_calls
from places_enterprise_daily_usage`;

/* Migration 0065 DDL, self-ensured (fresh proof: usage
   "counter-unavailable", no counts in UI/receipt): 0065 was not in
   scripts/start-api.mjs approvedMigrations and no startup env was
   set, so the table never existed in prod and every Enterprise
   reservation failed closed. The counter now creates the exact
   0065 table if absent (idempotent, under the advisory lock in
   reserve) so counts/receipt work without a manual migration run;
   0065 also joins the startup allowlist. OLD PATH DISABLED:
   table assumed pre-migrated. */
export const PLACES_USAGE_TABLE_DDL = `create table if not exists places_enterprise_daily_usage (
  day date primary key,
  calls integer not null default 0 check (calls >= 0),
  updated_at timestamptz not null default now()
)`;

const clampCap = (cap: number, hard: number) =>
  Math.min(Math.max(Number.isFinite(cap) ? Math.floor(cap) : hard, 0), hard);

function assertDate(date: string, month: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || month !== date.slice(0, 7))
    throw new Error(`Invalid Places usage date/month: ${date}/${month}`);
}

export class PgPlacesEnterpriseCounter implements PlacesEnterpriseCounter {
  readonly kind = "persistent" as const;
  constructor(private readonly pool: Pool) {}

  async reserve(input: { date: string; month: string; dailyCap: number; monthlyCap: number }) {
    assertDate(input.date, input.month);
    const dailyCap = clampCap(input.dailyCap, PLACES_ENTERPRISE_DAILY_HARD_CAP);
    const monthlyCap = clampCap(input.monthlyCap, PLACES_ENTERPRISE_MONTHLY_HARD_CAP);
    const client = await this.pool.connect();
    try {
      await client.query("begin");
      // Serialize reservers across processes; released on commit/rollback.
      await client.query("select pg_advisory_xact_lock(hashtext('kairo:places-enterprise-usage'))");
      await client.query(PLACES_USAGE_TABLE_DDL);
      const counts = (await client.query(COUNTS_SQL, [input.date])).rows[0] as
        { month_calls: number; day_calls: number };
      const monthCalls = Number(counts.month_calls), dayCalls = Number(counts.day_calls);
      if (monthCalls >= monthlyCap || dayCalls >= dailyCap) {
        await client.query("rollback");
        return { allowed: false, monthCalls, dayCalls,
          reason: monthCalls >= monthlyCap
            ? "monthly-cap-exceeded" as const : "daily-cap-exceeded" as const };
      }
      await client.query(
        `insert into places_enterprise_daily_usage(day, calls) values ($1::date, 1)
         on conflict (day) do update
           set calls = places_enterprise_daily_usage.calls + 1, updated_at = now()`,
        [input.date]);
      await client.query("commit");
      return { allowed: true, monthCalls: monthCalls + 1, dayCalls: dayCalls + 1 };
    } catch (error) {
      await client.query("rollback").catch(() => undefined);
      throw error;
    } finally {
      client.release();
    }
  }

  async snapshot(input: { date: string; month: string }) {
    assertDate(input.date, input.month);
    await this.pool.query(PLACES_USAGE_TABLE_DDL);
    const counts = (await this.pool.query(COUNTS_SQL, [input.date])).rows[0] as
      { month_calls: number; day_calls: number };
    return { monthCalls: Number(counts.month_calls), dayCalls: Number(counts.day_calls) };
  }
}
