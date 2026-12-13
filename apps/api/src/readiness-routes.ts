import type { FastifyInstance, FastifyReply } from "fastify";

const gitSha = /^[0-9a-f]{40}$/i;

export interface ReadinessRouteOptions {
  releaseSha: string;
  runtime?: { render?: string; gitCommit?: string };
  check: () => Promise<void>;
}

export function registerReadinessRoutes(app: FastifyInstance, options: ReadinessRouteOptions): void {
  if (!gitSha.test(options.releaseSha)) throw new Error("KAIRO_RELEASE_SHA must be a 40-character Git SHA");
  const deployedCommit = options.runtime?.gitCommit?.trim();
  const actualReleaseSha = options.runtime?.render === "true"
    ? (deployedCommit && gitSha.test(deployedCommit) ? deployedCommit.toLowerCase() : undefined)
    : options.releaseSha;

  app.get("/health/live", async () => ({ status: "ok" }));
  app.get("/health/ready", async (_request, reply) => ready(reply, options.check));
  // A stale startup authorization SHA is not evidence of the active Render build.
  app.get("/version", async (_request, reply) => actualReleaseSha
    ? { releaseSha: actualReleaseSha }
    : reply.status(503).send({ status: "version-unavailable" }));
}

async function ready(reply: FastifyReply, check: () => Promise<void>) {
  try {
    await check();
    return { status: "ready" };
  } catch {
    return reply.status(503).send({ status: "not-ready" });
  }
}
