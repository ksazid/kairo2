import { describe, expect, it } from "vitest";
import {
  frameworkChainChecks,
  isMarketingAdvisoryFinding,
  marketingGuardrailFindings,
  marketingPromptGuidance,
  reviewerMarketingGuidance,
  scoreMarketing,
  strategyPromptGuidance,
} from "./marketing-frameworks";

describe("marketing prompt guidance", () => {
  it("is format-specific and carries influence guardrails", () => {
    expect(marketingPromptGuidance("carousel")).toContain("cover hook earns the swipe");
    expect(marketingPromptGuidance("reel")).toContain("first two seconds");
    expect(marketingPromptGuidance("image")).toContain("single post");
    expect(marketingPromptGuidance("campaign")).toContain("customer as the hero");
    for (const format of ["post", "carousel", "reel", "campaign"]) {
      const guidance = marketingPromptGuidance(format);
      expect(guidance).toContain("one or two drivers");
      expect(guidance).toContain("never invent popularity");
    }
  });

  it("strategy guidance covers job, positioning and journey, advisory when unevidenced", () => {
    const guidance = strategyPromptGuidance();
    expect(guidance).toContain("audience's job");
    expect(guidance).toContain("competitive alternatives");
    expect(guidance).toContain("prospect to lead to customer to fan");
    expect(guidance).toContain("do not invent it");
  });

  it("prompt guidance carries the framework chain, truth-gated", () => {
    for (const guidance of [marketingPromptGuidance("post"), strategyPromptGuidance()]) {
      expect(guidance).toContain("Why-switch positioning");
      expect(guidance).toContain("Who and leads");
      expect(guidance).toContain("Share/screenshot");
      expect(guidance).toContain("Offer value at the same price");
      expect(guidance).toContain("truth gate always wins");
      expect(guidance).toContain("never invent a price, discount, bonus or proof");
    }
  });

  it("reviewer guidance keeps marketing advisory and names next driver", () => {
    const guidance = reviewerMarketingGuidance("reel");
    expect(guidance).toContain("advisory suggestions only");
    expect(guidance).toContain("never blocks approval");
    expect(guidance).toContain("plain consumer words");
  });
});

describe("scoreMarketing", () => {
  it("scores shareability and memorability dimensions with a next improvement", () => {
    const strong = scoreMarketing(
      "Most riders miss this before every ride. Save this checklist: check cold tyre pressure, " +
      "because pressure changes with heat. Share this with a rider you love riding with.",
    );
    const weak = scoreMarketing("Our product is available now for purchase by interested parties everywhere today.");
    expect(strong.shareability.dimensions).toHaveLength(6);
    expect(strong.memorability.dimensions).toHaveLength(6);
    expect(strong.score).toBeGreaterThan(weak.score);
    expect(weak.nextImprovement).toBeTruthy();
  });
});

describe("marketing guardrails", () => {
  it("flags invented social proof, scarcity, testimonials and authority", () => {
    const findings = marketingGuardrailFindings(
      "Thousands of customers love us. Hurry, limited stock! Our award-winning team is trusted by riders.",
      "Check tyre pressure when cold.",
    );
    expect(findings.map((finding) => finding.code)).toEqual(
      expect.arrayContaining(["invented-social-proof", "invented-scarcity", "invented-authority"]),
    );
    expect(findings.every((finding) => finding.severity === "revision")).toBe(true);
  });

  it("allows proof and scarcity that supplied evidence supports", () => {
    const claim = "Only 3 spots left for the guided ride.";
    expect(marketingGuardrailFindings(claim, claim)).toEqual([]);
  });

  it("marketing score findings are advisory, invented proof is not", () => {
    expect(isMarketingAdvisoryFinding("shareability", "STEPPS score is low")).toBe(true);
    expect(isMarketingAdvisoryFinding("memorability", "Weak SUCCESs memorability")).toBe(true);
    expect(isMarketingAdvisoryFinding("invented-social-proof", "Invented popularity")).toBe(false);
  });
});

describe("frameworkChainChecks", () => {
  it("scores all four checks on a complete piece", () => {
    const checks = frameworkChainChecks(
      "Tired of waiting weeks instead of same-day care? For busy parents: message us on WhatsApp to book. " +
      "Screenshot this checklist and share this with a parent. €49 check-up, also includes a free assessment at the same price.",
      "Confirmed price: €49 check-up.",
    );
    expect(checks.map((check) => check.id)).toEqual(
      ["why-switch", "who-leads", "share-screenshot", "offer-value-same-price"],
    );
    expect(checks.every((check) => check.score === 2)).toBe(true);
  });

  it("is advisory on a bare piece: zeros with plain next steps", () => {
    const checks = frameworkChainChecks("Our product is available now.");
    expect(checks.every((check) => check.score === 0)).toBe(true);
    expect(checks.every((check) => check.nextStep.length > 0)).toBe(true);
  });

  it("truth gate wins: ungrounded price/discount scores 0 despite value language", () => {
    const checks = frameworkChainChecks(
      "Now 50% off, also includes a free bonus at the same price!",
      "No confirmed price or offer.",
    );
    const offer = checks.find((check) => check.id === "offer-value-same-price")!;
    expect(offer.score).toBe(0);
    expect(offer.nextStep).toContain("never invent price or proof");
  });

  it("framework-chain findings are advisory, invented price is not", () => {
    expect(isMarketingAdvisoryFinding("framework-chain", "Why-switch positioning is weak")).toBe(true);
    expect(isMarketingAdvisoryFinding("offer-value", "Invented discount claim")).toBe(false);
  });
});
