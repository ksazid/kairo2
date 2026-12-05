import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import { KairoService, type KairoRepository } from "@kairo/domain";
import type { IdentityVerifier } from "./auth";
import { type AlertPreferences, WorkspaceControls } from "./workspace-controls";

export function registerWorkspaceControls(app: FastifyInstance, options: { coreStore: KairoRepository; identityVerifier: IdentityVerifier; controls: WorkspaceControls }) {
  const { identityVerifier, controls } = options;
  const core = new KairoService(options.coreStore);
  async function auth(request: FastifyRequest, reply: FastifyReply) {
    // All owner exports and invitation codes are private and noncacheable.
    reply.header("cache-control", "private, no-store");
    const identity = await identityVerifier.verify(request.headers.authorization);
    if (!identity) { await reply.status(401).send({ detail: "Sign in to manage workspace access." }); return null; }
    return { identity, account: await core.establishSession(identity) };
  }

  app.get<{Params:{workspaceId:string}}>("/api/v1/workspaces/:workspaceId/team", async (q,r) => {
    const current = await auth(q,r); if (!current) return;
    return controls.roster(current.account.id,q.params.workspaceId);
  });
  app.post<{Params:{workspaceId:string};Body:{email?:unknown}}>("/api/v1/workspaces/:workspaceId/invitations", async (q,r) => {
    const current = await auth(q,r); if (!current) return;
    return r.status(201).send(await controls.invite(current.account.id,q.params.workspaceId,q.body?.email));
  });
  app.delete<{Params:{workspaceId:string;inviteId:string}}>("/api/v1/workspaces/:workspaceId/invitations/:inviteId", async (q,r) => {
    const current = await auth(q,r); if (!current) return;
    await controls.revokeInvite(current.account.id,q.params.workspaceId,q.params.inviteId);
    return r.status(204).send();
  });
  app.post<{Body:{code?:unknown}}>("/api/v1/workspace-invitations/accept", async (q,r) => {
    const current = await auth(q,r); if (!current) return;
    const verifiedEmail = current.identity.emailVerified === true && current.identity.email ? current.identity.email
      : await identityVerifier.verifiedEmail?.(q.headers.authorization,current.identity);
    return controls.accept(current.account.id,verifiedEmail,q.body?.code);
  });
  app.patch<{Params:{workspaceId:string;memberId:string};Body:{change?:unknown}}>("/api/v1/workspaces/:workspaceId/members/:memberId", async (q,r) => {
    const current = await auth(q,r); if (!current) return;
    await controls.changeAccess(current.account.id,q.params.workspaceId,q.params.memberId,q.body?.change);
    return r.status(204).send();
  });
  app.get<{Params:{workspaceId:string}}>("/api/v1/workspaces/:workspaceId/summary-export", async (q,r) => {
    const current = await auth(q,r); if (!current) return;
    return controls.exportSummary(current.account.id,q.params.workspaceId);
  });
  app.delete<{Params:{workspaceId:string};Body:{confirmation?:unknown}}>("/api/v1/workspaces/:workspaceId/empty", async (q,r) => {
    const current = await auth(q,r); if (!current) return;
    await controls.deleteEmptyWorkspace(current.account.id,q.params.workspaceId,q.body?.confirmation);
    return r.status(204).send();
  });
  app.get("/api/v1/account/alert-preferences", async (q,r) => {
    const current = await auth(q,r); if (!current) return;
    return controls.preferences(current.account.id);
  });
  app.put<{Body:Partial<AlertPreferences>}>("/api/v1/account/alert-preferences", async (q,r) => {
    const current = await auth(q,r); if (!current) return;
    return controls.savePreferences(current.account.id,q.body ?? {});
  });
}
