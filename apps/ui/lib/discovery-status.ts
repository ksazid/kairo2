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
      return "No enabled source matched this search plan. Review the Brand’s sources and topics before searching again.";
    case "search-empty":
      return sourcesUnavailable
        ? "Source search was incomplete and returned no usable evidence. Check the unavailable sources or retry when they recover."
        : "The searched sources returned no usable evidence. Add a current source, such as a changelog or publication, or broaden one topic and try again.";
    case "judgment-unavailable":
      return "Kairo gathered evidence, but could not score it. Retry once the scoring service is available; there is no need to change your quality settings.";
    case "no-candidates":
      return sourcesUnavailable
        ? "The available evidence did not support a new angle, and some sources were unavailable. Review sources and add a recent reference before retrying."
        : "Kairo reviewed the available evidence but found no supported new angle. Add a recent reference or make a search topic more specific.";
    case "quality-filter": {
      const reasons = run.diagnostics.qualityExclusions ?? {};
      if ((reasons.repeat ?? 0) > 0) return "Kairo filtered repeats of ideas already seen. Check saved ideas, or add a new source or topic for a different angle.";
      if ((reasons["brand-boundary"] ?? 0) > 0) return "Some signals did not fit this Brand or its exclusions. Review the search topics and Brand boundaries before retrying.";
      return "Candidates did not meet the evidence or Brand-fit bar. Add a recent first-party source or narrow the topic; Kairo will not lower the quality bar.";
    }
    case "ranking-filter":
      return "Some candidates passed the evidence checks but none passed final ranking. Add a more current source or reframe the topic around a useful audience problem.";
    case "record-filter":
      return "Candidates reached final validation, but none became new ideas. Check existing ideas and review your topics before retrying.";
    default:
      if (sourcesUnavailable) return "The run had unavailable sources. Check source coverage before retrying.";
      if (run.evidenceCount > 0 && run.candidateCount > 0)
        return "Kairo evaluated candidates but did not save a new idea. This run did not record the filtering reasons. Review topics and recent sources.";
      return "This run did not record detailed filtering reasons. Review the search topics and sources before trying again.";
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
    message: "Select a Brand before finding ideas.",
  };
  if (!input.latestRun) return {
    title: "Ready to find ideas",
    message: "This Brand is ready to find ideas, but no search has completed yet. Choose Find new ideas to find real ideas.",
  };
  if (input.latestRun.status === "running") return {
    title: "Kairo is searching",
    message: "Kairo is scanning the Brand's approved sources. Refresh this page shortly to see the results.",
  };
  if (input.latestRun.status === "failed") return {
    title: "Last search failed",
    message: "The Brand can still be ready even when the latest search fails. Choose Find new ideas to try again.",
  };
  if (input.latestRun.opportunityCount === 0) return {
    title: "No new ideas found",
    message: `${explainHunterResult(input.latestRun)} Kairo will not fill this page with demo or weak matches.`,
  };
  return {
    title: "No active ideas",
    message: "Kairo found ideas in the latest run, but none are currently available in this view. Choose Find new ideas to look for new ones.",
  };
}

export function discoveryRefreshMessage(run: HunterRefreshRun) {
  if (run.opportunityCount > 0) {
    return `Kairo found ${run.opportunityCount} new ${run.opportunityCount === 1 ? "idea" : "ideas"}.`;
  }
  if (run.degradedSources?.length) {
    const sources = run.degradedSources.map((source) => source.replaceAll("-", " ")).join(", ");
    return `Search finished with no strong new ideas. ${run.degradedSources.length} ${run.degradedSources.length === 1 ? "source was" : "sources were"} unavailable: ${sources}.`;
  }
  return `Search finished with no strong new ideas. ${explainHunterResult(run)}`;
}

