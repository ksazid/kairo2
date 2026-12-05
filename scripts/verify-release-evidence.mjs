import { execFileSync } from "node:child_process";
import { pathToFileURL } from "node:url";

const shaPattern = /^[0-9a-f]{40}$/;
const repoPattern = /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/;

export const requirements = Object.freeze([
  { file: "ci.yml", label: "PES CI", artifacts: [] },
  { file: "security.yml", label: "Security", artifacts: [] },
  { file: "certify.yml", label: "Certification", artifacts: ["certification"] },
  { file: "e2e.yml", label: "Browser fixtures", artifacts: ["chromium-fixture","webkit-fixture"] },
]);

export async function verifyReleaseEvidence({requestedSha,mainSha,runSha,repo,read}) {
  if (typeof requestedSha !== "string" || !shaPattern.test(requestedSha)) throw new Error("Provide the full 40-character main commit SHA.");
  if (requestedSha !== mainSha || requestedSha !== runSha) throw new Error("The requested SHA must match the dispatched revision and current main checkout.");
  if (typeof repo !== "string" || !repoPattern.test(repo)) throw new Error("Invalid GitHub repository identity.");

  const results = [];
  for (const requirement of requirements) {
    const base = `repos/${repo}/actions`;
    const payload = await read(`${base}/workflows/${requirement.file}/runs?event=push&head_sha=${requestedSha}&per_page=20`);
    const exact = (payload?.workflow_runs ?? []).filter(r=>r.head_sha===requestedSha && r.head_branch==="main" &&
      r.event==="push" && r.head_repository?.full_name===repo && Number.isSafeInteger(r.id));
    const run = exact.sort((a,b)=>b.id-a.id)[0];
    if (!run || run.status!=="completed" || run.conclusion!=="success") {
      throw new Error(`${requirement.label} has no successful latest exact-main run.`);
    }
    const artifacts = [];
    for (const prefix of requirement.artifacts) {
      const expected = `${prefix}-${requestedSha}`;
      const payload = await read(`${base}/runs/${run.id}/artifacts?name=${expected}`);
      const matching = (payload?.artifacts ?? []).filter(a=>a.name===expected && a.expired===false && a.size_in_bytes>0 &&
        a.workflow_run?.head_sha===requestedSha && a.workflow_run?.id===run.id && a.workflow_run?.head_branch==="main");
      if (matching.length!==1) throw new Error(`${requirement.label} is missing unique, unexpired evidence: ${prefix}.`);
      artifacts.push(matching[0].id);
    }
    results.push({check:requirement.label,runId:run.id,artifacts});
  }
  return results;
}

async function main() {
  const git=(...args)=>execFileSync("git",args,{encoding:"utf8"}).trim();
  const read=async path=>JSON.parse(execFileSync("gh",["api","--method","GET",path],{
    encoding:"utf8",stdio:["ignore","pipe","ignore"],timeout:20000,
  }));
  try {
    const evidence = await verifyReleaseEvidence({
      requestedSha:process.env.REQUESTED_SHA,mainSha:git("rev-parse","HEAD"),runSha:process.env.GITHUB_SHA,
      repo:process.env.GITHUB_REPOSITORY,read,
    });
    console.log(JSON.stringify({exactSha:process.env.REQUESTED_SHA,tier:"certificate-and-fixtures",evidence},null,2));
    console.log("Evidence verified. This gate does not deploy or certify live publishing and billing providers.");
  } catch (error) {
    console.error(error instanceof Error ? error.message : "Could not verify release evidence.");
    process.exitCode=1;
  }
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await main();
