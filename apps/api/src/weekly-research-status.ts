import type { HunterRunRecord } from "@kairo/domain/hunter-run-record";
import { DEFAULT_SOURCE_REGISTRY } from "@kairo/domain/source-registry";

// Do not expose raw provider errors, queries, arbitrary source values or run account IDs.
const knownSources = new Set<string>(["website", "exa", ...DEFAULT_SOURCE_REGISTRY.map(source => source.key)]);

export function readWeeklyResearchStatus(run: HunterRunRecord) {
  function summarize(values: string[]) {
    const ids = [...new Set(values.map(value => value.trim()).filter(Boolean))];
    const sources = ids.filter(value => knownSources.has(value)).sort();
    return { sources, otherCount: ids.length - sources.length, total: ids.length };
  }
  return {
    status: run.status,
    sourcesChecked: summarize(run.sourcesScanned),
    sourcesUnavailable: summarize(run.degradedSources),
    // A recorded research run doesn't account for every downstream provider.
    cost: { status: "unverified" as const },
  };
}
