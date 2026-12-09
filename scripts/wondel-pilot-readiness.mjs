import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { validateManifest } from "./wondel-skill-evaluation.mjs";

const money = x => typeof x === "number" && Number.isFinite(x) && x >= 0;
const text = x => typeof x === "string" && x.trim().length > 0;
const uniq = xs => new Set(xs).size === xs.length;

// Never return participant identities or private consent file contents.
// This readiness checker performs no model calls, messaging, uploading or posting.
export function checkPilotReadiness(manifest, participants, budget) {
  const blockers = [];
  const check=(good,code)=>{ if(!good) blockers.push(code); };
  check(validateManifest(manifest).ok,"invalid-pinned-skill-manifest");
  check(manifest?.governance?.productionChangesAllowed===false &&
    manifest?.governance?.livePublishingAllowed===false, "production-changes-prohibited");
  check(Array.isArray(participants),"participants-manifest-missing");
  const people=Array.isArray(participants)?participants:[];
  check(people.length>=3, "minimum-three-consented-brand-owners-required");
  check(uniq(people.map(p=>p?.participantId)),"duplicate-participant-alias");
  for (const p of people) {
    check(/^P-[a-zA-Z0-9_-]{3,48}$/.test(p?.participantId??""), "invalid-participant-alias");
    check(p?.consent?.status==="granted" &&
      typeof p?.consent?.recordedAt==="string" &&
      Number.isFinite(Date.parse(p.consent.recordedAt)), "verified-consent-required");
    check(p?.consent?.interview===true, "interview-consent-required");
    check(p?.consent?.brandContextProcessing===true, "brand-data-processing-consent-required");
    check(p?.consent?.modelProcessing===true, "model-processing-consent-required");
    check(p?.consent?.withdrawn!==true, "participant-withdrawn");
    check(p?.rights?.sourceMaterialsPermission===true, "source-material-rights-required");
    check(p?.consent?.evidenceId && text(p.consent.evidenceId), "consent-evidence-reference-required");
    check(Array.isArray(p?.signalEvidenceIds) && p.signalEvidenceIds.length>=3, "at-least-three-real-signal-references-required");
    check(p?.brandDataStore==="private-local", "private-data-storage-required");
    check(p?.productionPublishingAllowed===false, "publishing-must-remain-disabled");
  }
  check(budget?.currency==="EUR","budget-currency-eur-required");
  check(money(budget?.hardCapEur),"finite-nonnegative-spend-cap-required");
  check(money(budget?.proposedSpendEur),"finite-nonnegative-estimated-cost-required");
  check(money(budget?.spentEur),"finite-nonnegative-spent-ledger-required");
  const cap=money(budget?.hardCapEur)?budget.hardCapEur:0;
  const spent=money(budget?.spentEur)?budget.spentEur:0;
  const proposed=money(budget?.proposedSpendEur)?budget.proposedSpendEur:0;
  check(spent+proposed<=cap,"spend-plan-exceeds-hard-cap");
  if(proposed>0)check(budget?.approval?.status==="verified" &&
    text(budget.approval.evidenceId) &&
    budget.approval.approvedCapEur===cap, "verified-specific-budget-approval-required");
  if(proposed>0)check(budget?.providerBudgetEnforcementVerified===true,
    "provider-side-hard-spend-limit-not-verified");
  // A local JSON file cannot authenticate a human approval or enforce spend at a remote provider.
  const requiresExternalApprovalVerification = proposed>0;
  check(!requiresExternalApprovalVerification, "external-human-approval-verification-required");
  return {
    status:blockers.length?"BLOCKED":"READY_FOR_OFFLINE_REHEARSAL",
    blockers:[...new Set(blockers)].sort(),participantCount:people.length,
    evidenceCount:people.reduce((n,p)=>n+(Array.isArray(p?.signalEvidenceIds)?p.signalEvidenceIds.length:0),0),
    budget:{currency:"EUR",hardCapEur:cap,spentEur:spent,proposedSpendEur:proposed},
    humanApprovalAuthenticated:false,paidCallsEnabled:false,
    publishingEnabled:false,realBrandDataAccessPerformed:false,
    message:"Readiness checking only. This command never contacts a model, participant, brand or publishing provider."
  };
}

function main() {
  const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),"..");
  const manifest=JSON.parse(fs.readFileSync(path.join(root,"evaluations/wondel-five-skills/manifest.json"),"utf8"));
  const at=process.argv.indexOf("--participants");
  const participants=at>=0&&process.argv[at+1]?
    JSON.parse(fs.readFileSync(process.argv[at+1],"utf8")):[];
  const budget={currency:"EUR",hardCapEur:0,proposedSpendEur:0,spentEur:0,
    providerBudgetEnforcementVerified:false,approval:null};
  const result=checkPilotReadiness(manifest,participants,budget);
  console.log(JSON.stringify(result,null,2));
  // Expected BLOCKED status is informational for this explicitly unrun pilot; never turn it into a false green readiness claim.
}
if(process.argv[1] && path.resolve(process.argv[1])===fileURLToPath(import.meta.url)){
  try{main();}catch(e){console.error("Pilot readiness error: "+e.message);process.exitCode=1;}
}
