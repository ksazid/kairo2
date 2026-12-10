import type { AgentRuntimePort } from "@kairo/agent-contracts";
import type { CriticEvaluationPort } from "@kairo/domain/review-service";
import { CriticOrchestrator } from "@kairo/worker/reviewer";

export const CAROUSEL_CRITIC_RUBRIC = ["truth-consistency","brand-fit","audience-fit","clarity","usefulness","originality","hook-quality","structure","cta","channel-fit"] as const;
const INSTAGRAM_CAPTION_RUBRIC = ["truth-consistency", "brand-fit", "audience-fit", "clarity", "usefulness", "channel-fit"] as const;

export class CriticEvaluationAdapter implements CriticEvaluationPort {
  private readonly critic: CriticOrchestrator;
  constructor(runtime: AgentRuntimePort) { this.critic = new CriticOrchestrator(runtime); }

  async evaluate(input: Parameters<CriticEvaluationPort["evaluate"]>[0]) {
    const format = input.presentation?.channel === "instagram" ? input.presentation.format.trim().toLowerCase() : "";
    const rubric = !input.carousel && ["image", "post", "static", "reel"].includes(format)
      ? INSTAGRAM_CAPTION_RUBRIC : CAROUSEL_CRITIC_RUBRIC;
    const result = await this.critic.run({
      workspaceId: input.workspaceId,
      brandId: input.brandId,
      brandContextVersion: input.brandContextVersion,
      version: { id: input.versionId, content: input.content, supportingClaimIds: input.supportingClaims.map(x => x.id) },
      claims: input.supportingClaims,
      editorial: input.editorial,
      carousel: input.carousel,
      presentation: input.presentation,
      rubric: [...rubric],
    });
    return { passed: result.passed, score: result.score, findings: result.findings };
  }
}
