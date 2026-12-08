import { ConcurrencyConflictError, DomainValidationError } from "@kairo/domain";
import type { HunterRunRecord } from "@kairo/domain/hunter-run-record";
import type { WeeklyInstagramTopicSelection } from "@kairo/domain/weekly-instagram-topics";
import type { WeeklyInstagramBatch, WeeklyInstagramBatchRepository } from "./weekly-instagram-batch";
import type { WeeklyInstagramCreation } from "./weekly-instagram-creation";

export type BriefScope = { accountId: string; workspaceId: string; brandId: string };
export type BriefInput = { weekOf: string; timeZone: string; channelAccountId: string };
export type BriefStage = "queued" | "researching" | "preparing" | "review-ready" | "needs-attention";
export type WeeklyBrief = BriefScope & BriefInput & {
  id: string; stage: BriefStage; note?: string; createdAt: string; workingSince: string;
};
type BriefLease = WeeklyBrief & { leaseId: string };

export interface WeeklyBriefStore {
  start(scope: BriefScope, input: BriefInput): Promise<WeeklyBrief>;
  read(scope: BriefScope, weekOf: string): Promise<WeeklyBrief | null>;
  resume(scope: BriefScope, weekOf: string): Promise<void>;
  claim(): Promise<BriefLease | null>;
  finish(brief: BriefLease, stage: BriefStage, note?: string): Promise<void>;
}
export type WeeklyResearch = {
  run(scope: BriefScope, runId: string): Promise<void>;
  read(scope: BriefScope, runId: string): Promise<HunterRunRecord | undefined>;
  select(scope: BriefScope, run: HunterRunRecord): Promise<WeeklyInstagramTopicSelection>;
};

export function briefView(brief: WeeklyBrief) {
  return { id: brief.id, weekOf: brief.weekOf, timeZone: brief.timeZone, channelAccountId: brief.channelAccountId,
    stage: brief.stage, note: brief.note };
}

export class WeeklyInstagramBriefs {
  constructor(
    readonly store: WeeklyBriefStore,
    private readonly batches: WeeklyInstagramBatchRepository,
    private readonly creation: Pick<WeeklyInstagramCreation, "prepareItem" | "renderItem" | "progress">,
    private readonly research: WeeklyResearch,
    private readonly now = () => Date.now(),
  ) {}

  async runOnce(): Promise<boolean> {
    const brief = await this.store.claim();
    if (!brief) return false;
    try {
      const plan = await this.ensurePlan(brief);
      if (!plan) return true;
      const progress = await this.creation.progress(brief, brief.weekOf);
      let waiting = false;
      let failed = false;
      for (const item of progress.items) {
        try {
          if (item.state === "media-ready") continue;
          if (item.state === "needs-attention" || item.state === "slides-need-attention") {
            failed = true; continue;
          }
          if (item.state === "planned") await this.creation.prepareItem(brief, brief.weekOf, item.opportunityId, false);
          else if (item.state === "caption-ready" && "contentVersionId" in item && typeof item.contentVersionId === "string") {
            await this.creation.renderItem(brief, brief.weekOf, item.opportunityId, item.contentVersionId);
          } else if (item.state === "caption-ready") { failed = true; continue; }
          waiting = true;
        } catch { failed = true; }
      }
      const timedOut = this.now() - Date.parse(brief.workingSince) > 30 * 60_000;
      if (waiting && !timedOut) await this.store.finish(brief, "preparing");
      else if (failed || timedOut && waiting) await this.store.finish(brief, "needs-attention", "Some items need attention. Open the saved drafts and retry only what failed.");
      else await this.store.finish(brief, "review-ready", plan.items.length < 2 ? "Research supported one item this week." : undefined);
    } catch (error) {
      const note = error instanceof DomainValidationError || error instanceof ConcurrencyConflictError ? error.message :
        "Couldn’t finish preparing this week. Your saved work is still available.";
      await this.store.finish(brief, "needs-attention", note);
    }
    return true;
  }

  private async ensurePlan(brief: BriefLease): Promise<WeeklyInstagramBatch | null> {
    const existing = await this.batches.get(brief.accountId, brief.brandId, brief.weekOf);
    if (existing) {
      if (existing.runId !== brief.id) throw new ConcurrencyConflictError("An existing plan was preserved. Open it instead.");
      return existing;
    }
    // Reserve the run identity with the brief; the shared Hunter command
    // writes its run row before provider work. Never start a second call
    // when an earlier provider outcome may be unknown.
    let recorded = await this.research.read(brief, brief.id);
    if (!recorded) {
      await this.research.run(brief, brief.id);
      recorded = await this.research.read(brief, brief.id);
    }
    if (!recorded || recorded.status !== "succeeded") {
      const ongoing = recorded?.status === "running" &&
        this.now() - Date.parse(recorded.startedAt) < 15 * 60_000;
      await this.store.finish(brief, ongoing ? "researching" : "needs-attention", ongoing ? undefined :
        "Research didn’t finish. Kairo hasn’t substituted older ideas or started a second run.");
      return null;
    }
    const selection = await this.research.select(brief, recorded);
    return this.batches.put(brief.accountId, brief, {
      runId: recorded.runId, weekOf: brief.weekOf, timeZone: brief.timeZone, channelAccountId: brief.channelAccountId,
    }, selection);
  }
}
