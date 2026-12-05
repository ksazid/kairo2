import { createHash, randomBytes, randomUUID } from "node:crypto";
import type { Pool, PoolClient } from "pg";
import { ConcurrencyConflictError, DomainValidationError, ResourceNotFoundError } from "@kairo/domain";

export type AlertPreferences = { approvalRequired: boolean; publishingFailed: boolean; connectionRequired: boolean };
export const defaultAlertPreferences: AlertPreferences = { approvalRequired: true, publishingFailed: true, connectionRequired: true };
type Role = "owner" | "member";

export class WorkspaceControls {
  constructor(private readonly pool: Pool) {}

  async requireBrandOwner(accountId: string, brandId: string) {
    await this.transaction(async client => {
      const row = (await client.query<{workspace_id:string}>("select workspace_id from brands where id=$1",[brandId])).rows[0];
      if (!row) throw new ResourceNotFoundError("Brand not found.");
      await requireWorkspace(client, accountId, row.workspace_id, true);
    });
  }

  async roster(accountId: string, workspaceId: string) {
    return this.transaction(async client => {
      const workspace = await requireWorkspace(client, accountId, workspaceId, false);
      const members = await client.query<{ account_id: string; display_name: string | null; role: Role }>(
        `select m.account_id,a.display_name,m.role from workspace_memberships m join accounts a on a.id=m.account_id
         where m.workspace_id=$1 and m.active and ($2::boolean or m.account_id=$3) order by m.created_at,m.account_id limit 501`,
        [workspaceId, workspace.role === "owner", accountId],
      );
      const invites = workspace.role === "owner" ? await client.query<{ id: string; email: string; expires_at: Date }>(
        "select id,email,expires_at from workspace_invites where workspace_id=$1 and accepted_at is null and revoked_at is null and expires_at>now() order by created_at,id limit 501",
        [workspaceId],
      ) : null;
      return {
        role: workspace.role,
        members: members.rows.slice(0,500).map(row => ({ accountId: row.account_id, displayName: row.display_name || (row.account_id === accountId ? "Your account" : "Workspace member"), role: row.role, self: row.account_id === accountId })),
        invitations: (invites?.rows ?? []).slice(0,500).map(row => ({ id: row.id, email: row.email, expiresAt: row.expires_at.toISOString() })),
        truncated: members.rows.length > 500 || (invites?.rows.length ?? 0) > 500,
      };
    });
  }

  async invite(accountId: string, workspaceId: string, rawEmail: unknown) {
    const email = normalizedEmail(rawEmail);
    const code = randomBytes(32).toString("base64url");
    return this.transaction(async client => {
      await requireWorkspace(client, accountId, workspaceId, true);
      const member = await client.query(
        "select 1 from workspace_memberships m join accounts a on a.id=m.account_id where m.workspace_id=$1 and m.active and lower(a.email)=$2",
        [workspaceId,email],
      );
      if (member.rowCount) throw new ConcurrencyConflictError("That person already has access.");
      await client.query("update workspace_invites set revoked_at=now() where workspace_id=$1 and email=$2 and accepted_at is null and revoked_at is null and expires_at<=now()",[workspaceId,email]);
      const pending = await client.query("select 1 from workspace_invites where workspace_id=$1 and email=$2 and accepted_at is null and revoked_at is null",[workspaceId,email]);
      if (pending.rowCount) throw new ConcurrencyConflictError("An active invitation already exists. Revoke it before issuing a replacement.");
      const id = randomUUID();
      const saved = await client.query<{expires_at: Date}>(
        "insert into workspace_invites(id,workspace_id,email,token_hash,created_by,expires_at) values($1,$2,$3,$4,$5,now()+interval '72 hours') returning expires_at",
        [id,workspaceId,email,hash(code),accountId],
      );
      await audit(client, workspaceId, accountId, "workspace_invite.created", id);
      return { id, email, code, expiresAt: saved.rows[0]!.expires_at.toISOString() };
    });
  }

  async revokeInvite(accountId: string, workspaceId: string, inviteId: string) {
    return this.transaction(async client => {
      await requireWorkspace(client, accountId, workspaceId, true);
      const changed = await client.query("update workspace_invites set revoked_at=now() where workspace_id=$1 and id=$2 and accepted_at is null and revoked_at is null",[workspaceId,inviteId]);
      if (!changed.rowCount) throw new ResourceNotFoundError("Pending invitation not found.");
      await audit(client, workspaceId, accountId, "workspace_invite.revoked", inviteId);
    });
  }

