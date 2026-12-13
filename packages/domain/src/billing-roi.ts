/**
 * Billing quotas (sandbox) + ROI report.
 *
 * Sandbox only: plan prices below are indicative pilot pricing for preview
 * and quota enforcement design. Nothing here charges a card, creates a
 * subscription, or grants paid access. Real billing stays behind the
 * sandbox-billing flags (see docs/KAI-18-SANDBOX-BILLING.md) until a human
 * approves live payments, tax handling and merchant terms.
 *
 * ROI figures are computed only from numbers the owner enters or counts the
 * product already recorded (approvals, publish outcomes). Kairo does not
 * attribute enquiries to posts automatically, so every report is labelled
 * manual-input based and never promises lead volume.
 */

export type PlanId = "pilot" | "growth" | "saas";

export type QuotaKey =
  | "brands"
  | "seats"
  | "postsPerMonth"
  | "reelsPerMonth"
  | "ideaRunsPerMonth"
  | "leadRepliesPerMonth"
  | "channels";

export interface Plan {
  id: PlanId;
  name: string;
  /** Indicative sandbox price; not charged. Confirm before any real billing. */
  indicativeMonthlyEur: number;
  summary: string;
  quotas: Record<QuotaKey, number>;
}

export const QUOTA_LABELS: Record<QuotaKey, string> = {
  brands: "Brands",
  seats: "Team seats",
  postsPerMonth: "Posts & carousels / month",
  reelsPerMonth: "Reels / month",
  ideaRunsPerMonth: "Idea runs / month",
  leadRepliesPerMonth: "Lead & review replies / month",
  channels: "Connected channels",
};

export const SANDBOX_PLANS: readonly Plan[] = [
  {
    id: "pilot",
    name: "Pilot",
    indicativeMonthlyEur: 49,
    summary: "One brand, weekly loop, you approve every post. For the first paid pilot.",
    quotas: { brands: 1, seats: 2, postsPerMonth: 30, reelsPerMonth: 8, ideaRunsPerMonth: 20, leadRepliesPerMonth: 50, channels: 2 },
  },
  {
    id: "growth",
    name: "Growth",
    indicativeMonthlyEur: 99,
    summary: "A few brands or locations with more content and lead replies each month.",
    quotas: { brands: 3, seats: 5, postsPerMonth: 90, reelsPerMonth: 24, ideaRunsPerMonth: 60, leadRepliesPerMonth: 200, channels: 6 },
  },
  {
    id: "saas",
    name: "SaaS",
    indicativeMonthlyEur: 199,
    summary: "Agencies and multi-location teams running Kairo across many brands.",
    quotas: { brands: 10, seats: 15, postsPerMonth: 300, reelsPerMonth: 80, ideaRunsPerMonth: 200, leadRepliesPerMonth: 1000, channels: 20 },
  },
];

export function planById(id: PlanId): Plan {
  const plan = SANDBOX_PLANS.find((entry) => entry.id === id);
  if (!plan) throw new Error(`Unknown plan: ${id}`);
  return plan;
}

/** Next plan up, or undefined when already on the largest plan. */
export function nextPlan(id: PlanId): Plan | undefined {
  const index = SANDBOX_PLANS.findIndex((entry) => entry.id === id);
  return index >= 0 ? SANDBOX_PLANS[index + 1] : undefined;
}

export type Usage = Partial<Record<QuotaKey, number>>;

function cleanCount(value: number | undefined): number {
  if (value === undefined || !Number.isFinite(value) || value < 0) return 0;
  return Math.floor(value);
}

export type MeterStatus = "ok" | "near" | "over";

export interface UsageMeter {
  key: QuotaKey;
  label: string;
  used: number;
  limit: number;
  remaining: number;
  /** 0–100+, capped at 999 for display sanity. */
  percentUsed: number;
  status: MeterStatus;
}

/** Near = at least 80% of quota used but not over it. */
export const NEAR_QUOTA_RATIO = 0.8;

