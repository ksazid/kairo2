/**
 * Paperclip-style marketing team, lightweight inside Kairo.
 * Roles are advisory passes over the same grounded facts; they never
 * publish, approve, spend, or override the truth gate. Free models by
 * default: roles share the existing free Hunter gateway budget and a
 * role pass is skipped (not paid for) when free quota is unavailable.
 */
export type MarketingRole = "cmo" | "hunter" | "writer" | "designer" | "qa" | "analyst";

export const MARKETING_TEAM: ReadonlyArray<{
  role: MarketingRole; label: string; job: string; reportsTo: MarketingRole | "owner";
}> = [
  { role: "cmo", label: "CMO", job: "Set the weekly goal, audience and one lead step; reject angles with no why-switch.", reportsTo: "owner" },
  { role: "hunter", label: "Hunter", job: "Find relevant, evidenced ideas for the confirmed sector/audience/offer.", reportsTo: "cmo" },
  { role: "writer", label: "Writer", job: "Draft in brand voice from confirmed facts only; one idea, one CTA.", reportsTo: "cmo" },
  { role: "designer", label: "Designer", job: "Huge hook, hero image, 3 proof points, benefits strip, one loud CTA; one message per slide.", reportsTo: "cmo" },
  { role: "qa", label: "QA", job: "Framework-chain + truth check: no invented price, proof, discount or competitor claim.", reportsTo: "cmo" },
  { role: "analyst", label: "Analyst", job: "Report verified results only; label declared/inferred numbers as such.", reportsTo: "cmo" },
];

export const MARKETING_TEAM_GUIDANCE =
  "Marketing team (advisory roles, owner approves): CMO sets goal/audience/lead step; Hunter supplies evidenced ideas; " +
  "Writer drafts from confirmed facts only; Designer uses huge hook, hero, 3 proof points, one loud CTA, one message per slide; " +
  "QA runs why-switch/who-leads/share-screenshot/offer-value checks and blocks invented price/proof/discount; " +
  "Analyst reports verified numbers only. No role may publish, approve, spend, or override the truth gate.";

export type TeamBudget = { modelTier: "free"; maxRolePasses: number; paidFallback: false };
export const FREE_TEAM_BUDGET: TeamBudget = { modelTier: "free", maxRolePasses: 6, paidFallback: false };

/** Roles to run for a stage; QA always runs last before owner approval. */
export function rolesForStage(stage: "onboarding" | "weekly" | "draft" | "results"): MarketingRole[] {
  switch (stage) {
    case "onboarding": return ["cmo", "hunter", "writer", "designer", "qa"];
    case "weekly": return ["cmo", "hunter", "writer", "designer", "qa", "analyst"];
    case "draft": return ["writer", "designer", "qa"];
    case "results": return ["analyst", "cmo"];
  }
}
