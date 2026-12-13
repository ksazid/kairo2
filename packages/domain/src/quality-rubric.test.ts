import { describe, expect, it } from "vitest";
import {
  ACCEPTANCE_METRICS, FORMAT_HOOK_GUIDANCE, NICHE_TEMPLATES,
  scoreQualityRubric, summariseAcceptance,
} from "./quality-rubric";

const strong = {
  caption: "Most weekend riders miss this before every ride.\nCheck tyre pressure when the tyres are cold — heat changes the reading.\nSave this checklist for your next ride.",
  format: "post", channel: "instagram", audience: "Weekend riders",
  objective: "Drive saves", cta: "Save this checklist",
  hasMedia: true, altText: "A rider checking tyre pressure before a morning ride.",
  reviewStatus: "passed" as const, editorialClaimCount: 1,
};

describe("quality rubric", () => {
  it("scores all seven dimensions and can meet the ship bar", () => {
    const rubric = scoreQualityRubric(strong);
    expect(rubric.dimensions.map((d) => d.label)).toEqual(
      ["Truth", "Specificity", "Hook", "Native format", "Voice", "Usefulness", "Cleanliness"]);
    expect(rubric.checkedCount).toBe(7);
    expect(rubric.dimensions[0]).toMatchObject({ score: 2, basis: "checked" });
    expect(rubric.dimensions[2]!.score).toBeGreaterThanOrEqual(1);
    expect(rubric.total).toBeGreaterThanOrEqual(11);
    expect(rubric.meetsShipBar).toBe(true);
    expect(rubric.verdict).toBe("meets-ship-bar");
  });

  it("never fakes Truth or Voice before a review has run", () => {
    const rubric = scoreQualityRubric({ ...strong, reviewStatus: null, editorialClaimCount: undefined });
    const truth = rubric.dimensions.find((d) => d.key === "truth")!;
    const voice = rubric.dimensions.find((d) => d.key === "voice")!;
    expect(truth).toMatchObject({ score: null, basis: "needs-human-qa" });
    expect(voice).toMatchObject({ score: null, basis: "needs-human-qa" });
    expect(rubric.meetsShipBar).toBe(false);
    expect(rubric.verdict).toBe("needs-checks");
    expect(rubric.verdictLabel).toContain("ship bar (11/14, Truth 2, Hook at least 1)");
  });

  it("blocking truth findings score Truth 0 and cannot ship", () => {
    const rubric = scoreQualityRubric({ ...strong, reviewStatus: "revision-required",
      findings: [{ code: "stale-evidence", severity: "hard-fail", message: "Claim needs current evidence." }] });
    expect(rubric.dimensions[0]!.score).toBe(0);
    expect(rubric.meetsShipBar).toBe(false);
    expect(rubric.missingFactQuestions.join(" ")).toContain("What evidence supports");
  });

  it("passed readiness is never contradicted by a below-bar quality verdict", () => {
    const rubric = scoreQualityRubric({ ...strong, caption: "Welcome everyone, here is our post about tyre checks for weekend riders in Malta today. Save this." });
    expect(rubric.meetsShipBar).toBe(false);
    expect(rubric.verdictLabel).toContain("Readiness passed");
    expect(rubric.verdictLabel).toContain("optional improvements, not approval blockers");
    expect(rubric.verdictLabel).not.toContain("not ready");
  });

  it("recorded claims without a passed review do not earn Truth 2", () => {
    for (const reviewStatus of [null, "revision-required"] as const) {
      const rubric = scoreQualityRubric({ ...strong, reviewStatus, editorialClaimCount: 3 });
      expect(rubric.dimensions[0]).toMatchObject({ score: null, basis: "needs-human-qa" });
    }
  });

  it("stale or invented findings block Truth even when labelled advisory", () => {
    for (const code of ["stale-evidence", "unsupported-claim"]) {
      const rubric = scoreQualityRubric({ ...strong, findings: [{ code, severity: "advisory", message: "Needs evidence." }] });
      expect(rubric.dimensions[0]!.score).toBe(0);
      expect(rubric.verdictLabel).not.toContain("can be approved");
    }
  });

  it("generic greeting copy scores low on hook, specificity and usefulness", () => {
    const rubric = scoreQualityRubric({
      caption: "Welcome everyone! We are thrilled to announce our amazing quality service. Check us out!",
      format: "post", channel: "instagram", hasMedia: false,
    });
    const byKey = Object.fromEntries(rubric.dimensions.map((d) => [d.key, d.score]));
    expect(byKey.hook).toBe(0);
    expect(byKey.specificity).toBe(0);
    expect(byKey.native).toBe(0);
    expect(rubric.missingFactQuestions.length).toBeGreaterThan(0);
    expect(rubric.missingFactQuestions.join(" ")).toContain("Who exactly is this for");
  });

  it("asks for a publishable price instead of inventing one", () => {
    const rubric = scoreQualityRubric({ ...strong, objective: "Drive bookings and sales",
      caption: "Planning a visit this weekend?\nOur team in Valletta will look after you.\nMessage us to book." });
    expect(rubric.missingFactQuestions.join(" ")).toContain("starting price or offer may we publish");
  });

  it("flags placeholders and US spelling in cleanliness", () => {
    const bad = scoreQualityRubric({ ...strong, caption: "Save this [insert price] checklist for riders." });
    expect(bad.dimensions.find((d) => d.key === "cleanliness")!.score).toBe(0);
    const us = scoreQualityRubric({ ...strong,
      caption: "Most riders miss this check.\nOrganize your kit the night before the ride.\nSave this checklist." });
    const cleanliness = us.dimensions.find((d) => d.key === "cleanliness")!;
    expect(cleanliness.score).toBe(1);
    expect(cleanliness.reason).toContain("organise");
  });

  it("reel without video and carousel with one slide are not native-ready", () => {
    const reel = scoreQualityRubric({ ...strong, format: "reel", hasMedia: false });
    expect(reel.dimensions.find((d) => d.key === "native")!.score).toBe(0);
    const carousel = scoreQualityRubric({ ...strong, format: "carousel", slideCount: 1 });
    expect(carousel.dimensions.find((d) => d.key === "native")!.score).toBe(0);
  });
});