export function usageMeters(plan: Plan, usage: Usage): UsageMeter[] {
  return (Object.keys(QUOTA_LABELS) as QuotaKey[]).map((key) => {
    const limit = plan.quotas[key];
    const used = cleanCount(usage[key]);
    const percentUsed = limit > 0 ? Math.min(999, Math.round((used / limit) * 100)) : 999;
    const status: MeterStatus = used > limit ? "over" : used >= limit * NEAR_QUOTA_RATIO ? "near" : "ok";
    return { key, label: QUOTA_LABELS[key], used, limit, remaining: Math.max(0, limit - used), percentUsed, status };
  });
}

export interface QuotaDecision {
  allowed: boolean;
  key: QuotaKey;
  used: number;
  limit: number;
  remaining: number;
  /** Human-readable reason, safe to show the owner. */
  reason: string;
  /** Plan that would allow this, when blocked and one exists. */
  upgradeTo?: PlanId;
}

/**
 * Enforcement helper: may this workspace consume `increment` more of `key`
 * on `plan` given current `usage`? Pure decision — callers decide whether to
 * block, warn, or (in sandbox preview) just display. Exactly-at-limit use is
 * allowed; one over is not.
 */
export function checkQuota(plan: Plan, usage: Usage, key: QuotaKey, increment = 1): QuotaDecision {
  const limit = plan.quotas[key];
  const used = cleanCount(usage[key]);
  const wanted = Math.max(1, cleanCount(increment));
  const remaining = Math.max(0, limit - used);
  const allowed = used + wanted <= limit;
  const label = QUOTA_LABELS[key].toLowerCase();
  if (allowed) {
    return {
      allowed, key, used, limit, remaining: remaining - wanted,
      reason: `${used + wanted} of ${limit} ${label} used on ${plan.name}.`,
    };
  }
  const upgrade = SANDBOX_PLANS.find((entry) => entry.quotas[key] >= used + wanted);
  return {
    allowed, key, used, limit, remaining,
    reason: upgrade && upgrade.id !== plan.id
      ? `${plan.name} includes ${limit} ${label}; this would need ${used + wanted}. ${upgrade.name} covers it.`
      : `${plan.name} includes ${limit} ${label}; this would need ${used + wanted}.`,
    ...(upgrade && upgrade.id !== plan.id ? { upgradeTo: upgrade.id } : {}),
  };
}

/* ------------------------------------------------------------------ ROI -- */

export interface RoiInput {
  /** Free-text period, e.g. "December 2026" or "Last 30 days". */
  periodLabel: string;
  /** Owner-counted enquiries (DMs, calls, WhatsApp, walk-ins mentioning social). */
  enquiries: number;
  /** Owner-counted leads: enquiries with buying intent. */
  leads: number;
  /** Money spent in the period: plan + any ad spend, in EUR. */
  spendEur: number;
  /** Drafts the owner reviewed (approve / edit / decline decisions). */
  draftsReviewed: number;
  /** Drafts approved as-is or after edits. */
  draftsApproved: number;
  /** Publish attempts Kairo recorded. */
  publishAttempts: number;
  /** Attempts that actually went live. */
  publishSucceeded: number;
}

export interface RoiReport {
  periodLabel: string;
  enquiries: number;
  leads: number;
  spendEur: number;
  /** leads / enquiries, 0–1, or null when there were no enquiries. */
  enquiryToLeadRate: number | null;
  /** spend / leads, or null when there were no leads (never divide by zero). */
  costPerLeadEur: number | null;
  costPerEnquiryEur: number | null;
  /** approved / reviewed, 0–1, or null when nothing was reviewed. */
  approvalRate: number | null;
  /** succeeded / attempts, 0–1, or null when nothing was attempted. */
  publishSuccessRate: number | null;
  publishedPosts: number;
  /** leads / published posts, or null when nothing published. Manual-input based. */
  leadsPerPublishedPost: number | null;
  /** Data-quality warnings, e.g. leads greater than enquiries. */
  warnings: string[];
  /** Honest one-line read of the numbers; never a promise. */
  verdict: string;
}

function cleanMoney(value: number): number {
  if (!Number.isFinite(value) || value < 0) return 0;
  return Math.round(value * 100) / 100;
}

