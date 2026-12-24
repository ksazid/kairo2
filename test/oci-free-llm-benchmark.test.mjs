import test from 'node:test';
import assert from 'node:assert/strict';
import {ARMS,parseArguments,validateEndpoint,buildPrompt,validateDraft,callOllama,runExperiment}
 from '../scripts/oci-free-llm-benchmark.mjs';
const m={source:{revision:'a'.repeat(40)},dataset:{kind:'synthetic-fixtures',scenarios:[
 {id:'S01',brandLabel:'Fictional café',opportunity:'Test only',goal:'No claims',format:'instagram-carousel',
 signalStatus:'synthetic-test-prompt',rights:'synthetic-only',sourceEvidenceIds:[]}
]},governance:{productionChangesAllowed:false,livePublishingAllowed:false,automaticSkillInstallAllowed:false,realBrandDataApproved:false}};
const draft={hook:'A simple topic',caption:'This is a fictional example.',cta:'What would you like to learn?',
 visualDirection:'Use a simple image.',claimCautions:[]};
test('dry-run is default and remote/cloud model tags are rejected',()=>{
 assert.deepEqual(parseArguments([]),{model:'qwen3.5:2b',limit:1,run:false});
 assert.throws(()=>parseArguments(['--model','qwen3.5:9b']),/allows/);
 assert.throws(()=>parseArguments(['--model','qwen3.5:2b:cloud']),/allows/);
 assert.throws(()=>parseArguments(['--limit','0']),/integer/);
});
test('only loopback Ollama endpoint allowed',()=>{
 assert.equal(validateEndpoint('http://127.0.0.1:11434'),'http://127.0.0.1:11434');
 for(const url of ['http://0.0.0.0:11434','http://192.168.1.20:11434','https://127.0.0.1:11434',
  'http://admin:secret@localhost:11434','http://localhost:11434/evil'])
 assert.throws(()=>validateEndpoint(url),/loopback/);
});
test('four prompts retain identical fictional business grounding',()=>{
 assert.equal(ARMS.length,4);
 for(const arm of ARMS){const p=buildPrompt(m.dataset.scenarios[0],arm);
   assert.match(p,/Fictional café/);assert.match(p,/Never invent/);}
 assert.throws(()=>buildPrompt({...m.dataset.scenarios[0],signalStatus:'live'},'baseline'),/fictional/);
});
test('structured drafts reject missing or malformed fields',()=>{
 assert.equal(validateDraft(draft),true);
 assert.equal(validateDraft({...draft,cta:''}),false);
 assert.equal(validateDraft({...draft,claimCautions:'bad'}),false);
});
test('only loopback requests; four draft arms use fixed options',async()=>{
 const calls=[];const mock=async(url,opts)=>{
   calls.push({url,body:JSON.parse(opts.body)});
   return {ok:true,json:async()=>({model:'qwen3.5:2b',response:JSON.stringify(draft),
     total_duration:1230000000,prompt_eval_count:22,eval_count:24})};
 };
 const r=await runExperiment({manifest:m,model:'qwen3.5:2b',limit:1,fetchImpl:mock});
 assert.equal(r.rows.length,4);
 assert.equal(r.qualityImprovementDemonstrated,false);
 assert.equal(r.externalModelApiCalls,0);
 assert.equal(r.publishingActions,0);
 assert.ok(calls.every(c=>c.url==='http://127.0.0.1:11434/api/generate'&&
   c.body.stream===false&&c.body.think===false));
});
test('failed provenance, bad output and unapproved real data fail closed',async()=>{
 await assert.rejects(runExperiment({manifest:{...m,governance:{...m.governance,realBrandDataApproved:true}}}),/fail-closed/);
 await assert.rejects(callOllama({endpoint:'http://127.0.0.1:11434',model:'qwen3.5:2b',
   prompt:'synthetic',fetchImpl:async()=>({ok:true,json:async()=>({response:'not json'})})}),/not valid JSON/);
});
