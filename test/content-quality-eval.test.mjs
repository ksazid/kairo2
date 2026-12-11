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