function ratio(numerator: number, denominator: number): number | null {
  if (denominator <= 0) return null;
  return Math.min(1, numerator / denominator);
}

export function buildRoiReport(input: RoiInput): RoiReport {
  const enquiries = cleanCount(input.enquiries);
  const leads = cleanCount(input.leads);
  const spendEur = cleanMoney(input.spendEur);
  const reviewed = cleanCount(input.draftsReviewed);
  const approved = cleanCount(input.draftsApproved);
  const attempts = cleanCount(input.publishAttempts);
  const succeeded = cleanCount(input.publishSucceeded);

  const warnings: string[] = [];
  if (leads > enquiries) warnings.push("Leads are higher than enquiries — check the counts; conversion is capped at 100%.");
  if (approved > reviewed) warnings.push("Approved drafts are higher than reviewed drafts — approval rate is capped at 100%.");
  if (succeeded > attempts) warnings.push("Successful publishes are higher than attempts — publish success is capped at 100%.");
  if (spendEur === 0 && leads > 0) warnings.push("Spend is €0, so cost per lead reads as €0 — add plan/ad spend for a real figure.");

  const costPerLeadEur = leads > 0 ? Math.round((spendEur / leads) * 100) / 100 : null;
  const verdict =
    enquiries === 0 && leads === 0
      ? "No enquiries or leads recorded yet — add your counts to see cost per lead. Kairo cannot attribute enquiries automatically."
      : leads === 0
        ? `${enquiries} enquiries but no leads recorded. Check reply speed and whether offers/prices are clear in posts.`
        : `€${costPerLeadEur?.toFixed(2)} per lead from ${leads} leads and €${spendEur.toFixed(2)} spend (manual counts, not automatic attribution).`;

  return {
    periodLabel: input.periodLabel.trim() || "Period not labelled",
    enquiries,
    leads,
    spendEur,
    enquiryToLeadRate: ratio(leads, enquiries),
    costPerLeadEur,
    costPerEnquiryEur: enquiries > 0 ? Math.round((spendEur / enquiries) * 100) / 100 : null,
    approvalRate: ratio(approved, reviewed),
    publishSuccessRate: ratio(succeeded, attempts),
    publishedPosts: succeeded,
    leadsPerPublishedPost: succeeded > 0 ? Math.round((leads / succeeded) * 100) / 100 : null,
    warnings,
    verdict,
  };
}

function csvCell(value: string): string {
  return `"${value.replace(/"/g, '""')}"`;
}

function pct(value: number | null): string {
  return value === null ? "n/a" : `${Math.round(value * 100)}%`;
}

function eur(value: number | null): string {
  return value === null ? "n/a" : `€${value.toFixed(2)}`;
}

/** CSV export: metric,value,notes — manual-input basis stated in the file. */
export function roiReportCsv(report: RoiReport): string {
  const rows: Array<[string, string, string]> = [
    ["Period", report.periodLabel, "Owner-labelled period"],
    ["Enquiries", String(report.enquiries), "Owner-counted"],
    ["Leads", String(report.leads), "Owner-counted"],
    ["Spend (EUR)", eur(report.spendEur), "Plan + ad spend entered by owner"],
    ["Enquiry to lead rate", pct(report.enquiryToLeadRate), "Leads / enquiries"],
    ["Cost per lead", eur(report.costPerLeadEur), "Spend / leads; n/a with no leads"],
    ["Cost per enquiry", eur(report.costPerEnquiryEur), "Spend / enquiries"],
    ["Approval rate", pct(report.approvalRate), "Approved / reviewed drafts"],
    ["Publish success rate", pct(report.publishSuccessRate), "Succeeded / attempts"],
    ["Published posts", String(report.publishedPosts), "Recorded successful publishes"],
    ["Leads per published post", report.leadsPerPublishedPost === null ? "n/a" : String(report.leadsPerPublishedPost), "Manual counts, not automatic attribution"],
    ["Verdict", report.verdict, ""],
    ...report.warnings.map((warning): [string, string, string] => ["Warning", warning, ""]),
  ];
  return ["metric,value,notes", ...rows.map((row) => row.map(csvCell).join(","))].join("\n");
}
