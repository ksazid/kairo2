import { describe, expect, it } from "vitest";
import {
  SANDBOX_PLANS, buildRoiReport, checkQuota, nextPlan, planById, roiReportCsv, usageMeters,
} from "./billing-roi";

describe("sandbox plans & quotas", () => {
  it("has Pilot, Growth and SaaS with strictly increasing quotas", () => {
    expect(SANDBOX_PLANS.map((plan) => plan.id)).toEqual(["pilot", "growth", "saas"]);
    const pilot = planById("pilot"), growth = planById("growth"), saas = planById("saas");
    for (const key of Object.keys(pilot.quotas) as Array<keyof typeof pilot.quotas>) {
      expect(growth.quotas[key]).toBeGreaterThan(pilot.quotas[key]);
      expect(saas.quotas[key]).toBeGreaterThan(growth.quotas[key]);
    }
    expect(nextPlan("pilot")?.id).toBe("growth");
    expect(nextPlan("saas")).toBeUndefined();
    expect(() => planById("nope" as never)).toThrow();
  });

  it("meters flag ok, near (>=80%) and over, and sanitize junk usage", () => {
    const pilot = planById("pilot"); // 30 posts/month
    const meters = usageMeters(pilot, { postsPerMonth: 24, reelsPerMonth: 99, brands: -3, seats: Number.NaN });
    const byKey = Object.fromEntries(meters.map((meter) => [meter.key, meter]));
    expect(byKey.postsPerMonth).toMatchObject({ used: 24, limit: 30, remaining: 6, percentUsed: 80, status: "near" });
    expect(byKey.reelsPerMonth).toMatchObject({ status: "over", remaining: 0 });
    expect(byKey.brands).toMatchObject({ used: 0, status: "ok" });
    expect(byKey.seats).toMatchObject({ used: 0 });
    expect(meters).toHaveLength(7);
  });

  it("enforcement allows exactly-at-limit and blocks one over with an upgrade path", () => {
    const pilot = planById("pilot");
    expect(checkQuota(pilot, { postsPerMonth: 29 }, "postsPerMonth")).toMatchObject({ allowed: true, remaining: 0 });
    const blocked = checkQuota(pilot, { postsPerMonth: 30 }, "postsPerMonth");
    expect(blocked.allowed).toBe(false);
    expect(blocked.upgradeTo).toBe("growth");
    expect(blocked.reason).toContain("Growth covers it");
    // Multi-unit increments and the top plan have no upgrade to offer.
    expect(checkQuota(pilot, { brands: 1 }, "brands", 3).upgradeTo).toBe("saas");
    const top = checkQuota(planById("saas"), { brands: 10 }, "brands");
    expect(top.allowed).toBe(false);
    expect(top.upgradeTo).toBeUndefined();
  });
});

describe("ROI report", () => {
  const base = {
    periodLabel: "December 2026", enquiries: 40, leads: 10, spendEur: 149,
    draftsReviewed: 20, draftsApproved: 16, publishAttempts: 12, publishSucceeded: 11,
  };

  it("computes cost per lead, conversion, approval and publish success", () => {
    const report = buildRoiReport(base);
    expect(report.costPerLeadEur).toBe(14.9);
    expect(report.costPerEnquiryEur).toBe(3.73);
    expect(report.enquiryToLeadRate).toBe(0.25);
    expect(report.approvalRate).toBe(0.8);
    expect(report.publishSuccessRate).toBeCloseTo(11 / 12);
    expect(report.leadsPerPublishedPost).toBe(0.91);
    expect(report.warnings).toEqual([]);
    expect(report.verdict).toContain("€14.90 per lead");
    expect(report.verdict).toContain("not automatic attribution");
  });

  it("never divides by zero and says so honestly", () => {
    const empty = buildRoiReport({ ...base, enquiries: 0, leads: 0, draftsReviewed: 0, draftsApproved: 0, publishAttempts: 0, publishSucceeded: 0 });
    expect(empty.costPerLeadEur).toBeNull();
    expect(empty.enquiryToLeadRate).toBeNull();
    expect(empty.approvalRate).toBeNull();
    expect(empty.publishSuccessRate).toBeNull();
    expect(empty.verdict).toContain("No enquiries or leads recorded yet");
    const noLeads = buildRoiReport({ ...base, leads: 0 });
    expect(noLeads.costPerLeadEur).toBeNull();
    expect(noLeads.verdict).toContain("no leads recorded");
  });

  it("caps impossible ratios and warns instead of reporting >100%", () => {
    const report = buildRoiReport({ ...base, enquiries: 5, leads: 9, draftsReviewed: 2, draftsApproved: 7, publishAttempts: 1, publishSucceeded: 4, spendEur: -50 });
    expect(report.enquiryToLeadRate).toBe(1);
    expect(report.approvalRate).toBe(1);
    expect(report.publishSuccessRate).toBe(1);
    expect(report.spendEur).toBe(0);
    expect(report.warnings).toHaveLength(4);
  });

  it("exports CSV with escaping, n/a values and the manual-input basis", () => {
    const csv = roiReportCsv(buildRoiReport({ ...base, periodLabel: 'Dec "pilot", 2026' }));
    expect(csv.split("\n")[0]).toBe("metric,value,notes");
    expect(csv).toContain('"Dec ""pilot"", 2026"');
    expect(csv).toContain('"Cost per lead","€14.90"');
    expect(csv).toContain("not automatic attribution");
    const emptyCsv = roiReportCsv(buildRoiReport({ ...base, leads: 0, enquiries: 0 }));
    expect(emptyCsv).toContain('"Cost per lead","n/a"');
  });
});
