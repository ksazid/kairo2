import { ResourceNotFoundError } from "@kairo/domain";
import type { HunterClosedLoopStore } from "./batch7-closed-loop-store";
import type { SimpleCreationService } from "./simple-creation";
import type { WeeklyInstagramBatch, WeeklyInstagramBatchItem } from "./weekly-instagram-batch";

type CreationPort = Pick<SimpleCreationService, "start" | "getByRequestId" | "retryWeeklyInstagram">;
type Job = Awaited<ReturnType<CreationPort["getByRequestId"]>>;
type Scope = { accountId: string; workspaceId: string; brandId: string };

export class WeeklyInstagramCreation {
  constructor(
    private readonly batches: { getOwned(accountId: string, brandId: string, weekOf: string): Promise<WeeklyInstagramBatch | null> },
    private readonly opportunities: Pick<HunterClosedLoopStore, "developOpportunity">,
    private readonly creation: CreationPort,
    private readonly trigger: () => void = () => {},
  ) {}

  async progress(scope: Scope, weekOf: string) {
    const batch = await this.getBatch(scope, weekOf);
    return { ...batch, items: await Promise.all(batch.items.map(async item => view(item, await this.lookup(scope, item)))) };
  }

  async prepareItem(scope: Scope, weekOf: string, opportunityId: string, retry: boolean) {
    const batch = await this.getBatch(scope, weekOf);
    const item = batch.items.find(candidate => candidate.opportunityId === opportunityId);
    if (!item) throw new ResourceNotFoundError("Weekly Instagram item not found");
    let existing = await this.lookup(scope, item);
    if (existing) {
      if (retry && existing.status === "needs-attention" && existing.canRetry) {
        existing = await this.creation.retryWeeklyInstagram(scope.accountId, scope.brandId, existing.id);
        this.trigger();
      }
      return view(item, existing);
    }
    if (retry) return view(item, null);
    // The existing operation locks the Opportunity row and returns the same
    // Idea after restarts, including a failure between development and enqueue.
    const { ideaId } = await this.opportunities.developOpportunity(scope.accountId, scope.brandId, item.opportunityId);
    await this.creation.start(scope.accountId, scope.workspaceId, scope.brandId, {
      requestId: item.creationRequestId, contentPreference: "carousel",
      goal: `Prepare a private Instagram carousel: ${item.title}`.slice(0, 500),
      ideaId,
    }, "weekly-instagram");
    this.trigger();
    return view(item, await this.lookup(scope, item));
  }

  private async getBatch(scope: Scope, weekOf: string) {
    const batch = await this.batches.getOwned(scope.accountId, scope.brandId, weekOf);
    if (!batch) throw new ResourceNotFoundError("Weekly Instagram plan not found");
    return batch;
  }

  private async lookup(scope: Scope, item: WeeklyInstagramBatchItem): Promise<Job | null> {
    try {
      return await this.creation.getByRequestId(scope.accountId, scope.workspaceId, scope.brandId, item.creationRequestId);
    } catch (error) {
      if (error instanceof ResourceNotFoundError) return null;
      throw error;
    }
  }
}

function view(item: WeeklyInstagramBatchItem, job: Job | null) {
  const state = !job ? "planned" :
    job.status === "needs-attention" ? "needs-attention" :
    job.status === "ready" && job.campaignId && job.assetId ? "caption-ready" :
    job.status === "ready" ? "needs-attention" : "preparing-caption";
  return {
    ...item, state, canRetry: job?.status === "needs-attention" && job.canRetry === true,
    ...(job?.campaignId && job.assetId ? { campaignId: job.campaignId, assetId: job.assetId } : {}),
  };
}
