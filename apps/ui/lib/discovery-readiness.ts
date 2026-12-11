import type { BrandBrainActivationInput } from "./brand-brain-view-model";

type ActivationReadiness = Pick<BrandBrainActivationInput, "hunterReady" | "status" | "sectorClassification" | "readiness">;
export type DiscoveryReadiness = {
  state: "preview" | "no-brand" | "unavailable" | "ready" | "needs-review" | "needs-enrichment";
  label: string;
  detail: string;
  canRun: boolean;
  needsSector?: boolean;
  action?: { href: string; label: string; reload?: boolean };
};

const gapNames: Record<string, string> = {
  business: "what your brand does", offerings: "products or services",
  audience: "audience", positioning: "positioning", topics: "content topics",
  boundaries: "content boundaries", geography: "location", sector: "brand sector",
};

export function describeDiscoveryReadiness(input: {
  authenticated: boolean;
  brandId?: string;
  activation?: ActivationReadiness;
  pathname: "/" | "/brand" | "/discover" | "/settings";
}): DiscoveryReadiness {
  const { authenticated, brandId, activation, pathname } = input;
  if (!authenticated) return {
    state: "preview", label: "Preview mode", detail: "Sign in to check Readiness for your brand.", canRun: false,
  };
  if (!brandId) return {
    state: "no-brand", label: "Choose a Brand", detail: "Select a brand to check whether Kairo can find ideas.", canRun: false,
  };
  const query = `?brand=${encodeURIComponent(brandId)}`;
  if (!activation || typeof activation.hunterReady !== "boolean" || !Array.isArray(activation.readiness?.gaps)) return {
    state: "unavailable", label: "Readiness unavailable", detail: "Kairo could not check this brand’s readiness. Try again before finding ideas.",
    canRun: false, action: { href: `${pathname}${query}`, label: "Try again", reload: true },
  };
  if (activation.hunterReady) return {
    state: "ready", label: "Ready to find ideas", detail: "This brand has the context Kairo needs. Kairo can find ideas now.", canRun: true,
  };
  const needsReview = activation.status === "needs-review";
  const sector = activation.sectorClassification;
  const gaps = activation.readiness.gaps.flatMap((gap) => {
    const name = Object.hasOwn(gapNames, gap) ? gapNames[gap] : undefined;
    return name ? [name] : [];
  });
  const needsSector = Boolean(sector && sector.status !== "ready");
  const detail = needsSector && sector ? sector.reason
    : gaps.length ? `Add or confirm ${new Intl.ListFormat("en").format(gaps)} before finding ideas.`
    : "Confirm the outstanding brand detail fields before finding ideas.";
  return {
    state: needsReview ? "needs-review" : "needs-enrichment",
    label: needsReview ? "Brand context needs review" : "Brand setup incomplete",
    detail, canRun: false, needsSector, action: needsSector
      ? { href: `/brand${query}&section=dna&review=sector`, label: "Confirm your sector" }
      : { href: `/brand${query}&section=dna#brand-brain`, label: "Review brand details" },
  };
}
