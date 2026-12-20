import { randomUUID } from "node:crypto";
import type { Angle, ResearchDossier } from "@kairo/domain/research";
import { captionTopic, cleanHunterTitle, providerUnavailable } from "./hunter-caption";

/** Deterministic completion for a Hunter suggestion when the research
 * provider is unavailable or cannot find enough relevant sources.
 * PR #361 only fell back at caption generation, after research/angles,
 * so a Hunter draft whose researcher step failed stayed pending/retrying
 * and never reached the caption fallback (Apex proof, 2026-12-20).
 * Truth gate: the dossier carries no evidence and no claims, supported
 * or otherwise. Nothing is invented; the draft is built from the cleaned
 * Hunter title only, with the gap recorded as an unresolved uncertainty. */
export function hunterDevelopmentFallbackEligible(error: unknown): boolean {
  if (providerUnavailable(error)) return true;
  if (!(error instanceof Error)) return false;
  return /insufficient relevant evidence|not sufficiently relevant|did not persist a dossier|output failed schema validation|could not verify a usable claim/i
    .test(error.message);
}

export function deterministicHunterDossier(input: {
  workspaceId: string;
  brandId: string;
  idea: { id: string; title: string };
  createdAt: string;
}): ResearchDossier {
  return {
    id: `hunter-deterministic-${input.idea.id}`,
    workspaceId: input.workspaceId,
    brandId: input.brandId,
    ideaId: input.idea.id,
    summary: `Hunter suggestion "${cleanHunterTitle(input.idea.title)}" developed without provider research. No external evidence or supported claims were verified for this draft.`,
    evidence: [],
    claims: [],
    unresolvedUncertainties: ["External evidence was unavailable when this Hunter draft was created; verify any factual detail before publishing."],
    status: "ready",
    createdAt: input.createdAt,
    runtimeProvenance: { runtime: "deterministic-hunter-development", latencyMs: 0 },
  };
}

export function deterministicHunterAngles(input: {
  workspaceId: string;
  brandId: string;
  idea: { id: string; title: string };
  format: string;
  sector?: string;
}): Angle[] {
  const cleaned = cleanHunterTitle(input.idea.title);
  const garbled = !cleaned || cleaned.split(/\s+/).length > 10 || /^(?:questions?\b.*\bask\b|home\b|welcome\b)/i.test(cleaned) || (cleaned.match(/[:,|]/g) ?? []).length >= 2;
  const title = garbled ? captionTopic({ title: cleaned, sector: input.sector }) : cleaned;
  const primaryFormat = ["image", "carousel", "reel", "video"].includes(input.format) ? input.format : "image";
  const base = {
    workspaceId: input.workspaceId,
    brandId: input.brandId,
    ideaId: input.idea.id,
    audience: "Brand audience",
    effort: "low" as const,
    recommendedChannel: "instagram",
    supportingClaimIds: [] as string[],
    status: "candidate" as const,
    version: 1,
    runtimeProvenance: { runtime: "deterministic-hunter-development", latencyMs: 0 },
  };
  return [
    {
      ...base,
      id: randomUUID(),
      title,
      framing: "Introduce the topic plainly, without unverified detail",
      objective: "Start a useful conversation without unverified claims",
      hookDirection: title,
      expectedValue: "A clean, immediately usable draft from the Hunter suggestion",
      recommendedFormat: primaryFormat,
    },
    {
      ...base,
      id: randomUUID(),
      title: "Questions to ask before you book",
      framing: "Invite questions instead of asserting unverified detail",
      objective: "Invite audience questions on the topic",
      hookDirection: title,
      expectedValue: "A safe alternative angle with no factual claims",
      recommendedFormat: primaryFormat === "carousel" ? "image" : "carousel",
    },
  ];
}
