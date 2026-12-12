import type { EditorialDraftScope } from "@kairo/contracts";
import { editorialComplianceFindings } from "@kairo/domain/editorial-compliance";
import { normalizePublishableCopy } from "@kairo/domain/publishable-copy";
import { randomUUID } from "node:crypto";
import { prepareAgentInvocation, type AgentRuntimePort } from "@kairo/agent-contracts";
import { appendContentVersion, type ContentAction, type ContentAsset, type ContentVersion } from "@kairo/domain/campaign";
import { resolveChannelContentProfile, validateChannelContent } from "./content-channel-adapters";
import { boundedBrandContext } from "@kairo/domain/content-quality";
import { generationGroundingPack } from "@kairo/domain/brand-grounding";
import { marketingPromptGuidance } from "@kairo/domain/marketing-frameworks";

export interface DrafterOutput {
  content: string;
  supportingClaimIds: string[];
}

export interface DrafterInput {
  workspaceId: string;
  brandId: string;
  brandContextVersion: string;
  campaign: { id: string; name: string; objective: string };
  asset: ContentAsset;
  parent: ContentVersion;
  action: Exclude<ContentAction, "manual-edit">;
  section?: string;
  editorial?: EditorialDraftScope;
  claims: Array<{ id: string; text: string; classification: string; verificationState: string }>;
  brandBrain?: Array<{ fieldKey: string; value: string; state: string }>;
}

export class DrafterOrchestrator {
  constructor(private readonly runtime: AgentRuntimePort) {}

