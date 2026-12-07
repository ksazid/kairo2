import type { FastifyInstance } from "fastify";
import { KairoService, type KairoRepository } from "@kairo/domain";
import type { IdentityVerifier } from "./auth";
import type { HomeLinkAnalyzer } from "./home-link-analysis";

export function registerHomeLinkAnalysisRoutes(app: FastifyInstance, deps: {
  coreStore: KairoRepository;
  identityVerifier: IdentityVerifier;
  analyzer: HomeLinkAnalyzer;
  now?: () => number;
}) {
  const core = new KairoService(deps.coreStore);
  const now = deps.now ?? Date.now;
  const attempts = new Map<string, { started: number; count: number }>();
  let active = 0;
  app.post<{ Params: { brandId: string }; Body: { url?: unknown } }>("/api/v1/brands/:brandId/home-link-analysis", { bodyLimit: 12_000 }, async (request, reply) => {
    reply.header("cache-control", "no-store");
    const identity = await deps.identityVerifier.verify(request.headers.authorization);
    if (!identity) return reply.status(401).send({ detail: "Sign in to analyse a link." });
    const account = await core.establishSession(identity);
    await core.getBrand(account.id, request.params.brandId);
    const current = now();
    const previous = attempts.get(account.id);
    const bucket = previous && current - previous.started < 60_000 ? previous : { started: current, count: 0 };
    if (bucket.count >= 8 || active >= 4) return reply.header("retry-after", "60").status(429).send({ detail: "Link analysis is busy. Wait a minute and try again." });
    if (attempts.size >= 1000 && !attempts.has(account.id)) {
      for (const [id, entry] of attempts) if (current - entry.started >= 60_000) attempts.delete(id);
      if (attempts.size >= 1000) return reply.header("retry-after", "60").status(429).send({ detail: "Link analysis is busy. Wait a minute and try again." });
    }
    bucket.count++;
    attempts.set(account.id, bucket);
    active++;
    try { return await deps.analyzer.analyze(request.body?.url); }
    finally { active--; }
  });
}
