import type { AgentRuntimePort } from "@kairo/agent-contracts";
import { buildReviewEvidence, criticRubric } from "@kairo/domain/content-quality";
import type { CriticEvaluationPort } from "@kairo/domain/review-service";
import { CriticOrchestrator } from "@kairo/worker/reviewer";

/** Fixed criteria for the externally verified carousel critic registration. */
export const CAROUSEL_CRITIC_RUBRIC = ["truth-consistency","brand-fit","audience-fit","clarity","usefulness","originality","hook-quality","structure","cta","channel-fit"] as const;

export class CriticEvaluationAdapter implements CriticEvaluationPort {
  private readonly critic: CriticOrchestrator;
  constructor(runtime: AgentRuntimePort) { this.critic = new CriticOrchestrator(runtime); }

  async evaluate(input: Parameters<CriticEvaluationPort["evaluate"]>[0]) {
    const evidence = input.evidence ?? buildReviewEvidence([], {
      audience: input.presentation?.audience,
    });
    const rubric = criticRubric({
      channel: input.presentation?.channel ?? "manual",
      format: input.presentation?.format ?? (input.carousel ? "carousel" : "text"),
      carousel: Boolean(input.carousel),
      evidence,
    });
    const result = await this.critic.run({
      workspaceId: input.workspaceId,
      brandId: input.brandId,
      brandContextVersion: input.brandContextVersion,
      version: { id: input.versionId, content: input.content, supportingClaimIds: input.supportingClaims.map(x => x.id) },
      claims: input.supportingClaims,
      editorial: input.editorial,
      carousel: input.carousel,
      presentation: input.presentation,
      evidence,
      rubric,
    });
    return { passed: result.passed, score: result.score, findings: result.findings };
  }
}
