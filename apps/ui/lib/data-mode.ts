export type KairoDataMode = "live" | "preview" | "empty" | "collecting" | "unavailable";

export type DataModeState = {
  mode: KairoDataMode;
  label: string;
  message: string;
  usesSampleData: boolean;
  isLive: boolean;
};

export type InsightCollectionStatus = {
  id?: string;
  publishedPostId?: string;
  assetId?: string;
  versionId?: string;
  publishedUrl?: string;
  window?: string;
  scheduledFor?: string;
  completedAt?: string;
  unavailableReason?: string;
  failureCode?: string;
  retryEligible?: boolean;
  newerAnalyticsAccess?: boolean;
  status: "queued" | "running" | "complete" | "failed" | "unavailable";
  permission?: "required" | "granted" | "unknown";
  freshness?: "fresh" | "delayed" | "not-due" | "due" | "unavailable";
};

export function resolveDiscoveryDataMode(input: {
  authenticated: boolean;
  brandId?: string;
  realItemCount: number;
  hunterReady?: boolean;
  readinessScore?: number;
  latestRunStatus?: "running" | "succeeded" | "failed";
}): DataModeState {
  if (!input.authenticated) return {
    mode: "preview",
    label: "Sample preview",
    message: "These example ideas show how this page works before you connect and prepare a Brand.",
    usesSampleData: true,
    isLive: false,
  };
  if (!input.brandId) return {
    mode: "empty",
    label: "Choose a Brand",
    message: "Select a Brand to see readiness, find ideas, and replace examples with real ideas.",
    usesSampleData: false,
    isLive: false,
  };
  if (input.realItemCount > 0) return {
    mode: "live",
    label: "Ideas for your brand",
    message: "These are saved ideas for this Brand. Check Latest search below to see what the most recent run found.",
    usesSampleData: false,
    isLive: true,
  };

  const score = typeof input.readinessScore === "number" ? ` Brand readiness is ${Math.round(input.readinessScore)}%.` : "";
  if (input.latestRunStatus === "succeeded") return {
    mode: "empty",
    label: "No strong ideas yet",
    message: `The latest search completed without a strong idea.${score} Try a more specific search topic or refresh later.`,
    usesSampleData: false,
    isLive: false,
  };
  if (input.latestRunStatus === "running") return {
    mode: "collecting",
    label: "Kairo is searching · Sample preview",
    message: `Kairo is collecting real ideas now.${score} Sample cards remain visible until strong real results arrive.`,
    usesSampleData: true,
    isLive: false,
  };
  if (input.latestRunStatus === "failed") return {
    mode: "unavailable",
    label: "Search unavailable · Sample preview",
    message: `The latest search did not complete.${score} Sample cards remain visible and are never treated as Brand evidence.`,
    usesSampleData: true,
    isLive: false,
  };
  if (input.hunterReady === false) return {
    mode: "preview",
    label: "Brand not ready · Sample preview",
    message: `Complete the missing Brand context before Kairo searches.${score} These cards are examples only.`,
    usesSampleData: true,
    isLive: false,
  };
  if (input.hunterReady === true) return {
    mode: "preview",
    label: "Ready to search · Sample preview",
    message: `This Brand is ready to find ideas.${score} Choose Find ideas to replace these examples with real ideas.`,
    usesSampleData: true,
    isLive: false,
  };
  return {
    mode: "unavailable",
    label: "Readiness unavailable · Sample preview",
    message: "Kairo could not check this brand’s readiness. These cards are examples only.",
    usesSampleData: true,
    isLive: false,
  };
}

export function resolveInsightsDataMode(input: {
  authenticated: boolean;
  brandId?: string;
  hasLiveMetrics: boolean;
  statuses?: InsightCollectionStatus[];
}): DataModeState {
  if (!input.authenticated) return {
    mode: "preview",
    label: "Insights preview · Sample data",
    message: "This sample dashboard shows what Kairo can surface after publishing and performance collection begin.",
    usesSampleData: true,
    isLive: false,
  };
  if (!input.brandId) return {
    mode: "empty",
    label: "Choose a Brand",
    message: "Select a Brand to inspect performance readiness and future live metrics.",
    usesSampleData: false,
    isLive: false,
  };
  if (input.hasLiveMetrics) return {
    mode: "live",
    label: "Live Brand data",
    message: "Metrics shown here are backed by collected Brand performance data.",
    usesSampleData: false,
    isLive: true,
  };

  const statuses = input.statuses ?? [];
  if (statuses.some((item) => item.permission === "required")) return {
    mode: "unavailable",
    label: "Insights unavailable",
    message: "Instagram has not granted access to these performance metrics. Publishing access is separate. Check the Instagram connection in Settings.",
    usesSampleData: false,
    isLive: false,
  };
  if (statuses.some((item) => item.status === "running" || (item.status === "queued" && item.freshness !== "not-due") || item.freshness === "due" || item.newerAnalyticsAccess)) return {
    mode: "collecting",
    label: "Collecting live metrics",
    message: "Real performance collection is in progress. Kairo shows only your Brand data here — no sample values — until enough normalized evidence is available.",
    usesSampleData: false,
    isLive: false,
  };
  if (statuses.some((item) => item.status === "failed") && !statuses.some((item) => item.status === "complete")) return {
    mode: "unavailable",
    label: "Collection failed",
    message: "An Instagram check failed. Review the collection evidence for the affected post; any later checks keep their scheduled times. No sample data is shown for your Brand.",
    usesSampleData: false,
    isLive: false,
  };
  if (statuses.some((item) => item.status === "complete")) return {
    mode: "preview",
    label: "Metrics collected · Evidence incomplete",
    message: "Kairo has collected provider metrics, but the evidence gate is not complete yet, so no performance values are shown until enough normalized metrics are available.",
    usesSampleData: false,
    isLive: false,
  };
  return {
    mode: "empty",
    label: "No live metrics yet",
    message: "Publish content and connect a supported channel to see live performance data for this Brand. Kairo does not show sample posts for a real Brand.",
    usesSampleData: false,
    isLive: false,
  };
}