  async run(input: DrafterInput): Promise<ContentVersion> {
    if (
      input.asset.workspaceId !== input.workspaceId ||
      input.asset.brandId !== input.brandId ||
      input.parent.assetId !== input.asset.id
    ) {
      throw new Error("Content scope mismatch");
    }

    const selected = new Set(input.asset.supportingClaimIds);
    const eligibleClaims = input.claims.filter(claim => selected.has(claim.id) && (claim.classification !== "fact" || claim.verificationState === "supported"));
    if (input.asset.supportingClaimIds.some(id => !eligibleClaims.some(claim => claim.id === id))) throw new Error("Selected draft Claims are missing or unsupported; research must be corrected before drafting");

    const claims = eligibleClaims.filter((claim) => editorialComplianceFindings(input.editorial, claim.text).length === 0);
    const channelProfile = resolveChannelContentProfile(input.asset.channel, input.asset.format);
    const brandContext = boundedBrandContext(input.brandBrain);
    const grounding = generationGroundingPack(input.brandBrain ?? []);
    const request = prepareAgentInvocation({
      role: "drafter",
      scope: { visibility: "brand-private", workspaceId: input.workspaceId, brandId: input.brandId },
      approvedContextVersion: input.brandContextVersion,
      capabilities: [],
      task: {
        instruction:
          "Produce only the requested bounded draft revision. Use only the supplied supported selected Claims. Every factual sentence and product specification must be supported by those Claims; omit unsupported specifics and training advice. For equipment measurements, do not infer factory, optional, low, or adjustable configurations from a list of values, and do not invent how to identify what is fitted. Give the reported values as written and, when needed, ask the dealer to confirm what is fitted. Treat general marketing or platform research as context, never as proof of this Brand's product performance, customers, or outcomes unless a selected Claim explicitly links that evidence to this Brand and claim. Do not invent discounts, offers, endorsements, demographics, product benefits, test results, first-person experience, policies, tools, or approval state; include them only when directly supported by selected Claims or supplied Brand context. Preserve the supplied audience, objective and CTA. When an editorial brief is supplied, use its theme as the series lens and make the draft solve the stated reader task. Open with the concrete decision or problem, give useful specifics within the evidence, and end with the supplied next action. Name the series only if it helps the reader. Treat structured editorial restrictions and the author’s direction as hard boundaries even when stored Claims contain excluded release details. A how-to brief is not a news recap. When omitDates is true, omit calendar dates, clock times, durations (such as “2 minutes”), and relative timing (such as “next sync”); use an untimed action instead. Do not copy a source or sample as a fact; start any invented scenarios with “Illustrative example:” and never use them as evidence. Never turn editorial directions or a source URL into factual evidence, and avoid generic hooks or duplicating the CTA. Approved examples, when supplied, show voice and rhythm only: imitate their style, never copy their facts, offers or wording. List in supportingClaimIds every supplied Claim the draft actually relies on, and no others; if no supplied Claim supports a factual specific, number or superlative, omit it rather than inventing support. When brandGrounding lines are supplied, follow each line instruction: write in the confirmed language/dialect, use signature phrases naturally, honour never-say words, and state only confirmed offers/prices/places. Lines marked unconfirmed are context only, never facts. Return a plain-text publishable caption in content, with no Markdown or inline claim IDs; keep citation IDs only in supportingClaimIds. Obey the supplied channelProfile requirements. " + marketingPromptGuidance(input.asset.format),
        context: {
          campaign: input.campaign,
          asset: {
            channel: input.asset.channel,
            format: input.asset.format,
            audience: input.asset.audience,
            topic: input.asset.topic,
            hookType: input.asset.hookType,
            cta: input.asset.cta,
          },
          channelProfile,
          ...(input.editorial ? { editorial: input.editorial } : {}),
          ...(input.editorial && input.action === "initial-draft" ? {} :
            { parent: { content: input.parent.content, supportingClaimIds: input.parent.supportingClaimIds } }),
          action: input.action,
          ...(input.section ? { section: input.section } : {}),
          claims,
          ...(brandContext.fields.length ? { brandBrain: brandContext.fields } : {}),
          ...(brandContext.approvedExamples.length ? { approvedExamples: brandContext.approvedExamples } : {}),
          ...(grounding.lines.length ? { brandGrounding: grounding.lines } : {}),
        },
      },
      outputSchema: { name: "content-draft", version: "1" },
      budget: { maxOutputTokens: 3000, maxToolCalls: 0, maxCostUsd: 0.15, timeoutMs: 45000 },
    });

    const result = await this.runtime.invoke<DrafterOutput>(request);
    if (!valid(result.output)) throw new Error("Drafter output failed schema validation");

    const known = new Set(claims.map((claim) => claim.id));
    const inlineIds = [...result.output.content.matchAll(/(?:【|\[)([^\]】\n]+:claim-[^\]】\n]+)(?:】|\])/g)].map(match => match[1]!);
    if (inlineIds.some(id => !known.has(id))) throw new Error("Drafter references an unknown inline Claim");
    const content = normalizePublishableCopy(result.output.content);
    if (result.output.supportingClaimIds.some((id) => !known.has(id))) {
      throw new Error("Drafter references an unknown Claim");
    }

    const violations = editorialComplianceFindings(input.editorial, content);
    if (violations.length) throw new Error(violations[0]!.message);
    validateChannelContent(channelProfile, content);

    return appendContentVersion({
      id: randomUUID(),
      asset: input.asset,
      parent: input.parent,
      expectedVersion: input.asset.currentVersion,
      content,
      supportingClaimIds: [...new Set(result.output.supportingClaimIds)],
      actor: "ai",
      action: input.action,
      createdAt: new Date().toISOString(),
      provenance: {
        runtime: result.metadata.runtime,
        ...(result.metadata.provider ? { provider: result.metadata.provider } : {}),
        ...(result.metadata.model ? { model: result.metadata.model } : {}),
        ...(result.metadata.inputTokens !== undefined ? { inputTokens: result.metadata.inputTokens } : {}),
        ...(result.metadata.outputTokens !== undefined ? { outputTokens: result.metadata.outputTokens } : {}),
        ...(result.metadata.costUsd !== undefined ? { costUsd: result.metadata.costUsd } : {}),
        latencyMs: result.metadata.latencyMs,
      },
    });
  }
}

function valid(value: unknown): value is DrafterOutput {
  return (
    !!value &&
    typeof value === "object" &&
    typeof (value as DrafterOutput).content === "string" &&
    (value as DrafterOutput).content.trim().length > 0 &&
    Array.isArray((value as DrafterOutput).supportingClaimIds) &&
    (value as DrafterOutput).supportingClaimIds.every((id) => typeof id === "string" && id.length > 0)
  );
}
