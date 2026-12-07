import { randomUUID } from "node:crypto";
import type { Pool } from "pg";

export type RenderTarget = { batchId: string; itemKey: string; projectId: string; revision: number };
export interface WeeklyRenderAttempts {
  reserve(target: RenderTarget): Promise<string | null>;
  finish(target: RenderTarget, leaseId: string): Promise<void>;
  read(target: RenderTarget): Promise<{ attempts: number; active: boolean }>;
}

export class PgWeeklyRenderAttempts implements WeeklyRenderAttempts {
  constructor(private readonly pool: Pool) {}

  async reserve(target: RenderTarget): Promise<string | null> {
    const leaseId = randomUUID();
    const result = await this.pool.query(`
      insert into weekly_instagram_render_attempts as r
        (batch_id,item_key,project_id,project_revision,attempts,lease_id,lease_expires_at)
      values ($1,$2,$3,$4,1,$5,now()+interval '10 minutes')
      on conflict (batch_id,item_key,project_id,project_revision) do update
        set attempts=r.attempts+1,lease_id=excluded.lease_id,lease_expires_at=excluded.lease_expires_at
        where r.attempts<2 and (r.lease_id is null or r.lease_expires_at<=now())
      returning lease_id`, [...key(target), leaseId]);
    return result.rowCount ? leaseId : null;
  }

  async finish(target: RenderTarget, leaseId: string): Promise<void> {
    await this.pool.query(`update weekly_instagram_render_attempts set lease_id=null
      where batch_id=$1 and item_key=$2 and project_id=$3 and project_revision=$4 and lease_id=$5`,
    [...key(target), leaseId]);
  }

  async read(target: RenderTarget): Promise<{ attempts: number; active: boolean }> {
    const result = await this.pool.query<{ attempts: number; active: boolean }>(
      `select attempts, lease_id is not null and lease_expires_at>now() as active from weekly_instagram_render_attempts
       where batch_id=$1 and item_key=$2 and project_id=$3 and project_revision=$4`,key(target),
    );
    return result.rows[0] ?? { attempts: 0, active: false };
  }
}

function key(target: RenderTarget) {
  return [target.batchId,target.itemKey,target.projectId,target.revision];
}
