import type { BrandBrainActivationInput } from "./brand-brain-view-model";

type ActivationReadiness = Pick<BrandBrainActivationInput, "hunterReady" | "status" | "sectorClassification" | "readiness"> & Partial<Pick<BrandBrainActivationInput, "weakFields">>;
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
  pathname: string;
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
  // Exactly-3-tap gate: only sector/audience/offer may be named as
  // blockers. Positioning/topics/boundaries are ask-later, never gates.
  const gaps = activation.readiness.gaps.filter((gap) => ["sector", "audience", "offerings"].includes(gap)).flatMap((gap) => {
    const name = Object.hasOwn(gapNames, gap) ? gapNames[gap] : undefined;
    return name ? [name] : [];
  });
  const needsSector = Boolean(sector && sector.status !== "ready");
  // Needs-review (no gaps, weak groups): name the exact groups still to
  // confirm — after Yes on audience/offer it must not read as if those
  // confirmations did nothing (Mdina Glass).
  const fieldGroups: Record<string, string> = {
    "identity.description": "what your brand does", "identity.category": "what your brand does",
    "identity.products-services": "products or services", "identity.offers": "products or services",
    "audience.primary": "audience", "identity.sector": "brand sector",
    "identity.sector-pack-id": "brand sector",
  };
  const reviewNames = [...new Set((activation.weakFields ?? []).flatMap((f) => fieldGroups[f] ? [fieldGroups[f]!] : []))];
  const detail = needsSector && sector ? sector.reason
    : gaps.length ? `Add or confirm ${new Intl.ListFormat("en").format(gaps)} before finding ideas.`
    : reviewNames.length ? `Confirm ${new Intl.ListFormat("en").format(reviewNames)} before finding ideas.`
    : "Confirm sector, audience and offer before finding ideas.";
  return {
    state: needsReview ? "needs-review" : "needs-enrichment",
    label: needsReview ? "Brand context needs review" : "Brand setup incomplete",
    detail, canRun: false, needsSector, action: needsSector
      ? { href: `/brand${query}&section=dna&review=sector`, label: "Confirm your sector" }
      : { href: `/brand${query}&section=dna#brand-brain`, label: "Review brand details" },
  };
}