  async accept(accountId: string, verifiedEmail: string | undefined, rawCode: unknown) {
    if (!verifiedEmail) throw new DomainValidationError("Sign in with the invited, verified email address to accept this invitation.");
    const email = normalizedEmail(verifiedEmail);
    const code = typeof rawCode === "string" ? rawCode.trim() : "";
    if (!/^[A-Za-z0-9_-]{43}$/.test(code)) throw new DomainValidationError("Enter the complete invitation code.");
    const digest = hash(code);
    return this.transaction(async client => {
      const lookup = (await client.query<{ workspace_id: string }>("select workspace_id from workspace_invites where token_hash=$1", [digest])).rows[0];
      if (!lookup) throw new ResourceNotFoundError("Invitation is invalid or expired.");
      await client.query("select id from workspaces where id=$1 for update", [lookup.workspace_id]);
      const used = await client.query<{ id: string }>(
        `update workspace_invites set accepted_at=now(),accepted_by=$3 where workspace_id=$1 and token_hash=$2 and email=$4
         and revoked_at is null and accepted_at is null and expires_at>now() returning id`,
        [lookup.workspace_id,digest,accountId,email],
      );
      if (!used.rows[0]) throw new ResourceNotFoundError("Invitation is invalid or expired.");
      await client.query(
        `insert into workspace_memberships(workspace_id,account_id,role,active) values($1,$2,'member',true)
         on conflict(workspace_id,account_id) do update set active=true,role='member' where not workspace_memberships.active`,
        [lookup.workspace_id,accountId],
      );
      await audit(client, lookup.workspace_id, accountId, "workspace_invite.accepted", used.rows[0].id);
      const brandId = (await client.query<{id:string}>("select id from brands where workspace_id=$1 order by created_at,id limit 1", [lookup.workspace_id])).rows[0]?.id;
      return { workspaceId: lookup.workspace_id, ...(brandId ? {brandId} : {}) };
    });
  }

  async changeAccess(accountId: string, workspaceId: string, targetId: string, change: unknown) {
    if (change !== "owner" && change !== "member" && change !== "remove") throw new DomainValidationError("Choose Owner, Member or Remove.");
    return this.transaction(async client => {
      await requireWorkspace(client, accountId, workspaceId, true);
      const target = (await client.query<{role: Role}>("select role from workspace_memberships where workspace_id=$1 and account_id=$2 and active for update",[workspaceId,targetId])).rows[0];
      if (!target) throw new ResourceNotFoundError("Workspace member not found.");
      if (target.role === change) return;
      if (target.role === "owner" && change !== "owner" && !(await client.query(
        "select 1 from workspace_memberships where workspace_id=$1 and account_id<>$2 and active and role='owner' limit 1",[workspaceId,targetId],
      )).rowCount) throw new ConcurrencyConflictError("Keep at least one active workspace owner.");
      const role = change === "remove" ? "member" : change;
      await client.query("update workspace_memberships set active=$3,role=$4 where workspace_id=$1 and account_id=$2",
        [workspaceId,targetId,change !== "remove",role]);
      await audit(client, workspaceId, accountId, change === "remove" ? "workspace_member.revoked" : `workspace_member.role.${role}`, targetId);
    });
  }

  async exportSummary(accountId: string, workspaceId: string) {
    return this.transaction(async client => {
      const workspace = await requireWorkspace(client, accountId, workspaceId, true);
      const brands = await client.query<{id: string;name:string;created_at:Date}>("select id,name,created_at from brands where workspace_id=$1 order by created_at,id limit 1001",[workspaceId]);
      const totals = (await client.query<{ owners: number; members: number }>(
        "select (count(*) filter (where role='owner'))::int owners,(count(*) filter (where role='member'))::int members from workspace_memberships where workspace_id=$1 and active",[workspaceId],
      )).rows[0];
      await audit(client, workspaceId, accountId, "workspace_summary.exported", workspaceId);
      return {
        exportType: "workspace-summary", workspace: { id: workspaceId, name: workspace.name }, activeMembershipCounts: totals,
        brands: brands.rows.slice(0,1000).map(row => ({ id:row.id,name:row.name,createdAt:row.created_at.toISOString() })),
        truncated: brands.rows.length > 1000, exportedAt: new Date().toISOString(),
      };
    });
  }

