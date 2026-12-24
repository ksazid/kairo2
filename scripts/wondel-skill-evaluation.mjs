import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

export const REQUIRED_SKILLS = ["mom-test","jobs-to-be-done","storybrand-messaging","made-to-stick","37signals-way"];
export const REQUIRED_ARMS = ["baseline","storybrand","made-to-stick","combined"];
export const REVIEW_DIMS = ["brandFit","sourceAccuracy","clarity","editability","originality","structuralSimplicity"];
const HEX40 = /^[a-f0-9]{40}$/i, HEX64 = /^[a-f0-9]{64}$/i;
const isText = x => typeof x === "string" && x.trim().length > 0;
const unique = xs => new Set(xs).size === xs.length;

export function validateManifest(m) {
  const errors = [];
  const check = (condition,message) => {if(!condition) errors.push(message);};
  check(m?.schemaVersion === 1, "Schema version must equal 1");
  check(m?.status === "prepared-not-run", "Source manifest cannot claim completed runs");
  check(m?.source?.repository === "wondelai/skills" && HEX40.test(m?.source?.revision ?? ""), "Pin a full upstream revision");
  check(m?.source?.license === "MIT", "Record upstream source license");
  check(m?.governance?.ivfVersion === "v1.1" && m?.governance?.ivfFrozen === true, "Frozen IVF v1.1 must be preserved");
  check(m?.governance?.productionChangesAllowed === false && m?.governance?.automaticSkillInstallAllowed === false &&
    m?.governance?.livePublishingAllowed === false && m?.governance?.realBrandDataApproved === false &&
    m?.governance?.pilotSpendApproved === false, "Experimental authority must remain disabled");
  const candidates = Array.isArray(m?.source?.candidates) ? m.source.candidates : [];
  check(candidates.length === 5 && unique(candidates.map(x => x.slug)), "Exactly five distinct candidates required");
  for (const slug of REQUIRED_SKILLS) {
    const item = candidates.find(x => x.slug === slug);
    check(item?.path === slug + "/SKILL.md" && HEX40.test(item?.blobSha ?? "") && isText(item?.version), "Missing immutable skill pin: " + slug);
    check(item?.url === "https://github.com/wondelai/skills/blob/" + m?.source?.revision + "/" + slug + "/SKILL.md",
      "Source URL must resolve to pinned revision: " + slug);
  }
  check(JSON.stringify(m?.generation?.arms) === JSON.stringify(REQUIRED_ARMS), "Required content comparison arms are missing");
  check(m?.generation?.reviewsPerArmPerScenario >= 2, "Two independent human raters required");
  const weights = REVIEW_DIMS.map(dim => m?.generation?.rubric?.[dim]);
  check(weights.every(x => Number.isFinite(x) && x >= 0) &&
    Math.abs(weights.reduce((a,b) => a + b, 0) - 1) < 1e-8, "Rubric weights must equal 1");
  const scenarios = Array.isArray(m?.dataset?.scenarios) ? m.dataset.scenarios : [];
  check(m?.dataset?.kind === "synthetic-fixtures" && scenarios.length >= 9, "Prepared dataset must contain nine synthetic cases");
  check(unique(scenarios.map(x => x.id)), "Duplicate scenario identifiers");
  for (const s of scenarios)
    check(isText(s.id) && s.signalStatus === "synthetic-test-prompt" && s.rights === "synthetic-only" &&
      Array.isArray(s.sourceEvidenceIds) && s.sourceEvidenceIds.length === 0, "Invalid fictional scenario: " + s.id);
  check(m?.research?.interviewsCompleted === 0 && m?.ux?.participantsCompleted === 0, "No interviews or UX observations have occurred");
  check(Array.isArray(m?.results?.generationRows) && m.results.generationRows.length === 0 &&
    m?.results?.decision === "not-evaluated", "Prepared plan must not include invented results or a decision");
  return {ok:errors.length === 0,errors,status:errors.length ? "INVALID" : "PREPARED_NOT_EXECUTED",
    candidates:candidates.length,fictionalCases:scenarios.length,measuredBenefits:0,productionAdoptionAuthorized:false};
}

export function validateResults(manifest,report) {
  const errors = [];
  const base = validateManifest(manifest);
  if (!base.ok) errors.push(...base.errors);
  const check = (condition,message) => {if(!condition) errors.push(message);};
  check(report?.schemaVersion === 1 && report?.kind === "measured", "Measured results schema v1 required");
  check(report?.sourceRevision === manifest?.source?.revision, "Results must use the pinned skill revision");
  const rows = Array.isArray(report?.observations) ? report.observations : [];
  const scenarios = manifest?.dataset?.scenarios ?? [];
  const required = manifest?.generation?.reviewsPerArmPerScenario ?? 2;
  for (const scenario of scenarios) {
    for (const arm of REQUIRED_ARMS) {
      const group = rows.filter(r => r.scenarioId === scenario.id && r.arm === arm);
      check(group.length >= required && unique(group.map(x => x.reviewerId)), "Missing independent blind reviews for " + scenario.id + "/" + arm);
      for (const r of group) {
        check(isText(r.reviewerId) && isText(r.blindId) && r.blindId !== arm, "Blind reviewer identifier invalid");
        check(HEX64.test(r.artifactSha256 ?? "") && HEX64.test(r.inputSha256 ?? ""), "Missing provenance SHA256: " + scenario.id + "/" + arm);
        check(REVIEW_DIMS.every(k => Number.isInteger(r?.ratings?.[k]) && r.ratings[k] >= 1 && r.ratings[k] <= 5),
          "Six scored review dimensions (1–5) required");
        check(r.truthGatePassed === true, "Failed or unverified truth gate: " + scenario.id + "/" + arm);
        for (const metric of ["editSeconds","latencyMs","tokenCostUsd"])
          check(Number.isFinite(r[metric]) && r[metric] >= 0, "Missing measured " + metric);
      }
    }
  }
  const caseIds = new Set(scenarios.map(s => s.id));
  check(rows.every(r => caseIds.has(r.scenarioId) && REQUIRED_ARMS.includes(r.arm)), "Results contain unknown scenarios or arms");
  return {ok:errors.length === 0,status:errors.length ? "INCOMPLETE" : "SYNTHETIC_PROCEDURE_ONLY",
    errors,expectedMinimumRatings:scenarios.length*REQUIRED_ARMS.length*required,recordedRatings:rows.length,
    qualityImprovementDemonstrated:false,productionAdoptionAuthorized:false,
    note:"A synthetically populated report validates bookkeeping only; independent real-customer evidence is needed."};
}
function main() {
  const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)),"..");
  const manifest = JSON.parse(fs.readFileSync(path.join(root,"evaluations/wondel-five-skills/manifest.json"),"utf8"));
  const at = process.argv.indexOf("--results");
  if (at >= 0 && !process.argv[at+1]) throw new Error("--results requires a JSON file");
  const result = at < 0 ? validateManifest(manifest) :
    validateResults(manifest,JSON.parse(fs.readFileSync(process.argv[at+1],"utf8")));
  console.log(JSON.stringify(result,null,2));
  if(!result.ok) process.exitCode = 1;
}
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try { main(); } catch(error) { console.error("Wondel evaluation validation failed: " + error.message); process.exitCode = 1; }
}
