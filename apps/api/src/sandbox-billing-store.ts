import { randomUUID } from "node:crypto";
import type { Pool, PoolClient } from "pg";
import { ConcurrencyConflictError, DomainValidationError, ResourceNotFoundError } from "@kairo/domain";
import { asObject, providerId, type SandboxBillingEvent } from "./sandbox-billing-event";
import { type SandboxBillingProvider, workspaceKey } from "./sandbox-billing-provider";

type Status = "none" | "pending" | "active" | "past_due" | "canceled";
type Row = {
  status: Status;
  provider_checkout_id: string | null;
  pending_checkout_id: string | null;
  pending_checkout_started_at: Date | null;
  provider_customer_id: string | null;
  provider_subscription_id: string | null;
  paid_through: Date | null;
  cancel_at_period_end: boolean;
};

export class SandboxBillingStore {
  constructor(
    private readonly pool: Pool,
    private readonly enabledWorkspaces: ReadonlySet<string>,
    private readonly provider?: SandboxBillingProvider,
    private readonly now = () => new Date(),
  ) {}

  async view(accountId: string, workspaceId: string) {
    return this.transaction(async c => {
      const role = await this.workspace(c, accountId, workspaceId);
      const enabled = role === "owner" && !!this.provider && this.enabledWorkspaces.has(workspaceId);
      const row = enabled ? await this.row(c,workspaceId) : undefined;
      const covered = row?.status === "active" && !!row.paid_through && row.paid_through > this.now();
      return {
        mode: enabled ? "sandbox" : "off", owner: role === "owner",
        plan: enabled ? "pilot_sandbox" : null,
        status: enabled ? row?.status ?? "none" : "unavailable",
        paidThrough: row?.paid_through?.toISOString() ?? null,
        testEntitlement: covered,
        checkoutAvailable: enabled && (!row?.provider_subscription_id || row.status === "canceled"),
        portalAvailable: enabled && !!row?.provider_customer_id && row.status !== "canceled",
        cancelAtPeriodEnd: row?.cancel_at_period_end ?? false,
      };
    });
  }

  async checkout(accountId: string, workspaceId: string) {
    const provider = this.activeProvider(workspaceId);
    // Persist the attempt before sending anything. A lost provider response is
    // safe to retry with the same idempotency key, even after an API restart.
    const attempt = await this.transaction(async c => {
      await this.owner(c,accountId,workspaceId);
      const row = await this.row(c,workspaceId);
      if (row?.provider_subscription_id && row.status !== "canceled") {
        throw new ConcurrencyConflictError("Manage the current test subscription rather than starting another.");
      }
      if (row?.pending_checkout_id && row.status === "pending") return row.pending_checkout_id;
      const id = randomUUID();
      await c.query(`insert into workspace_sandbox_subscriptions(workspace_id,pending_checkout_id,pending_checkout_started_at,status)
        values($1,$2,$3,'pending')
        on conflict(workspace_id) do update set pending_checkout_id=excluded.pending_checkout_id,
          pending_checkout_started_at=excluded.pending_checkout_started_at,provider_checkout_id=null,
          provider_subscription_id=null,provider_customer_id=null,status='pending',
          paid_through=null,cancel_at_period_end=false,updated_at=now()`, [workspaceId,id,this.now()]);
      return id;
    });
    const result = await this.transaction(async c => {
      await this.owner(c,accountId,workspaceId);
      const row = await this.row(c,workspaceId);
      if (row?.pending_checkout_id !== attempt || row.provider_subscription_id) {
        throw new ConcurrencyConflictError("Checkout has already been updated. Refresh billing.");
      }
      const elapsed = this.now().getTime() - (row.pending_checkout_started_at?.getTime() ?? 0);
      if (!row.provider_checkout_id && (elapsed < 0 || elapsed > 43_200_000)) {
        throw new ConcurrencyConflictError("This test checkout needs reconciliation. Kairo will not start a duplicate.");
      }
      const checkout = row.provider_checkout_id ? await provider.checkout(row.provider_checkout_id) :
        await provider.createCheckout(workspaceId,attempt);
      if (checkout.state === "expired") {
        // Reset only after the provider positively identifies the old session as expired.
        await c.query(`update workspace_sandbox_subscriptions set pending_checkout_id=null,pending_checkout_started_at=null,
          provider_checkout_id=null,status='none',updated_at=now() where workspace_id=$1`,[workspaceId]);
        return { expired:true };
      }
      await c.query("update workspace_sandbox_subscriptions set provider_checkout_id=$2,updated_at=now() where workspace_id=$1", [workspaceId,checkout.id]);
      if (checkout.state === "open" && checkout.url) return { url:checkout.url };
      return { processing:true };
    });
    if (result.expired) throw new ConcurrencyConflictError("The previous test checkout expired. Start a new checkout.");
    if (!result.url) throw new ConcurrencyConflictError("Waiting for the payment provider to confirm this test checkout.");
    return { url:result.url };
  }

