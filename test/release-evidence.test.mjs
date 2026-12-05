import assert from "node:assert/strict";
import { test } from "node:test";
import { verifyReleaseEvidence } from "../scripts/verify-release-evidence.mjs";
const sha="a".repeat(40), other="b".repeat(40), repo="org/kairo";
const files=["ci.yml","security.yml","certify.yml","e2e.yml"];
const args={requestedSha:sha,mainSha:sha,runSha:sha,repo};
const run=(id,change={})=>({id,head_sha:sha,head_branch:"main",event:"push",head_repository:{full_name:repo},status:"completed",conclusion:"success",...change});
function readWith(change=()=>undefined) {
  return async path=>{
    for(const [index,name] of files.entries()) {
      if(path.includes("/workflows/"+name+"/runs")) return change(name) ?? {workflow_runs:[run(index+1)]};
    }
    const match = /\/runs\/(\d+)\/artifacts\?name=([^&]+)/.exec(path);
    assert.ok(match);
    const id=Number(match[1]),name=match[2];
    return change(name) ?? {artifacts:[{id:id*10,name,expired:false,size_in_bytes:100,workflow_run:{id,head_sha:sha,head_branch:"main"}}]};
  };
}
test("exact four main workflow results and artifacts certify the revision",async()=>{
  const results=await verifyReleaseEvidence({...args,read:readWith()});
  assert.equal(results.length,4);
  assert.deepEqual(results.map(e=>e.artifacts.length),[0,0,1,2]);
});
test("rejects malformed, stale, and differently dispatched revisions before querying",async()=>{
  const read=()=>assert.fail("no external queries should have occurred");
  await assert.rejects(verifyReleaseEvidence({...args,requestedSha:"main",read}),/40-character/);
  await assert.rejects(verifyReleaseEvidence({...args,mainSha:other,read}),/must match/);
  await assert.rejects(verifyReleaseEvidence({...args,runSha:other,read}),/must match/);
});
test("rejects newer missing, failed, or incomplete exact checks even if an earlier run passed",async()=>{
  for(const [status,conclusion] of [["in_progress",null],["completed","failure"]]) {
    const read=readWith(name=>name==="security.yml"?{workflow_runs:[run(2),run(9,{status,conclusion})]}:undefined);
    await assert.rejects(verifyReleaseEvidence({...args,read}),/Security/);
  }
  const read=readWith(name=>name==="ci.yml"?{workflow_runs:[run(1,{event:"pull_request"}),run(2,{head_sha:other})]}:undefined);
  await assert.rejects(verifyReleaseEvidence({...args,read}),/PES CI/);
});
test("rejects expired, other-revision, and missing browser evidence",async()=>{
  const wrong=[
    {artifacts:[]},
    {artifacts:[{name:"webkit-fixture-"+sha,expired:true,size_in_bytes:5,workflow_run:{id:4,head_sha:sha,head_branch:"main"}}]},
    {artifacts:[{name:"webkit-fixture-"+sha,expired:false,size_in_bytes:5,workflow_run:{id:4,head_sha:other,head_branch:"main"}}]}
  ];
  for (const result of wrong) {
    const read=readWith(name=>name==="webkit-fixture-"+sha?result:undefined);
    await assert.rejects(verifyReleaseEvidence({...args,read}),/webkit-fixture/);
  }
});
