import { DomainValidationError } from "@kairo/domain";
import { validateCarouselProject, type CarouselProject } from "@kairo/domain/carousel-project";

export type WeeklySlideClaim = { id: string; text: string; sourceTitle: string };

export function planWeeklyCarousel(input: {
  topic: string; caption: string; action: string; claims: readonly WeeklySlideClaim[];
}): CarouselProject {
  const title = bounded(input.topic, 120);
  const claims = input.claims;
  if (!claims.length) throw new DomainValidationError("Weekly carousel requires a source-linked claim");
  const actionClaim = claims.find(claim => key(claim.text) === key(input.action));
  const evidenceClaim = claims.find(claim => key(claim.text) !== key(input.action) && clean(claim.text).length <= 220);
  const sourceClaim = evidenceClaim ?? actionClaim ?? claims[0]!;
  const action = actionClaim && clean(input.action).length <= 108
    ? clean(input.action)
    : `Save this guide for later: ${bounded(title, 65)}`;
  // Never reuse caption lines as if they were individual source claims, or truncate a
  // factual claim mid-sentence. If there's just one action, give its source its own slide.
  const sourceTitle = bounded(sourceClaim.sourceTitle, 130) || "See the source in review.";
  return validateCarouselProject({
    schemaVersion: 1, format: "carousel", structure: "listicle", coverHook: title,
    caption: input.caption, cta: action, supportingClaimIds: claims.map(claim => claim.id),
    slides: [
      { id: "hook", role: "hook", headline: title, body: "One practical takeaway.",
        supportingClaimIds: [sourceClaim.id] },
      { id: "insight", role: "list-item", headline: evidenceClaim ? "The takeaway" : "Where this comes from",
        body: evidenceClaim ? clean(evidenceClaim.text) : sourceTitle,
        supportingClaimIds: [sourceClaim.id] },
      { id: "cta", role: "cta", headline: "Your next step", body: action,
        supportingClaimIds: [actionClaim?.id ?? sourceClaim.id] },
    ],
  });
}

function clean(value: string) { return value.replace(/\s+/gu, " ").trim(); }
function key(value: string) { return clean(value).toLocaleLowerCase("en").replace(/[.!?]+$/u, ""); }
function bounded(value: string, limit: number) {
  const chars = Array.from(clean(value));
  return chars.length <= limit ? chars.join("") : chars.slice(0, limit - 1).join("").trimEnd() + "…";
}
