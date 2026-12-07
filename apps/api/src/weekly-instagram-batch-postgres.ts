import { randomUUID } from "node:crypto";
import type { Pool } from "pg";
import { DomainValidationError } from "@kairo/domain";
import type { WeeklyInstagramTopicSelection } from "@kairo/domain/weekly-instagram-topics";
import {
  plannedItems, requireMatchingBatch,
  type WeeklyInstagramBatch, type WeeklyInstagramBatchInput, type WeeklyInstagramBatchItem, type WeeklyInstagramBatchRepository,
} from "./weekly-instagram-batch";

type Row = {
  id: string; run_id: string; week_of: string; time_zone: string; channel_account_id: string;
  items: WeeklyInstagramBatchItem[]; degraded_source_count: number; created_at: Date;
};

const columns = "b.id,b.run_id,b.week_of::text as week_of,b.time_zone,b.channel_account_id,b.items,b.degraded_source_count,b.created_at";
function toBatch(row: Row): WeeklyInstagramBatch {
  return { id: row.id, runId: row.run_id, weekOf: row.week_of, timeZone: row.time_zone,
    channelAccountId: row.channel_account_id, items: row.items, degradedSourceCount: row.degraded_source_count, createdAt: row.created_at.toISOString() };
}

export class PgWeeklyInstagramBatchRepository implements WeeklyInstagramBatchRepository {
  constructor(private readonly pool: Pool) {}

  async get(accountId: string, brandId: string, weekOf: string): Promise<WeeklyInstagramBatch | null> {
    const result = await this.pool.query<Row>(`select ${columns} from weekly_instagram_batches b
      join workspace_memberships m on m.workspace_id=b.workspace_id and m.account_id=$1 and m.active=true
      where b.brand_id=$2 and b.week_of=$3`, [accountId, brandId, weekOf]);
    return result.rows[0] ? toBatch(result.rows[0]) : null;
  }

  async getOwned(accountId: string, brandId: string, weekOf: string): Promise<WeeklyInstagramBatch | null> {
    const result = await this.pool.query<Row>(`select ${columns} from weekly_instagram_batches b
      join workspace_memberships m on m.workspace_id=b.workspace_id and m.account_id=$1 and m.active=true
      where b.brand_id=$2 and b.week_of=$3 and b.created_by_account_id=$1`, [accountId, brandId, weekOf]);
    return result.rows[0] ? toBatch(result.rows[0]) : null;
  }

  async put(accountId: string, scope: { workspaceId: string; brandId: string }, input: WeeklyInstagramBatchInput,
    selection: WeeklyInstagramTopicSelection): Promise<WeeklyInstagramBatch> {
    const id = randomUUID();
    const items = plannedItems(id, input, selection);
    const result = await this.pool.query<Row>(`insert into weekly_instagram_batches as b
      (id,workspace_id,brand_id,week_of,time_zone,channel_account_id,created_by_account_id,run_id,items,degraded_source_count)
      select $1,h.workspace_id,h.brand_id,$5,$6,c.id,m.account_id,h.run_id,$8::jsonb,$10
      from hunter_run_records h
      join workspace_memberships m on m.workspace_id=h.workspace_id and m.account_id=$2 and m.active=true
      join channel_accounts c on c.workspace_id=h.workspace_id and c.brand_id=h.brand_id
      where h.workspace_id=$3 and h.brand_id=$4 and h.run_id=$7 and h.status='succeeded'
        and c.id=$9 and c.channel='instagram' and c.status='connected' and c.capabilities ? 'publish-carousel'
      on conflict (workspace_id,brand_id,week_of) do nothing returning ${columns}`,
      [id, accountId, scope.workspaceId, scope.brandId, input.weekOf, input.timeZone, input.runId, JSON.stringify(items), input.channelAccountId, selection.degradedSourceCount]);
    if (result.rows[0]) return toBatch(result.rows[0]);
    // A separate statement sees the committed winner of a concurrent insert.
    const existing = await this.get(accountId, scope.brandId, input.weekOf);
    if (existing) return requireMatchingBatch(existing, input);
    throw new DomainValidationError("This research and connected Instagram carousel account are required to save the plan.");
  }
}
