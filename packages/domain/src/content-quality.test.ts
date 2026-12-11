import { describe, expect, it } from "vitest";
import {
  boundedBrandContext,
  buildReviewEvidence,
  criticRubric,
  deterministicContentFindings,
  normalizeCriticResult,
} from "./content-quality";

const fields = [
  { fieldKey: "voice.tone", value: "Warm, plain-spoken", state: "confirmed" },
  { fieldKey: "voice.prohibited-wording", value: "synergy, game-changer", state: "confirmed" },
  { fieldKey: "voice.examples", value: "First approved post.\n\nSecond approved post.", state: "confirmed" },
  { fieldKey: "identity.offers", value: "Guided rides in Malta", state: "confirmed" },
  { fieldKey: "voice.vocabulary", value: "Unapproved words", state: "suggested" },
];

describe("buildReviewEvidence", () => {
  it("supplies confirmed voice, examples and facts, ignoring suggested fields", () => {
    const evidence = buildReviewEvidence(fields, {
      objective: "Educate riders", topic: "Ride notes", audience: "Duke riders", cta: "Save this",
    });
    expect(evidence.hasVoiceEvidence).toBe(true);
    expect(evidence.brandVoice.tone).toBe("Warm, plain-spoken");
    expect(evidence.brandVoice.vocabulary).toBeUndefined();
    expect(evidence.brandVoice.approvedExamples).toHaveLength(2);
    expect(evidence.brandVoice.prohibitedWording).toEqual(["synergy", "game-changer"]);
    expect(evidence.approvedFacts).toEqual(["Guided rides in Malta"]);
    // A generic asset CTA is not mandatory unless the objective asks for action.
    expect(evidence.ctaRequired).toBe(false);
    expect(evidence.intendedCta).toBe("Save this");
  });

  it("requires a CTA only when the objective asks for an audience action", () => {
    expect(buildReviewEvidence([], { objective: "Drive saves and comments", cta: "Save this" }).ctaRequired).toBe(true);
    expect(buildReviewEvidence([], { objective: "Drive saves", cta: "Not specified" }).ctaRequired).toBe(false);
    expect(buildReviewEvidence([], { objective: "Educate" }).hasVoiceEvidence).toBe(false);
  });
});

describe("deterministicContentFindings", () => {
  const evidence = buildReviewEvidence(fields, {
    objective: "Drive saves", topic: "Duke 390 ride notes", audience: "Riders", cta: "Save this checklist",
  });

  it("blocks prohibited wording and a missing required CTA", () => {
    const findings = deterministicContentFindings({
      channel: "instagram", format: "image",
      content: "Our synergy checklist for the Duke 390.", evidence,
    });
    expect(findings).toContainEqual(expect.objectContaining({ code: "prohibited-brand-language", severity: "revision" }));
    expect(findings).toContainEqual(expect.objectContaining({ code: "missing-required-cta", severity: "revision" }));
    // 390 appears in the topic, so it is not an unsupported number.
    expect(findings.some((finding) => finding.code === "unsupported-numeric-claim")).toBe(false);
  });

  it("accepts a reworded CTA and flags unsupported numbers/superlatives as advisory", () => {
    const findings = deterministicContentFindings({
      channel: "instagram", format: "image",
      content: "The best checklist: 42 checks in 5 minutes. Save this for your next ride. https://example.com",
      evidence, supportingClaimTexts: ["A pre-ride checklist helps riders."],
    });
    expect(findings.some((finding) => finding.code === "missing-required-cta")).toBe(false);
    expect(findings).toContainEqual(expect.objectContaining({ code: "unsupported-numeric-claim", severity: "advisory" }));
    expect(findings).toContainEqual(expect.objectContaining({ code: "unsupported-superlative", severity: "advisory" }));
    expect(findings).toContainEqual(expect.objectContaining({ code: "instagram-caption-link", severity: "advisory" }));
  });

  it("flags invented social proof and scarcity as revision findings", () => {
    const findings = deterministicContentFindings({
      channel: "instagram", format: "image",
      content: "Thousands of customers already saved this. Hurry, limited stock! Save this checklist",
      evidence,
    });
    expect(findings).toContainEqual(expect.objectContaining({ code: "invented-social-proof", severity: "revision" }));
    expect(findings).toContainEqual(expect.objectContaining({ code: "invented-scarcity", severity: "revision" }));
  });

  it("enforces channel length and Instagram hashtag limits", () => {
    const findings = deterministicContentFindings({
      channel: "instagram", format: "image",
      content: `${"x".repeat(2_201)} ${Array.from({ length: 31 }, (_, i) => `#tag${i}`).join(" ")} Save this checklist`,
      evidence,
    });
    expect(findings.map((finding) => finding.code)).toContain("channel-copy-limit");
    expect(findings.map((finding) => finding.code)).toContain("too-many-hashtags");
  });
});

