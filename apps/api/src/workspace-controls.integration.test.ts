import { Pool } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { readdir, readFile } from "node:fs/promises";
import type { ExternalIdentity } from "@kairo/contracts";
import { PgKairoRepository } from "./postgres-store";
import { PgBrandCreator } from "./brand-creator";
import { WorkspaceControls } from "./workspace-controls";
import { registerWorkspaceControls } from "./workspace-controls-routes";
import { buildApp } from "./app";

const connectionString = process.env.TEST_DATABASE_URL;
const isolated = connectionString ? describe : describe.skip;
isolated("workspace access controls (isolated PostgreSQL)", () => {
  const pool = new Pool({ connectionString });
  const core = new PgKairoRepository(pool);
  const controls = new WorkspaceControls(pool);
  const provider = "test-kai17";
  const ownerIdentity = { provider,subject:"owner",email:"owner@example.test",emailVerified:true };
  const invitedIdentity = { provider,subject:"member",email:"member@example.test",emailVerified:true };
  const outsiderIdentity = { provider,subject:"outside",email:"outside@example.test",emailVerified:true };
  const identities: Record<string,ExternalIdentity> = { owner:ownerIdentity, member:invitedIdentity, outsider:outsiderIdentity,
    unverified:{provider,subject:"unverified",email:"member@example.test",emailVerified:false} };
  const identityVerifier = { async verify(header: string | undefined) { return identities[(header ?? "").replace(/^Bearer /,"")] ?? null; } };
  const app = buildApp({ store:core, identityVerifier });
  registerWorkspaceControls(app,{coreStore:core,identityVerifier,controls});
  let workspaceId: string;
  let brandId: string;
  let ownerId: string;
  let memberId: string;
  let outsiderId: string;
  beforeAll(async () => {
    const folder = new URL("../migrations/", import.meta.url);
    const exists = (await pool.query("select to_regclass('workspace_invites') as invites")).rows[0]?.invites;
    if (!exists) for (const file of (await readdir(folder)).filter(f => /^\d{4}_.*\.sql$/.test(f)).sort()) await pool.query(await readFile(new URL(file,folder),"utf8"));
    ownerId = (await core.resolveAccount(ownerIdentity)).id;
    memberId = (await core.resolveAccount(invitedIdentity)).id;
    outsiderId = (await core.resolveAccount(outsiderIdentity)).id;
    const created = await core.createWorkspaceWithBrand(ownerId,{ workspaceName:"Isolated QA Workspace", brandName:"Private QA Brand" });
    workspaceId=created.workspace.id; brandId=created.brand.id;
  });
  afterAll(async () => {await app.close();await pool.end();});

  it("binds a one-use invitation to a verified identity and enforces owner-only mutation", async () => {
    const issue = await app.inject({ method:"POST",url:`/api/v1/workspaces/${workspaceId}/invitations`,headers:{authorization:"Bearer owner"},payload:{email:"MEMBER@example.test"} });
    expect(issue.statusCode).toBe(201);
    expect(issue.headers["cache-control"]).toContain("no-store");
    const {code,id} = issue.json<{code:string;id:string}>();
    expect(code).toMatch(/^[A-Za-z0-9_-]{43}$/);
    const persisted = (await pool.query("select token_hash from workspace_invites where id=$1",[id])).rows[0];
    expect(persisted.token_hash).not.toBe(code);
    expect(JSON.stringify(await controls.roster(ownerId,workspaceId))).not.toContain(code);
    const accept = (actor:string) => app.inject({ method:"POST",url:"/api/v1/workspace-invitations/accept",headers:{authorization:`Bearer ${actor}`},payload:{code} });
    expect((await accept("unverified")).statusCode).toBe(400);
    expect((await accept("outsider")).statusCode).toBe(404);
    const sustained = await Promise.all([accept("member"),accept("member")]);
    expect(sustained.map(response=>response.statusCode).sort()).toEqual([200,404]);
    expect(sustained.find(r=>r.statusCode===200)?.json()).toEqual({workspaceId,brandId});
    expect(await core.getBrandForAccount(memberId,brandId)).toMatchObject({id:brandId});
    expect(await controls.roster(memberId,workspaceId)).toMatchObject({role:"member",members:[{accountId:memberId}],invitations:[]});
    await expect(controls.invite(memberId,workspaceId,"another@example.test")).rejects.toThrow("owner access");
    await expect(controls.roster(outsiderId,workspaceId)).rejects.toThrow("Workspace not found");
    await expect(controls.exportSummary(outsiderId,workspaceId)).rejects.toThrow("owner access");
    await expect(core.deleteBrand(memberId,brandId)).rejects.toThrow("owner access");
    await expect(new PgBrandCreator(pool).createBrand(memberId,workspaceId,{brandName:"Another Brand"})).rejects.toThrow("owner access");
  });

  it("revokes unused codes, changes roles, and prevents a concurrent last-owner removal", async () => {
    const extra = await controls.invite(ownerId,workspaceId,"outside@example.test");
    await controls.revokeInvite(ownerId,workspaceId,extra.id);
    await expect(controls.accept(outsiderId,"outside@example.test",extra.code)).rejects.toThrow("invalid or expired");
    const expiring = await controls.invite(ownerId,workspaceId,"outside@example.test");
    await pool.query("update workspace_invites set created_at=now()-interval '4 days',expires_at=now()-interval '1 day' where id=$1",[expiring.id]);
    await expect(controls.accept(outsiderId,"outside@example.test",expiring.code)).rejects.toThrow("invalid or expired");
    await expect(controls.changeAccess(ownerId,workspaceId,ownerId,"member")).rejects.toThrow("at least one");
    await controls.changeAccess(ownerId,workspaceId,memberId,"owner");
    const race = await Promise.allSettled([
      controls.changeAccess(ownerId,workspaceId,ownerId,"member"),
      controls.changeAccess(memberId,workspaceId,memberId,"member"),
    ]);
    expect(race.filter(row=>row.status==="fulfilled")).toHaveLength(1);
    const owner = (await pool.query("select account_id from workspace_memberships where workspace_id=$1 and active and role='owner'",[workspaceId])).rows;
    expect(owner).toHaveLength(1);
    const remaining = owner[0].account_id as string;
    const removed = remaining === ownerId ? memberId : ownerId;
    await controls.changeAccess(remaining,workspaceId,removed,"remove");
    expect(await core.getBrandForAccount(removed,brandId)).toBeNull();
    ownerId = remaining;
  });

  it("exports only scoped summary data, saves personal alerts, and deletes only verified empty workspaces", async () => {
    const result = await controls.exportSummary(ownerId,workspaceId);
    expect(result).toMatchObject({exportType:"workspace-summary",brands:[{id:brandId,name:"Private QA Brand"}],activeMembershipCounts:{owners:1,members:0}});
    expect(JSON.stringify(result)).not.toContain("example.test");
    await expect(controls.deleteEmptyWorkspace(ownerId,workspaceId,"Wrong")).rejects.toThrow("exact workspace name");
    await expect(controls.deleteEmptyWorkspace(ownerId,workspaceId,"Isolated QA Workspace")).rejects.toThrow("Only an empty workspace");
    const preferences = { approvalRequired:false,publishingFailed:true,connectionRequired:false };
    expect(await controls.savePreferences(ownerId,preferences)).toEqual(preferences);
    expect(await controls.preferences(outsiderId)).toEqual({ approvalRequired:true,publishingFailed:true,connectionRequired:true });
    const isolatedId = "kai17-empty-test";
    await pool.query("insert into workspaces(id,name) values($1,'Empty QA')",[isolatedId]);
    await pool.query("insert into workspace_memberships(workspace_id,account_id,role,active) values($1,$2,'owner',true)",[isolatedId,ownerId]);
    await controls.deleteEmptyWorkspace(ownerId,isolatedId,"Empty QA");
    expect((await pool.query("select 1 from workspaces where id=$1",[isolatedId])).rowCount).toBe(0);
  });
});