  async portal(accountId: string, workspaceId: string) {
    const provider = this.activeProvider(workspaceId);
    return this.transaction(async c => {
      await this.owner(c,accountId,workspaceId);
      const row = await this.row(c,workspaceId);
      if (!row?.provider_customer_id || row.status === "canceled") {
        throw new DomainValidationError("Complete a test checkout before managing billing.");
      }
      return { url:await provider.portal(row.provider_customer_id,workspaceId) };
    });
  }

  async record(event: SandboxBillingEvent) {
    if (!this.provider) return;
    const provider = this.provider;
    const obj = event.object;
    const initial = event.type === "checkout.session.completed";
    const meta = asObject(obj.metadata);
    const attempt = initial ? meta?.kairo_attempt : undefined;
    const checkout = initial ? providerId(obj.id,"cs_test") : null;
    const subscriptionId = initial
      ? providerId(obj.subscription,"sub")
      : event.type.startsWith("invoice.")
        ? providerId(obj.subscription,"sub") ?? providerId(asObject(asObject(obj.parent)?.subscription_details)?.subscription,"sub")
        : providerId(obj.id,"sub");
    const customer = providerId(obj.customer,"cus");
    if (!subscriptionId || !customer || obj.livemode !== false) return;
    const workspaceId = initial ? meta?.kairo_workspace :
      (await this.pool.query<{workspace_id:string}>("select workspace_id from workspace_sandbox_subscriptions where provider_subscription_id=$1",[subscriptionId])).rows[0]?.workspace_id;
    if (typeof workspaceId !== "string" || !workspaceKey.test(workspaceId) || !this.enabledWorkspaces.has(workspaceId)) return;
    if (initial && (!checkout || typeof attempt !== "string" || !workspaceKey.test(attempt) ||
      obj.mode !== "subscription" || obj.status !== "complete" || obj.payment_status !== "paid")) return;

    return this.transaction(async c => {
      const workspace = await c.query("select id from workspaces where id=$1 for update",[workspaceId]);
      if (!workspace.rowCount) return;
      const row = await this.row(c,workspaceId);
      if (!row || (initial ? row.pending_checkout_id !== attempt || (row.provider_checkout_id && row.provider_checkout_id !== checkout) :
        row.provider_subscription_id !== subscriptionId || row.provider_customer_id !== customer)) return;
      if ((row.provider_subscription_id && row.provider_subscription_id !== subscriptionId) ||
          (row.provider_customer_id && row.provider_customer_id !== customer)) return;
      const inserted = await c.query(`insert into workspace_sandbox_billing_events(event_id,workspace_id,event_type)
        values($1,$2,$3) on conflict(event_id) do nothing`,[event.id,workspaceId,event.type]);
      if (!inserted.rowCount) return;
      // Use a current Stripe snapshot while holding the workspace lock. A stale
      // event cannot reactivate a canceled subscription or supersede a newer renewal.
      const current = await provider.subscription(subscriptionId);
      if (current.id !== subscriptionId || current.workspaceId !== workspaceId || current.attempt !== row.pending_checkout_id ||
        current.customer !== customer) throw new Error("Sandbox billing event did not match the stored checkout.");
      if (row.status === "canceled" && current.state !== "canceled") return;
      await c.query(`update workspace_sandbox_subscriptions set provider_customer_id=$2,provider_subscription_id=$3,
        provider_checkout_id=coalesce(provider_checkout_id,$4),status=$5,paid_through=$6,cancel_at_period_end=$7,updated_at=now() where workspace_id=$1`,
      [workspaceId,customer,subscriptionId,checkout,current.state,current.paidThrough,current.cancelAtPeriodEnd]);
    });
  }

  private activeProvider(workspaceId: string) {
    if (!workspaceKey.test(workspaceId) || !this.enabledWorkspaces.has(workspaceId) || !this.provider) {
      throw new ResourceNotFoundError("Sandbox billing is not enabled for this workspace.");
    }
    return this.provider;
  }
  private async owner(c: PoolClient,accountId: string,workspaceId: string) {
    if (await this.workspace(c,accountId,workspaceId) !== "owner") throw new ResourceNotFoundError("Sandbox billing is not available.");
  }
  private async workspace(c: PoolClient,accountId: string,workspaceId: string) {
    if (!workspaceKey.test(workspaceId)) throw new ResourceNotFoundError("Workspace not found.");
    // Serializes provider actions with membership revocation and workspace deletion.
    await c.query("select id from workspaces where id=$1 for update",[workspaceId]);
    const role = (await c.query<{role:string}>(
      "select role from workspace_memberships where account_id=$1 and workspace_id=$2 and active",[accountId,workspaceId],
    )).rows[0]?.role;
    if (!role) throw new ResourceNotFoundError("Workspace not found.");
    return role;
  }
  private async row(c: PoolClient,workspaceId: string) {
    return (await c.query<Row>("select * from workspace_sandbox_subscriptions where workspace_id=$1",[workspaceId])).rows[0];
  }
  private async transaction<T>(fn: (c: PoolClient) => Promise<T>): Promise<T> {
    const c = await this.pool.connect();
    try {
      await c.query("begin");
      const result = await fn(c);
      await c.query("commit");
      return result;
    } catch (error) {
      await c.query("rollback").catch(()=>undefined);
      throw error;
    } finally { c.release(); }
  }
}