describe("normalizeCriticResult", () => {
  it("downgrades structural blockers the user cannot act on", () => {
    const evidence = buildReviewEvidence([], { objective: "Educate", cta: "Not specified" });
    const result = normalizeCriticResult({
      passed: false, score: 40,
      findings: [
        { code: "brand-fit", severity: "revision", message: "No brand voice evidence provided" },
        { code: "cta", severity: "revision", message: "Copy lacks a clear call to action" },
        { code: "structure", severity: "revision", message: "Missing headline structure" },
      ],
    }, { evidence, channel: "instagram", format: "image" });
    expect(result.passed).toBe(true);
    expect(result.findings.every((finding) => finding.severity === "advisory")).toBe(true);
  });

  it("downgrades marketing-framework scores to advisory, never blocking", () => {
    const evidence = buildReviewEvidence(fields, { objective: "Drive saves", cta: "Save this", audience: "Riders" });
    const result = normalizeCriticResult({
      passed: false, score: 50,
      findings: [
        { code: "shareability", severity: "revision", message: "STEPPS shareability is weak" },
        { code: "memorability", severity: "revision", message: "SUCCESs memorability is low" },
      ],
    }, { evidence, channel: "instagram", format: "image" });
    expect(result.passed).toBe(true);
    expect(result.findings.every((finding) => finding.severity === "advisory")).toBe(true);
  });

  it("keeps real blockers blocking when evidence was supplied", () => {
    const evidence = buildReviewEvidence(fields, { objective: "Drive saves", cta: "Save this", audience: "Riders" });
    const result = normalizeCriticResult({
      passed: true, score: 90,
      findings: [
        { code: "brand-fit", severity: "revision", message: "Tone contradicts the confirmed brand voice" },
        { code: "unsupported-claim", severity: "revision", message: "Unsupported specification" },
      ],
    }, { evidence, channel: "instagram", format: "carousel", carousel: true });
    expect(result.passed).toBe(false);
    expect(result.findings.every((finding) => finding.severity === "revision")).toBe(true);
  });
});

describe("criticRubric", () => {
  it("is format-appropriate and evidence-aware", () => {
    const bare = buildReviewEvidence([], { objective: "Educate" });
    expect(criticRubric({ channel: "instagram", format: "image", evidence: bare }))
      .toEqual(["truth-consistency", "clarity", "usefulness", "shareability", "memorability", "channel-fit"]);
    expect(criticRubric({ channel: "linkedin", format: "text", evidence: bare })).not.toContain("hook-quality");
    const rich = buildReviewEvidence(fields, { objective: "Drive saves", cta: "Save this", audience: "Riders" });
    expect(criticRubric({ channel: "instagram", format: "carousel", carousel: true, evidence: rich }))
      .toContain("structure");
    expect(criticRubric({ channel: "instagram", format: "reel", evidence: rich })).toContain("cta");
  });
});

describe("boundedBrandContext", () => {
  it("prioritises confirmed voice/examples within a character budget", () => {
    const many = [
      { fieldKey: "content.pillars", value: "p".repeat(5_000), state: "confirmed" },
      ...fields,
      { fieldKey: "identity.description", value: "stale", state: "stale" },
    ];
    const context = boundedBrandContext(many, 2_000);
    expect(context.approvedExamples).toHaveLength(2);
    expect(context.fields[0]?.fieldKey).toBe("voice.examples");
    expect(context.fields.some((field) => field.value === "stale")).toBe(false);
    expect(context.fields.reduce((sum, field) => sum + field.value.length, 0)).toBeLessThanOrEqual(2_000);
  });
});
