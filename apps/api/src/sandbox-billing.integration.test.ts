import { createHmac } from "node:crypto";
import { Pool } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { ExternalIdentity } from "@kairo/contracts";
import { PgKairoRepository } from "./postgres-store";
import { buildApp } from "./app";
import { SandboxBillingStore } from "./sandbox-billing-store";
import { registerSandboxBilling } from "./sandbox-billing-routes";
import type { SandboxBillingProvider, Subscription } from "./sandbox-billing-provider";

const connectionString = process.env.TEST_DATABASE_URL;
const isolated = connectionString ? describe : describe.skip;
isolated("sandbox billing (isolated PostgreSQL, controlled provider)", () => {
  const pool = new Pool({ connectionString });
  const core = new PgKairoRepository(pool);
  const names = ["owner","member","outsider"] as const;
  const identities = Object.fromEntries(names.map(name=>[name,{provider:"kai18",subject:name,email:name+"@example.test"}])) as Record<string,ExternalIdentity>;
  const identityVerifier = {async verify(header:string|undefined) {return identities[header?.replace(/^Bearer /,"") ?? ""] ?? null;}};
  let ws:string, other:string, acquiredAttempt = "", providerCalls=0, providerCreates=0, subscriptionReads=0;
  let clock = new Date();
  let subscription: Subscription;
  let failSubscriptionLookup = false;
  const checkout = {id:"cs_test_session01",state:"open" as const,url:"https://checkout.stripe.com/test"};
  const allow = new Set<string>();
  const provider:SandboxBillingProvider = {
    async createCheckout(workspaceId,attempt) {
      expect(workspaceId).toBe(ws); providerCalls++;
      if (attempt !== acquiredAttempt) { providerCreates++; acquiredAttempt=attempt; }
      if (providerCalls === 1) throw new Error("Controlled lost provider response");
      return checkout;
    },
    async checkout(id) {expect(id).toBe(checkout.id);return checkout;},
    async subscription(id) {
      expect(id).toBe("sub_one");
      subscriptionReads++;
      if (failSubscriptionLookup) throw new Error("Controlled provider outage");
      return subscription;
    },
    async portal(customer) {expect(customer).toBe("cus_one");return "https://billing.stripe.com/test";},
  };
  const secret="whsec_fixture_only";
  const billing=new SandboxBillingStore(pool,allow,provider,()=>clock);
  const app=buildApp({store:core,identityVerifier});
  registerSandboxBilling(app,{coreStore:core,identityVerifier,billing,webhookSecret:secret});
  beforeAll(async () => {
    const owner=await core.resolveAccount(identities.owner!);
    const member=await core.resolveAccount(identities.member!);
    const outsider=await core.resolveAccount(identities.outsider!);
    ws=(await core.createWorkspaceWithBrand(owner.id,{workspaceName:"Billing QA",brandName:"Billing QA Brand"})).workspace.id;
    other=(await core.createWorkspaceWithBrand(outsider.id,{workspaceName:"Other QA",brandName:"Other Brand"})).workspace.id;
    await pool.query("insert into workspace_memberships(workspace_id,account_id,role,active) values($1,$2,'member',true)",[ws,member.id]);
    allow.add(ws);
  });
  afterAll(async () => {await app.close();await pool.end();});
  const route=()=>`/api/v1/workspaces/${ws}/sandbox-billing`;
  const api=(method:"GET"|"POST",url:string,user="owner")=>app.inject({method,url,headers:{authorization:"Bearer "+user}});
  const webhook=(type:string,id:string,object:Record<string,unknown>,live=false,valid=true)=>{
    const payload=JSON.stringify({id,type,livemode:live,data:{object:{livemode:false,...object}}});
    const stamp=Math.floor(Date.now()/1000);
    const digest=createHmac("sha256",secret).update(stamp+"."+payload).digest("hex");
    return app.inject({method:"POST",url:"/api/v1/sandbox-billing/stripe-events",payload,
      headers:{"content-type":"application/json","stripe-signature":`t=${stamp},v1=${valid?digest:"a".repeat(64)}`}});
  };
  const startView=async()=> (await api("GET",route())).json();
  const completed=(workspace=ws)=>({id:checkout.id,subscription:"sub_one",customer:"cus_one",mode:"subscription",
    status:"complete",payment_status:"paid",metadata:{kairo_workspace:workspace,kairo_attempt:acquiredAttempt}});
  const invoice={id:"in_one",subscription:"sub_one",customer:"cus_one"};

  it("fails closed for members, other tenants and disabled workspaces",async()=>{
    expect((await api("GET",route(),"outsider")).statusCode).toBe(404);
    expect((await api("POST",route()+"/checkout","member")).statusCode).toBe(404);
    expect((await api("POST",route()+"/checkout","outsider")).statusCode).toBe(404);
    expect((await api("GET",route(),"member")).json()).toMatchObject({mode:"off",owner:false});
    expect((await api("GET",`/api/v1/workspaces/${other}/sandbox-billing`,"outsider")).json()).toMatchObject({mode:"off",owner:true});
    expect((await api("POST",`/api/v1/workspaces/${other}/sandbox-billing/checkout`,"outsider")).statusCode).toBe(404);
    expect((await api("POST",route()+"/portal")).statusCode).toBe(400);
    expect(providerCalls).toBe(0);
  });

  it("resumes one checkout across an uncertain response and concurrent retries without granting access",async()=>{
    expect((await api("POST",route()+"/checkout")).statusCode).toBe(502);
    const retries=await Promise.all([api("POST",route()+"/checkout"),api("POST",route()+"/checkout")]);
    expect(retries.map(r=>r.statusCode)).toEqual([200,200]);
    expect(providerCreates).toBe(1);
    expect(providerCalls).toBe(2);
    expect(await startView()).toMatchObject({status:"pending",testEntitlement:false,portalAvailable:false});
  });

  it("reconciles an authenticated first payment and renewals, rolls back a transient failure, and never regresses a canceled subscription",async()=>{
    subscription={id:"sub_one",customer:"cus_one",workspaceId:ws,attempt:acquiredAttempt,state:"active",
      paidThrough:new Date(clock.getTime()+86_400_000),cancelAtPeriodEnd:false};
    expect((await webhook("checkout.session.completed","evt_invalid",completed(),false,false)).statusCode).toBe(400);
    expect((await webhook("checkout.session.completed","evt_live",completed(),true)).statusCode).toBe(400);
    expect((await webhook("checkout.session.completed","evt_other",completed(other))).statusCode).toBe(204);
    expect(await startView()).toMatchObject({status:"pending",testEntitlement:false});
    failSubscriptionLookup=true;
    expect((await webhook("checkout.session.completed","evt_start",completed())).statusCode).toBe(503);
    expect(await startView()).toMatchObject({status:"pending",testEntitlement:false});
    failSubscriptionLookup=false;
    const deliveries=await Promise.all([webhook("checkout.session.completed","evt_start",completed()),webhook("checkout.session.completed","evt_start",completed())]);
    expect(deliveries.map(r=>r.statusCode)).toEqual([204,204]);
    expect(subscriptionReads).toBe(2);
    expect(await startView()).toMatchObject({status:"active",testEntitlement:true,paidThrough:subscription.paidThrough?.toISOString()});
    expect((await api("POST",route()+"/checkout")).statusCode).toBe(409);
    expect((await api("POST",route()+"/portal")).json()).toEqual({url:"https://billing.stripe.com/test"});
    subscription={...subscription,paidThrough:new Date(clock.getTime()+86_400_000*30)};
    expect((await webhook("invoice.paid","evt_renew",invoice)).statusCode).toBe(204);
    expect(await startView()).toMatchObject({testEntitlement:true,paidThrough:subscription.paidThrough?.toISOString()});
    subscription={...subscription,state:"past_due",paidThrough:null};
    await webhook("invoice.payment_failed","evt_due",invoice);
    expect(await startView()).toMatchObject({status:"past_due",testEntitlement:false});
    subscription={...subscription,state:"active",paidThrough:new Date(clock.getTime()+3600_000),cancelAtPeriodEnd:true};
    await webhook("customer.subscription.updated","evt_cancel_at_end",{id:"sub_one",customer:"cus_one"});
    expect(await startView()).toMatchObject({status:"active",cancelAtPeriodEnd:true,testEntitlement:true});
    clock=new Date(clock.getTime()+3600_001);
    expect(await startView()).toMatchObject({testEntitlement:false});
    subscription={...subscription,state:"canceled"};
    await webhook("customer.subscription.deleted","evt_cancel",{id:"sub_one",customer:"cus_one"});
    subscription={...subscription,state:"active",paidThrough:new Date(clock.getTime()+3600_000)};
    await webhook("invoice.paid","evt_late",invoice);
    expect(await startView()).toMatchObject({status:"canceled",testEntitlement:false});
    const count=await pool.query("select count(*)::int as n from workspace_sandbox_billing_events where workspace_id=$1 and event_id=$2",[ws,"evt_start"]);
    expect(count.rows[0]?.n).toBe(1);
  });
});
