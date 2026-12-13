import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { scoreDraft, stubDraft, summarise } from "../scripts/content-quality-eval.mjs";

const { briefs } = JSON.parse(
  await readFile(new URL("../evaluation/content-quality/briefs.json", import.meta.url), "utf8"),
);

test("golden briefs cover post, carousel and reel", () => {
  assert.ok(briefs.length >= 15);
  assert.deepEqual([...new Set(briefs.map((brief) => brief.format))].sort(), ["carousel", "post", "reel"]);
});

test("stub drafts pass deterministic checks; marketing score is advisory", () => {
  const [summary] = summarise(briefs, { stub: briefs.map(stubDraft) });
  assert.equal(summary.perfect, briefs.length);
  assert.ok(summary.marketingAverageScore >= 0 && summary.marketingAverageScore <= 100);
  assert.ok(summary.averageScore < 100);
});

test("marketing dimensions reward shareable, memorable copy", () => {
  const brief = briefs[0];
  const plain = scoreDraft(brief, stubDraft(brief));
  const strong = scoreDraft(brief, {
    content: "Most riders miss this before every ride. Save this checklist: " +
      "check tyre pressure when the tyres are cold, because heat changes the reading. " +
      "Share this with a rider you love riding with. Save this checklist.",
    supportingClaimIds: [brief.claims[0].id],
  });
  assert.ok(strong.marketing.score > plain.marketing.score);
  assert.ok(strong.marketing.shareability.dimensions.length === 6);
  assert.ok(strong.marketing.memorability.dimensions.length === 6);
});

test("invented social proof and scarcity fail the guardrail check", () => {
  const brief = briefs[0];
  const bad = scoreDraft(brief, {
    content: "Thousands of customers love this. Hurry, limited stock! Save this checklist",
    supportingClaimIds: [brief.claims[0].id],
  });
  assert.equal(bad.checks.noInventedPersuasion, false);
});

test("rubric penalises prohibited wording, missing CTA and invented numbers", () => {
  const brief = briefs[0];
  const bad = scoreDraft(brief, {
    content: "Our synergy approach is 42% faster.",
    supportingClaimIds: ["unknown"],
  });
  assert.ok(bad.score < 60);
  assert.equal(bad.checks.noProhibitedWording, false);
  assert.equal(bad.checks.claimsCited, false);
});

test("golden set covers pilot niches and rubric scoring is honest", () => {
  assert.ok(briefs.length >= 26);
  const ids = briefs.map((brief) => brief.id).join(" ");
  for (const niche of ["clinic", "salon", "restaurant", "realestate", "coaching", "d2c", "localservice", "creator"]) {
    assert.ok(ids.includes(niche), `missing niche brief: ${niche}`);
  }
  const [summary] = summarise(briefs, { stub: briefs.map(stubDraft) });
  assert.ok(summary.rubricAverageTotal >= 0 && summary.rubricAverageTotal <= 14);
  assert.ok(summary.rubricShipBar >= 0 && summary.rubricShipBar <= briefs.length);
  // A draft with invented numbers cannot score Truth 2 or meet the ship bar.
  const brief = briefs.find((item) => item.id.includes("clinic"));
  const invented = scoreDraft(brief, {
    content: "Guaranteed cure in 3 days for 500 patients. Message us to book a check.",
    supportingClaimIds: [brief.claims[0].id],
  });
  const truth = invented.rubric.dimensions.find((d) => d.key === "truth");
  assert.ok(truth.score < 2);
  assert.equal(invented.rubric.meetsShipBar, false);
  // Strong copy: Truth stays unscored until readiness passes for that version.
  const strong = scoreDraft(briefs[0], {
    content: "Most weekend riders miss this before every ride.\n" +
      "Check tyre pressure when the tyres are cold, because heat changes the reading.\n" +
      "Save this checklist for your next ride.",
    supportingClaimIds: [briefs[0].claims[0].id],
  });
  assert.equal(strong.rubric.dimensions.find((d) => d.key === "truth").score, null);
  assert.ok(strong.rubric.dimensions.find((d) => d.key === "hook").score >= 1);
});