describe("templates, guidance and acceptance metrics", () => {
  it("covers the pilot niches with hooks and banned claims", () => {
    expect(NICHE_TEMPLATES.map((t) => t.id)).toEqual(expect.arrayContaining(
      ["clinic", "salon", "restaurant", "real-estate", "coaching", "d2c", "local-service", "creator"]));
    for (const template of NICHE_TEMPLATES) {
      expect(template.hooks.length).toBeGreaterThanOrEqual(3);
      expect(template.avoid.length).toBeGreaterThan(10);
    }
    expect(Object.keys(FORMAT_HOOK_GUIDANCE).sort()).toEqual(["carousel", "post", "reel"]);
  });

  it("defines acceptance metrics with targets, sources and events", () => {
    expect(ACCEPTANCE_METRICS.length).toBeGreaterThanOrEqual(5);
    for (const metric of ACCEPTANCE_METRICS) {
      expect(metric.target.length).toBeGreaterThan(0);
      expect(metric.event).toMatch(/^content\./);
      expect(metric.properties.length).toBeGreaterThan(0);
    }
  });

  it("summarises pilot acceptance honestly", () => {
    const summary = summariseAcceptance([
      { rating: "ready", hoursToApprove: 4 },
      { rating: "light-edit", hoursToApprove: 8 },
      { rating: "light-edit", hoursToApprove: 12 },
      { rating: "heavy-edit", hoursToApprove: 30 },
    ]);
    expect(summary.approvalReadyRate).toBe(0.75);
    expect(summary.medianHoursToApprove).toBe(10);
    expect(summary.meetsPilotBar).toBe(true);
    const empty = summariseAcceptance([]);
    expect(empty.approvalReadyRate).toBeNull();
    expect(empty.meetsPilotBar).toBe(false);
  });
});