  async deleteEmptyWorkspace(accountId: string, workspaceId: string, confirmation: unknown) {
    return this.transaction(async client => {
      const workspace = await requireWorkspace(client, accountId, workspaceId, true);
      if (confirmation !== workspace.name) throw new DomainValidationError("Type the exact workspace name to confirm.");
      const blocked = await client.query(
        `select 1 from brands where workspace_id=$1 union all
         select 1 from workspace_memberships where workspace_id=$1 and account_id<>$2 and active union all
         select 1 from workspace_invites where workspace_id=$1 and accepted_at is null and revoked_at is null and expires_at>now() union all
         select 1 from workspace_sandbox_subscriptions where workspace_id=$1 limit 1`,
        [workspaceId,accountId],
      );
      if (blocked.rowCount) throw new ConcurrencyConflictError("Only an empty workspace with no Brands, other active members, pending invitations, or billing records can be deleted here.");
      await client.query("delete from workspaces where id=$1",[workspaceId]);
      await client.query("insert into audit_events(id,account_id,event_type,subject_id) values($1,$2,'empty_workspace.deleted',$3)",[randomUUID(),accountId,workspaceId]);
    });
  }

  async preferences(accountId: string) {
    const row = (await this.pool.query("select approval_required,publishing_failed,connection_required from account_alert_preferences where account_id=$1", [accountId])).rows[0];
    return row ? { approvalRequired: row.approval_required as boolean, publishingFailed: row.publishing_failed as boolean, connectionRequired: row.connection_required as boolean } : defaultAlertPreferences;
  }

  async savePreferences(accountId: string, input: Partial<AlertPreferences>) {
    if (typeof input.approvalRequired !== "boolean" || typeof input.publishingFailed !== "boolean" || typeof input.connectionRequired !== "boolean") {
      throw new DomainValidationError("Set all three in-app alert preferences.");
    }
    await this.pool.query(
      `insert into account_alert_preferences(account_id,approval_required,publishing_failed,connection_required) values($1,$2,$3,$4)
       on conflict(account_id) do update set approval_required=excluded.approval_required,publishing_failed=excluded.publishing_failed,connection_required=excluded.connection_required`,
      [accountId,input.approvalRequired,input.publishingFailed,input.connectionRequired]);
    return this.preferences(accountId);
  }

  private async transaction<T>(work: (client: PoolClient) => Promise<T>): Promise<T> {
    const client = await this.pool.connect();
    try {
      await client.query("begin");
      const result = await work(client);
      await client.query("commit");
      return result;
    } catch (error) {
      await client.query("rollback").catch(() => undefined);
      throw error;
    } finally { client.release(); }
  }
}

export async function requireWorkspace(client: PoolClient, accountId: string, workspaceId: string, owner: boolean) {
  // Lock the workspace before checking a membership so a parallel role change cannot
  // slip between authorization and a workspace mutation.
  if (owner) {
    if (!(await client.query("select w.id from workspaces w join workspace_memberships m on m.workspace_id=w.id where w.id=$1 and m.account_id=$2 and m.active and m.role='owner' for update of w",[workspaceId,accountId])).rowCount) {
      throw new ResourceNotFoundError("Workspace owner access is required.");
    }
  }
  const row = (await client.query<{name:string;role:Role}>(
    "select w.name,m.role from workspaces w join workspace_memberships m on m.workspace_id=w.id where w.id=$1 and m.account_id=$2 and m.active",
    [workspaceId,accountId],
  )).rows[0];
  if (!row || (owner && row.role !== "owner")) throw new ResourceNotFoundError(owner ? "Workspace owner access is required." : "Workspace not found.");
  return row;
}
function normalizedEmail(value: unknown): string {
  const email = typeof value === "string" ? value.trim().toLowerCase() : "";
  if (!email || email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/u.test(email)) throw new DomainValidationError("Enter a valid email address.");
  return email;
}
function hash(code: string) { return createHash("sha256").update(code).digest("hex"); }
async function audit(client: PoolClient, workspaceId: string, accountId: string, event: string, subjectId: string) {
  await client.query("insert into audit_events(id,workspace_id,account_id,event_type,subject_id) values($1,$2,$3,$4,$5)", [randomUUID(),workspaceId,accountId,event,subjectId]);
}
