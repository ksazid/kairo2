import type { WeeklyPilot } from "@kairo/contracts/weekly-pilot";
import { randomUUID } from "node:crypto";
import type { Pool } from "pg";
import { ConcurrencyConflictError, DomainValidationError } from "@kairo/domain";
import type { BriefInput, BriefScope, BriefStage, WeeklyBrief, WeeklyBriefStore } from "./weekly-instagram-brief";

type Row = { id: string; workspace_id: string; brand_id: string; account_id: string; week_of: string; time_zone: string;
  channel_account_id: string; stage: BriefStage; note: string | null; created_at: Date; working_since: Date; lease_id?: string; };
const cols = "b.id,b.workspace_id,b.brand_id,b.account_id,b.week_of::text as week_of,b.time_zone,b.channel_account_id,b.stage,b.note,b.created_at,b.working_since,b.lease_id";
const map = (r: Row): WeeklyBrief => ({ id: r.id, workspaceId: r.workspace_id, brandId: r.brand_id, accountId: r.account_id,
  weekOf: r.week_of, timeZone: r.time_zone, channelAccountId: r.channel_account_id, stage: r.stage,
  ...(r.note ? { note: r.note } : {}), createdAt: r.created_at.toISOString(), workingSince: r.working_since.toISOString() });
export class PgWeeklyBriefStore implements WeeklyBriefStore {
  constructor(private readonly pool: Pool, private readonly pilot?: WeeklyPilot) {}

  async start(scope: BriefScope, input: BriefInput): Promise<WeeklyBrief> {
    const result = await this.pool.query<Row>(`insert into weekly_instagram_briefs as b
      (id,workspace_id,brand_id,account_id,week_of,time_zone,channel_account_id,stage)
      select $1,c.workspace_id,c.brand_id,m.account_id,$5,$6,c.id,'queued' from channel_accounts c
      join workspace_memberships m on m.workspace_id=c.workspace_id and m.account_id=$2 and m.active=true
      where c.workspace_id=$3 and c.brand_id=$4 and c.id=$7 and c.channel='instagram' and c.status='connected'
        and c.capabilities ? 'publish-carousel'
      on conflict (workspace_id,brand_id,week_of) do nothing returning ${cols}`,
    [randomUUID(),scope.accountId,scope.workspaceId,scope.brandId,input.weekOf,input.timeZone,input.channelAccountId]);
    if (result.rows[0]) return map(result.rows[0]);
    const existing = await this.read(scope, input.weekOf);
    if (!existing) throw new DomainValidationError("Choose a connected Instagram account for this brand and week.");
    if (existing.channelAccountId !== input.channelAccountId || existing.timeZone !== input.timeZone) {
      throw new ConcurrencyConflictError("A different brief is already saved for this week. Open that brief instead.");
    }
    return existing;
  }

  async read(scope: BriefScope, weekOf: string): Promise<WeeklyBrief | null> {
    const r = await this.pool.query<Row>(`select ${cols} from weekly_instagram_briefs b
      join workspace_memberships m on m.workspace_id=b.workspace_id and m.account_id=$1 and m.active=true
      where b.account_id=$1 and b.workspace_id=$2 and b.brand_id=$3 and b.week_of=$4
        and ($5::text is null or (b.channel_account_id=$5 and b.time_zone=$6))`,
    [scope.accountId,scope.workspaceId,scope.brandId,weekOf,this.pilot?.channelAccountId??null,this.pilot?.timeZone??null]);
    return r.rows[0] ? map(r.rows[0]) : null;
  }

  async resume(scope: BriefScope, weekOf: string): Promise<void> {
    await this.pool.query(`update weekly_instagram_briefs b set stage='preparing',note=null,working_since=now(),
        next_check_at=now(),lease_expires_at=now()
      where b.account_id=$1 and b.workspace_id=$2 and b.brand_id=$3 and b.week_of=$4 and b.stage='needs-attention'
        and exists (select 1 from weekly_instagram_batches p where p.workspace_id=b.workspace_id and p.brand_id=b.brand_id
          and p.week_of=b.week_of and p.run_id=b.id::text)
        and exists (select 1 from workspace_memberships m where m.workspace_id=b.workspace_id and m.account_id=$1 and m.active=true)`,
    [scope.accountId,scope.workspaceId,scope.brandId,weekOf]);
  }

  async claim() {
    const leaseId = randomUUID();
    const r = await this.pool.query<Row>(`with next as (
        select b.id from weekly_instagram_briefs b join workspace_memberships m
          on m.workspace_id=b.workspace_id and m.account_id=b.account_id and m.active=true
        where b.stage in ('queued','researching','preparing') and b.next_check_at<=now() and b.lease_expires_at<=now()
        and ($2::text is null or (b.workspace_id=$2 and b.brand_id=$3 and b.channel_account_id=$4
          and b.week_of=$5 and b.time_zone=$6 and exists (
            select 1 from channel_accounts c where c.id=b.channel_account_id and c.workspace_id=b.workspace_id
              and c.brand_id=b.brand_id and c.channel='instagram' and c.status='connected'
              and c.capabilities ? 'publish-carousel')))
        order by b.next_check_at,b.created_at for update of b skip locked limit 1
      ) update weekly_instagram_briefs b
        set lease_id=$1,lease_expires_at=now()+interval '15 minutes',
            stage=case when stage='queued' then 'researching' else stage end
        from next where b.id=next.id returning ${cols}`,[leaseId,this.pilot?.workspaceId??null,this.pilot?.brandId??null,
      this.pilot?.channelAccountId??null,this.pilot?.weekOf??null,this.pilot?.timeZone??null]);
    return r.rows[0] ? { ...map(r.rows[0]), leaseId } : null;
  }

  async finish(brief: WeeklyBrief & { leaseId: string }, stage: BriefStage, note?: string) {
    await this.pool.query(`update weekly_instagram_briefs set stage=$3,note=$4,lease_id=null,
        lease_expires_at=now(),next_check_at=now()+interval '5 seconds'
      where id=$1 and lease_id=$2`,[brief.id,brief.leaseId,stage,note??null]);
  }
}
