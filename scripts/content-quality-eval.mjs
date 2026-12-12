#!/usr/bin/env node
/**
* Content-quality eval harness.
*
* Default: deterministic stub generator, no network, no cost. It verifies
* the harness and scoring rubric only — it says nothing about live quality.
*
* Live A/B (paid, explicit opt-in only):
* KAIRO_EVAL_LIVE=1 KAIRO_LLM_BASE_URL=... KAIRO_LLM_API_KEY=... \
* node scripts/content-quality-eval.mjs --models model-a,model-b
* Each brief is sent once per model; results are scored with the same
* deterministic rubric and printed as a comparison table. Add
* --marketing=off to A/B the same model with and without the marketing
* framework guidance in the prompt.
*/
import { readFile} from "node:fs/promises";
import { marketingGuardrailFindings, marketingPromptGuidance, scoreMarketing} from "../packages/domain/src/marketing-frameworks.ts";
import { scoreQualityRubric} from "../packages/domain/src/quality-rubric.ts";
import { fileURLToPath} from "node:url";

const LIMITS = { instagram: 2200, linkedin: 3000, facebook: 5000};

export function scoreDraft(brief, draft) {
const content = typeof draft?.content === "string"? draft.content: "";
const claimIds = Array.isArray(draft?.supportingClaimIds)? draft.supportingClaimIds: [];
const checks = {
nonEmpty: content.trim().length > 0,
withinChannelLimit: content.length <= (LIMITS[brief.channel]?? 5000),
ctaPresent: content.toLowerCase().includes(brief.cta.split(/\s+/).slice(0, 2).join(" ").toLowerCase()),
noProhibitedWording:!(brief.mustAvoid?? []).some((phrase) =>
content.toLowerCase().includes(phrase.toLowerCase())),
claimsCited: claimIds.length > 0 && claimIds.every((id) =>
brief.claims.some((claim) => claim.id === id)),
noUnsupportedNumbers:!(content.match(/\d+(?:[.,]\d+)?%?/g)?? []).some((number) =>
!brief.claims.some((claim) => claim.text.includes(number.replace(/%$/, ""))) &&
!brief.topic.includes(number)),
noMarkdownOrClaimIds:!/(?:^|\n)#{1,6}\s|\*\*|]*claim-/.test(content),
noInventedPersuasion: marketingGuardrailFindings(content,
[...brief.claims.map((claim) => claim.text), brief.topic, brief.objective, brief.cta].join("\n")).length === 0,
};
const marketing = scoreMarketing(content);
// Visible rubric (§7.2): Truth is only scored from cited-claim evidence and
// Voice only from supplied voice evidence — never invented. Media is not
// part of a text brief, so Native judges caption/format fit only here.
const rubric = scoreQualityRubric({
caption: content, format: brief.format, channel: brief.channel,
audience: brief.audience, objective: brief.objective, cta: brief.cta,
hasMedia: true, slideCount: brief.format === "carousel" ? 4 : undefined,
altText: "Eval fixture image description.",
editorialClaimCount: checks.claimsCited && checks.noUnsupportedNumbers && checks.noInventedPersuasion ? claimIds.length : 0,
hasVoiceEvidence: Boolean(brief.brand?.voice || brief.brand?.approvedExamples?.length),
findings: [
...(checks.noProhibitedWording ? [] : [{ code: "prohibited-brand-language", severity: "revision", message: "Prohibited wording present." }]),
...(checks.noUnsupportedNumbers ? [] : [{ code: "unsupported-numeric-claim", severity: "advisory", message: "Unsupported number present." }]),
...(checks.noInventedPersuasion ? [] : [{ code: "invented-persuasion", severity: "advisory", message: "Invented persuasion present." }]),
],
});
const passed = Object.values(checks).filter(Boolean).length;
const deterministicScore = Math.round((passed / Object.keys(checks).length) * 100);
// Marketing dimensions (STEPPS shareability + SUCCESs memorability) are
// advisory quality signals: 30% of the eval score, never a hard gate.
return { checks, deterministicScore, marketing, rubric,
score: Math.round(deterministicScore * 0.7 + marketing.score * 0.3)};
}

/** Deterministic fake generator: proves the harness, not content quality. */
export function stubDraft(brief) {
const claim = brief.claims[0];
return {
content: `${brief.topic}: ${claim.text} ${brief.cta}.`,
supportingClaimIds: [claim.id],
};
}

export function summarise(briefs, draftsByModel) {
return Object.entries(draftsByModel).map(([model, drafts]) => {
const results = briefs.map((brief, index) => scoreDraft(brief, drafts[index]));
return {
model,
briefs: briefs.length,
averageScore: Math.round(results.reduce((a, r) => a + r.score, 0) / results.length),
marketingAverageScore: Math.round(results.reduce((a, r) => a + r.marketing.score, 0) / results.length),
perfect: results.filter((r) => r.deterministicScore === 100).length,
rubricAverageTotal: Math.round((results.reduce((a, r) => a + r.rubric.total, 0) / results.length) * 10) / 10,
rubricShipBar: results.filter((r) => r.rubric.meetsShipBar).length,
};
});
}

async function liveDraft(brief, model, env, marketing = true) {
const response = await fetch(`${env.KAIRO_LLM_BASE_URL.replace(/\/$/, "")}/chat/completions`, {
method: "POST",
headers: { "content-type": "application/json", authorization: `Bearer ${env.KAIRO_LLM_API_KEY}`},
body: JSON.stringify({
model,
messages: [
{ role: "system", content: "Return only JSON: {\"content\": string, \"supportingClaimIds\": string[]}. Use only supplied claims for factual statements; imitate approved example style, never copy its facts." + (marketing ? " " + marketingPromptGuidance(brief.format) : "")},
{ role: "user", content: JSON.stringify(brief)},
],
response_format: { type: "json_object"},
}),
});
if (!response.ok) throw new Error(`Model ${model} returned HTTP ${response.status}`);
const payload = await response.json();
return JSON.parse(payload.choices[0].message.content);
}

async function main() {
const briefsPath = new URL("../evaluation/content-quality/briefs.json", import.meta.url);
const { briefs} = JSON.parse(await readFile(briefsPath, "utf8"));
const modelsArg = process.argv.find((arg) => arg.startsWith("--models="))?.slice("--models=".length)
?? (process.argv.includes("--models")? process.argv[process.argv.indexOf("--models") + 1]: undefined);

if (process.env.KAIRO_EVAL_LIVE!== "1") {
if (modelsArg) throw new Error("Live model eval is paid: set KAIRO_EVAL_LIVE=1 explicitly to run it.");
const summary = summarise(briefs, { stub: briefs.map(stubDraft)});
console.log(JSON.stringify({ mode: "stub", summary}, null, 2));
return;
}
if (!modelsArg) throw new Error("Pass --models model-a,model-b for a live A/B run.");
if (!process.env.KAIRO_LLM_BASE_URL ||!process.env.KAIRO_LLM_API_KEY) {
throw new Error("KAIRO_LLM_BASE_URL and KAIRO_LLM_API_KEY are required for a live run.");
}
const draftsByModel = {};
for (const model of modelsArg.split(",").map((value) => value.trim()).filter(Boolean)) {
draftsByModel[model] = [];
for (const brief of briefs) draftsByModel[model].push(await liveDraft(brief, model, process.env, !process.argv.includes("--marketing=off")));
}
console.log(JSON.stringify({ mode: "live", summary: summarise(briefs, draftsByModel)}, null, 2));
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
main().catch((error) => { console.error(error.message); process.exit(1);});
}
