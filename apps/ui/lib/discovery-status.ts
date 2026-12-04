import type { HunterRunDiagnostics, HunterQualityExclusion } from "@kairo/contracts";

export type HunterRunStatus = {
  runId: string;
  trigger: "manual" | "scheduled";
  status: "running" | "succeeded" | "failed";
  startedAt: string;
  completedAt?: string;
  snapshotVersion?: string;
  planVersion?: string;
  diagnostics?: HunterRunDiagnostics;
  evidenceCount: number;
  candidateCount: number;
  opportunityCount: number;
  sourcesScanned?: string[];
  degradedSources?: string[];
  failureCode?: string;
  failureMessage?: string;
};

export type HunterRefreshRun = {
  evidenceCount: number;
  candidateCount: number;
  opportunityCount: number;
  degradedSources?: string[];
  diagnostics?: HunterRunDiagnostics;
};

export function explainHunterResult(run: HunterRefreshRun): string {
  const sourcesUnavailable = Boolean(run.degradedSources?.length);
  switch (run.diagnostics?.stage) {
    case "no-source-plan":
      return "No enabled source matched this Discovery Plan. Review the Brand’s sources and topics before running Hunter again.";
    case "search-empty":
      return sourcesUnavailable
        ? "Source search was incomplete and returned no usable evidence. Check the unavailable sources or retry when they recover."
        : "The searched sources returned no usable evidence. Add a current source, such as a changelog or publication, or broaden one topic and try again.";
    case "judgment-unavailable":
      return "Hunter gathered evidence, but could not score it. Retry once the scoring service is available; there is no need to change your quality settings.";
    case "no-candidates":
      return sourcesUnavailable
        ? "The available evidence did not support a new angle, and some sources were unavailable. Review sources and add a recent reference before retrying."
        : "Hunter reviewed the available evidence but found no supported new angle. Add a recent reference or make a Discovery topic more specific.";
    case "quality-filter": {
      const reasons = run.diagnostics.qualityExclusions ?? {};
      if ((reasons.repeat ?? 0) > 0) return "Hunter filtered repeats of ideas already seen. Check saved opportunities, or add a new source or topic for a different angle.";
      if ((reasons["brand-boundary"] ?? 0) > 0) return "Some signals did not fit this Brand or its exclusions. Review the Discovery topics and Brand boundaries before retrying.";
      return "Candidates did not meet the evidence or Brand-fit bar. Add a recent first-party source or narrow the topic; Kairo will not lower the quality bar.";
    }
    case "ranking-filter":
      return "Some candidates passed the evidence checks but none passed final ranking. Add a more current source or reframe the topic around a useful audience problem.";
    case "record-filter":
      return "Candidates reached final validation, but none became new opportunities. Check existing opportunities and review your topics before retrying.";
    default:
      if (sourcesUnavailable) return "The run had unavailable sources. Check source coverage before retrying.";
      if (run.evidenceCount > 0 && run.candidateCount > 0)
        return "Hunter evaluated candidates but did not save a new opportunity. This run did not record the filtering reasons. Review topics and recent sources.";
      return "This run did not record detailed filtering reasons. Review the Discovery topics and sources before trying again.";
  }
}

export function formatHunterRunTime(value: string | undefined): string | undefined {
  if (!value || !Number.isFinite(Date.parse(value))) return undefined;
  return new Date(value).toISOString().slice(0, 16).replace("T", " ") + " UTC";
}

export const hunterExclusionLabels: Record<HunterQualityExclusion, string> = {
  "missing-evidence": "No matching evidence",
  "brand-boundary": "Outside Brand fit or exclusions",
  repeat: "Repeat",
  "below-quality-floor": "Below evidence or relevance threshold",
  "diversity-or-limit": "Diversity or capacity limit",
};

export function discoveryEmptyState(input: {
  authenticated: boolean;
  brandId?: string;
  latestRun?: HunterRunStatus | null;
}) {
  if (!input.authenticated) return {
    title: "No preview ideas match",
    message: "Clear a filter or try a broader search.",
  };
  if (!input.brandId) return {
    title: "Choose a Brand",
    message: "Select a Brand before running discovery.",
  };
  if (!input.latestRun) return {
    title: "Ready to discover",
    message: "This Brand is eligible for Hunter, but no discovery run has completed yet. Run Refresh discovery to find real opportunities.",
  };
  if (input.latestRun.status === "running") return {
    title: "Discovery is running",
    message: "Hunter is scanning the Brand's approved sources. Refresh this page shortly to see the results.",
  };
  if (input.latestRun.status === "failed") return {
    title: "Last discovery run failed",
    message: "The Brand can still be discovery-ready even when the latest Hunter run fails. Run Refresh discovery to try again.",
  };
  if (input.latestRun.opportunityCount === 0) return {
    title: "No new discoveries found",
    message: `${explainHunterResult(input.latestRun)} Kairo will not fill Discover with demo or weak matches.`,
  };
  return {
    title: "No active discoveries",
    message: "Hunter found opportunities in the latest run, but none are currently available in this view. Run Refresh discovery to look for new ones.",
  };
}

export function discoveryRefreshMessage(run: HunterRefreshRun) {
  if (run.opportunityCount > 0) {
    return `Hunter found ${run.opportunityCount} new ${run.opportunityCount === 1 ? "opportunity" : "opportunities"}.`;
  }
  if (run.degradedSources?.length) {
    const sources = run.degradedSources.map((source) => source.replaceAll("-", " ")).join(", ");
    return `Hunter completed with no strong new opportunities. ${run.degradedSources.length} ${run.degradedSources.length === 1 ? "source was" : "sources were"} unavailable: ${sources}.`;
  }
  return `Hunter completed with no strong new opportunities. ${explainHunterResult(run)}`;
}

