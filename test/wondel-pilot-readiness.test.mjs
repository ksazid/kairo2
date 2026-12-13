import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { checkPilotReadiness } from "../scripts/wondel-pilot-readiness.mjs";

const manifest=JSON.parse(fs.readFileSync(new URL("../evaluations/wondel-five-skills/manifest.json",import.meta.url),"utf8"));
const initial={currency:"EUR",hardCapEur:0,spentEur:0,proposedSpendEur:0,approval:null,providerBudgetEnforcementVerified:false};
const participant=id=>({participantId:id,
  consent:{status:"granted",recordedAt:"2026-12-09T08:00:00Z",interview:true,
    brandContextProcessing:true,modelProcessing:true,withdrawn:false,evidenceId:"REF-PRIVATE"},
  rights:{sourceMaterialsPermission:true},signalEvidenceIds:["EV-1","EV-2","EV-3"],
  brandDataStore:"private-local",productionPublishingAllowed:false});

test("initial state blocks real pilot without participant consents",()=>{
  const result=checkPilotReadiness(manifest,[],initial);
  assert.equal(result.status,"BLOCKED");
  assert.ok(result.blockers.includes("minimum-three-consented-brand-owners-required"));
  assert.equal(result.paidCallsEnabled,false);
  assert.equal(result.humanApprovalAuthenticated,false);
});
test("consent fields and source rights are required for every participant",()=>{
  const people=[participant("P-one"),participant("P-two"),participant("P-three")];
  people[1].consent.modelProcessing=false;
  people[2].rights.sourceMaterialsPermission=false;
  const result=checkPilotReadiness(manifest,people,initial);
  assert.ok(result.blockers.includes("model-processing-consent-required"));
  assert.ok(result.blockers.includes("source-material-rights-required"));
});
test("withdrawal and cross-purpose reuse stop pilot",()=>{
  const people=[participant("P-one"),participant("P-two"),participant("P-three")];
  people[0].consent.withdrawn=true;
  people[1].productionPublishingAllowed=true;
  const result=checkPilotReadiness(manifest,people,initial);
  assert.ok(result.blockers.includes("participant-withdrawn"));
  assert.ok(result.blockers.includes("publishing-must-remain-disabled"));
});
test("no paid execution with zero cap or unverified provider limits",()=>{
  const people=[participant("P-one"),participant("P-two"),participant("P-three")];
  const result=checkPilotReadiness(manifest,people,{...initial,proposedSpendEur:1});
  assert.equal(result.status,"BLOCKED");
  assert.ok(result.blockers.includes("spend-plan-exceeds-hard-cap"));
  assert.ok(result.blockers.includes("verified-specific-budget-approval-required"));
  assert.ok(result.blockers.includes("provider-side-hard-spend-limit-not-verified"));
  assert.equal(result.paidCallsEnabled,false);
});
test("even self-attested approval JSON does not authorize paid API calls",()=>{
  const people=[participant("P-one"),participant("P-two"),participant("P-three")];
  const result=checkPilotReadiness(manifest,people,{...initial,
    hardCapEur:30,proposedSpendEur:10,approval:{status:"verified",approvedCapEur:30,evidenceId:"CLAIM"},providerBudgetEnforcementVerified:true});
  assert.equal(result.status,"BLOCKED");
  assert.ok(result.blockers.includes("external-human-approval-verification-required"));
  assert.equal(result.humanApprovalAuthenticated,false);
});
test("fictional consent data is not itself a grant of real participant authority",()=>{
  const people=[participant("P-one"),participant("P-two"),participant("P-three")];
  const result=checkPilotReadiness(manifest,people,initial);
  assert.equal(result.status,"READY_FOR_OFFLINE_REHEARSAL");
  assert.equal(result.realBrandDataAccessPerformed,false);
  assert.equal(result.publishingEnabled,false);
});
