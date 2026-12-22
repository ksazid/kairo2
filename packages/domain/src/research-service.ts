import { randomUUID } from "node:crypto";
import type { Angle, Idea, ResearchDossier } from "./research";
import { createIdea } from "./research";
import { DomainValidationError } from "./index";

export interface IdeaBundle {
  idea: Idea;
  research: ResearchDossier | null;
  angles: Angle[];
}

export interface ResearchRepository {
  createIdea(accountId: string, idea: Idea): Promise<Idea>;
  listIdeas(accountId: string, brandId: string): Promise<Idea[]>;
  getIdeaBundle(accountId: string, brandId: string, ideaId: string): Promise<IdeaBundle | null>;
  selectAngle(accountId: string, brandId: string, ideaId: string, angleId: string, expectedVersion: number): Promise<Angle[]>;
  editAngleFraming(accountId: string, brandId: string, ideaId: string, angleId: string, framing: string, expectedVersion: number): Promise<Angle>;
  /** Optional persistence for deterministic Hunter development fallback. */
  saveResearchDossier?(accountId: string, dossier: ResearchDossier): Promise<unknown>;
  saveCandidateAngles?(accountId: string, angles: readonly Angle[]): Promise<unknown>;
}

export interface CreateUserIdeaInput { title: string; premise: string }

export class ResearchService {
  constructor(private readonly repository: ResearchRepository, private readonly now: () => Date = () => new Date()) {}

  createUserIdea(accountId: string, workspaceId: string, brandId: string, input: CreateUserIdeaInput): Promise<Idea> {
    return this.repository.createIdea(accountId, createIdea({
      id: randomUUID(), workspaceId, brandId, title: input.title, premise: input.premise,
      source: { type: "user" }, createdAt: this.now().toISOString(),
    }));
  }

  listIdeas(accountId: string, brandId: string): Promise<Idea[]> { return this.repository.listIdeas(accountId, brandId); }
  async getIdea(accountId: string, brandId: string, ideaId: string): Promise<IdeaBundle | null> {
    const bundle = await this.repository.getIdeaBundle(accountId, brandId, ideaId);
    if (!bundle) return null;
    // Cross-brand gate (fresh f069237): a bundle whose idea,
    // dossier/claims or angles belong to another brand is foreign
    // as a whole — never partially pooled into this brand's drafts.
    // OLD PATH DISABLED 2026-12-22: bundle returned unchecked.
    if (bundle.idea.brandId !== brandId) return null;
    if (bundle.research && bundle.research.brandId !== brandId) return null;
    if (bundle.research?.claims.some((claim) => claim.brandId && claim.brandId !== brandId)) return null;
    if (bundle.angles.some((angle) => angle.brandId !== brandId)) return null;
    return bundle;
  }
  selectAngle(accountId: string, brandId: string, ideaId: string, angleId: string, expectedVersion: number): Promise<Angle[]> {
    if (!Number.isInteger(expectedVersion) || expectedVersion < 1) throw new DomainValidationError("expectedVersion must be a positive integer");
    return this.repository.selectAngle(accountId, brandId, ideaId, angleId, expectedVersion);
  }

  editAngleFraming(accountId: string, brandId: string, ideaId: string, angleId: string, framing: string, expectedVersion: number): Promise<Angle> {
    if (!Number.isInteger(expectedVersion) || expectedVersion < 1) throw new DomainValidationError("expectedVersion must be a positive integer");
    const normalized = typeof framing === "string" ? framing.trim() : "";
    if (!normalized) throw new DomainValidationError("framing is required");
    if (normalized.length > 2_000) throw new DomainValidationError("framing is too long");
    return this.repository.editAngleFraming(accountId, brandId, ideaId, angleId, normalized, expectedVersion);
  }
}
