import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import { ConcurrencyConflictError, DomainValidationError, KairoService, ResourceNotFoundError, type KairoRepository } from "@kairo/domain";
import type { IdentityVerifier } from "./auth";
import { BillingEventError, verifySandboxBillingEvent } from "./sandbox-billing-event";
import type { SandboxBillingStore } from "./sandbox-billing-store";

export function registerSandboxBilling(app: FastifyInstance, options: {
  coreStore: KairoRepository; identityVerifier: IdentityVerifier; billing: SandboxBillingStore; webhookSecret?: string;
}) {
  const { identityVerifier, billing, webhookSecret } = options;
  const core = new KairoService(options.coreStore);
  const path = "/api/v1/workspaces/:workspaceId/sandbox-billing";
  async function account(q: FastifyRequest,r: FastifyReply) {
    r.header("cache-control","private, no-store");
    const identity = await identityVerifier.verify(q.headers.authorization);
    if (!identity) { await r.code(401).send({detail:"Sign in to see billing."}); return null; }
    return core.establishSession(identity);
  }
  app.get<{Params:{workspaceId:string}}>(path,async(q,r) => {
    const current = await account(q,r);
    if (current) return billing.view(current.id,q.params.workspaceId);
  });
  for (const action of ["checkout","portal"] as const) {
    app.post<{Params:{workspaceId:string}}>(path+"/"+action,async(q,r) => {
      const current = await account(q,r);
      if (!current) return;
      try { return await billing[action](current.id,q.params.workspaceId); }
      catch (err) {
        if (err instanceof ConcurrencyConflictError || err instanceof DomainValidationError || err instanceof ResourceNotFoundError) throw err;
        return r.code(502).send({detail:"The test payment provider could not be reached. Try again without starting another payment."});
      }
    });
  }

  if (!webhookSecret) return;
  // Only this route receives bytes, so normal JSON API parsing stays intact.
  void app.register(async scope => {
    scope.removeContentTypeParser("application/json");
    scope.addContentTypeParser("application/json",{parseAs:"buffer",bodyLimit:256_000},
      (_request,body,done) => done(null,body));
    scope.post<{Body:Buffer}>("/api/v1/sandbox-billing/stripe-events",{bodyLimit:256_000},async (q,r) => {
      r.header("cache-control","no-store");
      try {
        const signature = q.headers["stripe-signature"];
        if (!Buffer.isBuffer(q.body)) return r.code(400).send({detail:"Invalid billing event."});
        const event = verifySandboxBillingEvent(q.body,typeof signature === "string" ? signature : undefined,webhookSecret);
        if (event) await billing.record(event);
        return r.code(204).send();
      } catch (error) {
        if (error instanceof BillingEventError) return r.code(400).send({detail:"Invalid billing event."});
        // Don't log provider payloads, secrets, or checkout links. Stripe can retry.
        q.log.warn({ event:"sandbox_billing_event_deferred" },"Test billing event could not be reconciled.");
        return r.code(503).send({detail:"Test billing update could not be reconciled yet."});
      }
    });
  });
}
