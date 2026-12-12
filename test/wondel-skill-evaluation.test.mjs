import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { validateManifest,validateResults,REQUIRED_ARMS } from "../scripts/wondel-skill-evaluation.mjs";
const manifest=JSON.parse(fs.readFileSync(new URL("../evaluations/wondel-five-skills/manifest.json",import.meta.url),"utf8"));

test("five candidate skills are pinned and procedure is explicitly unrun",()=>{
  const result=validateManifest(manifest);
  assert.equal(result.ok,true,result.errors.join("; "));
  assert.equal(result.status,"PREPARED_NOT_EXECUTED");
  assert.equal(result.fictionalCases,9);
  assert.equal(result.measuredBenefits,0);
});
test("no fabricated interviews, adoption decision or live publishing can be added",()=>{
  const bad=structuredClone(manifest);
  bad.governance.livePublishingAllowed=true;
  bad.research.interviewsCompleted=10;
  bad.results.decision="proceed";
  assert.equal(validateManifest(bad).ok,false);
});
test("unpinned or altered source revision fails",()=>{
  const bad=structuredClone(manifest);
  bad.source.revision="main";
  bad.source.candidates[2].blobSha="latest";
  assert.equal(validateManifest(bad).ok,false);
});
test("empty trial results never count as completed evidence",()=>{
  const result=validateResults(manifest,{schemaVersion:1,kind:"measured",sourceRevision:manifest.source.revision,observations:[]});
  assert.equal(result.ok,false);
  assert.equal(result.status,"INCOMPLETE");
  assert.equal(result.expectedMinimumRatings,72);
  assert.equal(result.productionAdoptionAuthorized,false);
});
test("even complete synthetic reviewer rows cannot establish quality improvements",()=>{
  const observations=[];
  for(const s of manifest.dataset.scenarios)for(const arm of REQUIRED_ARMS)for(let i=0;i<2;i++)
    observations.push({scenarioId:s.id,arm,reviewerId:"reviewer-"+i,blindId:"artifact-"+s.id+"-"+i,
      artifactSha256:"a".repeat(64),inputSha256:"b".repeat(64),
      ratings:{brandFit:3,sourceAccuracy:3,clarity:3,editability:3,originality:3,structuralSimplicity:3},
      truthGatePassed:true,editSeconds:100,latencyMs:2000,tokenCostUsd:0.01});
  const result=validateResults(manifest,{schemaVersion:1,kind:"measured",sourceRevision:manifest.source.revision,observations});
  assert.equal(result.ok,true,result.errors.join("; "));
  assert.equal(result.status,"SYNTHETIC_PROCEDURE_ONLY");
  assert.equal(result.qualityImprovementDemonstrated,false);
});
test("unknown arms, missing provenance or failed truth gate cannot pass",()=>{
  const report={schemaVersion:1,kind:"measured",sourceRevision:manifest.source.revision,observations:[
    {scenarioId:"S01",arm:"unapproved",blindId:"unapproved",truthGatePassed:false,reviewerId:"r1"}
  ]};
  assert.equal(validateResults(manifest,report).ok,false);
});
