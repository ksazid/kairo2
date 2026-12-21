import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import type { BuildBrandBrainRequest } from "@kairo/contracts";
import { KairoService, type KairoRepository } from "@kairo/domain";
import {
  BrandBrainBootstrapService,
  type BrandBrainProposalGenerator,
  type PublicBrandReferenceReader,
} from "@kairo/domain/brand-brain-bootstrap";
import { SanitizingPublicBrandReferenceReader } from "@kairo/domain/brand-brain-sanitizing-reader";
import { placesFallbackFromEnv } from "@kairo/domain/places-fallback";
import type { IdentityVerifier } from "./auth";
import { SourceIntelligenceBrandReferenceReader } from "./source-intelligence";
import { withAgentReachOnboardingResearch } from "./onboarding-agent-reach";

export function registerGuidedBrandBrainRoutes(app: FastifyInstance, options: {
  store: KairoRepository;
  identityVerifier: IdentityVerifier;
  generator?: BrandBrainProposalGenerator;
  referenceReader?: PublicBrandReferenceReader;
}) {
  const core = new KairoService(options.store);
  const service = new BrandBrainBootstrapService(
    options.store,
    options.generator,
    new SanitizingPublicBrandReferenceReader(
      options.referenceReader ?? withAgentReachOnboardingResearch(new SourceIntelligenceBrandReferenceReader()),
    ),
    // Stage 2: blocked-only places fallback, env-gated; without
    // GOOGLE_PLACES_API_KEY this is the mock/shadow provider.
    placesFallbackFromEnv(process.env),
  );

  app.post<{ Params: { brandId: string }; Body: BuildBrandBrainRequest }>(
    "/api/v1/brands/:brandId/brain/bootstrap",
    async (request, reply) => {
      const account = await authenticate(request, reply, core, options.identityVerifier);
      if (!account) return;
      // Safe deployment identity only: never expose the configured API URL or secrets.
      reply.header("x-kairo-runtime", process.env.VERCEL_GIT_COMMIT_SHA?.slice(0, 12) ?? "local");
      return service.build(account.id, request.params.brandId, request.body ?? ({} as BuildBrandBrainRequest));
    },
  );
}

async function authenticate(
  request: FastifyRequest,
  reply: FastifyReply,
  service: KairoService,
  verifier: IdentityVerifier,
) {
  const identity = await verifier.verify(request.headers.authorization);
  if (!identity) {
    await reply.status(401).send({
      type: "about:blank",
      title: "Unauthorized",
      status: 401,
      detail: "Authentication is required",
      code: "unauthorized",
      correlationId: request.id,
    });
    return null;
  }
  return service.establishSession(identity);
}
