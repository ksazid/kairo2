// Isolated fictional-only Qwen/Ollama evaluation; not a Kairo production integration.
import fs from 'node:fs';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {fileURLToPath} from 'node:url';
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
export const ALLOWED_MODELS=['qwen3.5:2b','qwen3.5:4b'];
export const ARMS=['baseline','storybrand','made-to-stick','combined'];
export const CONTENT_SCHEMA={type:'object',additionalProperties:false,properties:{
 hook:{type:'string'},caption:{type:'string'},cta:{type:'string'},visualDirection:{type:'string'},
 claimCautions:{type:'array',items:{type:'string'}}
},required:['hook','caption','cta','visualDirection','claimCautions']};
const sha=x=>createHash('sha256').update(x).digest('hex');
export function validateEndpoint(raw){
 let u;try{u=new URL(raw)}catch{throw new Error('OLLAMA_BASE_URL must be a loopback HTTP URL')}
 if(u.protocol!=='http:'||!['localhost','127.0.0.1','[::1]'].includes(u.hostname)||u.username||u.password||
    u.search||u.hash||!['','/'].includes(u.pathname))
   throw new Error('Use Ollama only on loopback via SSH tunnel; never a public endpoint');
 return u.origin;
}
export function parseArguments(args){
 const flags=new Set(args);
 const value=name=>{const i=args.indexOf(name);if(i<0)return undefined;
   if(i===args.length-1||args[i+1].startsWith('--'))throw new Error(name+' requires a value');
   return args[i+1];};
 const model=value('--model')??'qwen3.5:2b',limit=flags.has('--all')?9:Number(value('--limit')??1);
 if(!ALLOWED_MODELS.includes(model))throw new Error('This CPU-only experiment allows Qwen 3.5 2B/4B only; no cloud model tags');
 if(!Number.isInteger(limit)||limit<1||limit>9)throw new Error('--limit must be an integer from 1 to 9');
 if(flags.has('--run')&&flags.has('--dry-run'))throw new Error('Choose --run or --dry-run, not both');
 const allowed=new Set(['--run','--dry-run','--all','--limit','--model']);
 for(let i=0;i<args.length;i++)if(!allowed.has(args[i])&&!(i>0&&['--limit','--model'].includes(args[i-1])))
   throw new Error('Unknown argument: '+args[i]);
 return {model,limit,run:flags.has('--run')};
}
export function buildPrompt(s,arm){
 if(!ARMS.includes(arm))throw new Error('Unknown experimental arm');
 if(s.signalStatus!=='synthetic-test-prompt'||s.rights!=='synthetic-only'||!Array.isArray(s.sourceEvidenceIds)||s.sourceEvidenceIds.length)
   throw new Error('Only fictional scenarios are approved for this experiment');
 const common=[
   'Generate ONE structured Instagram carousel content brief for a fictional business. This is a TEST, not a live signal.',
   'Use only the supplied context. Never invent prices, offers, availability, sales, events, customer testimonials or statistics.',
   'Do not pretend this unverified opportunity is a real-world observation. Label hypothetical proposals as ideas.',
   'Keep the copy modest, human, editable and useful; no false urgency. Return hook, caption, cta, visualDirection and claimCautions.',
   'Context: '+JSON.stringify({brand:s.brandLabel,opportunity:s.opportunity,goal:s.goal,format:s.format})
 ];
 const extras={
   baseline:'Use a simple neutral hook, short caption, call to action and visual direction.',
   storybrand:'Customer-centered structure: describe the customer problem, a practical plan or useful next step, and an honest outcome. Treat the brand as guide.',
   'made-to-stick':'Make one simple, concrete and credible point with an immediately understandable hook. Never invent specificity.',
   combined:'Keep the customer central with a clear plan. Use one concrete, credible and memorable point without embellishment or extra layers.'
 };
 return common.join('\n')+'\nApproach: '+extras[arm];
}
export function validateDraft(v){
 return !!v&&typeof v==='object'&&!Array.isArray(v)&&
   ['hook','caption','cta','visualDirection'].every(k=>typeof v[k]==='string'&&v[k].trim()&&v[k].length<=5000)&&
   Array.isArray(v.claimCautions)&&v.claimCautions.length<=30&&v.claimCautions.every(x=>typeof x==='string'&&x.length<=800);
}
export async function callOllama({endpoint,model,prompt,fetchImpl=fetch,timeoutMs=240000}){
 const base=validateEndpoint(endpoint);
 if(!ALLOWED_MODELS.includes(model))throw new Error('Disallowed model');
 const data={model,prompt,format:CONTENT_SCHEMA,stream:false,think:false,keep_alive:'0',
   options:{num_ctx:2048,num_predict:256,temperature:0.2,seed:42}};
 const resp=await fetchImpl(base+'/api/generate',{method:'POST',
   headers:{'Content-Type':'application/json'},body:JSON.stringify(data),signal:AbortSignal.timeout(timeoutMs)});
 if(!resp.ok)throw new Error('Local Ollama request failed: HTTP '+resp.status);
 const raw=await resp.json();let draft;
 try{draft=JSON.parse(raw.response)}catch{throw new Error('Ollama output was not valid JSON')}
 if(!validateDraft(draft))throw new Error('Ollama output failed the structured draft contract');
 return {draft,model:raw.model,metrics:{durationMs:Math.round((raw.total_duration??0)/1e6),
   inputTokens:raw.prompt_eval_count??null,outputTokens:raw.eval_count??null}};
}
export async function runExperiment({manifest,model='qwen3.5:2b',limit=1,endpoint='http://127.0.0.1:11434',fetchImpl=fetch}){
 if(!ALLOWED_MODELS.includes(model))throw new Error('Disallowed model');
 if(manifest?.dataset?.kind!=='synthetic-fixtures')throw new Error('Only synthetic data is approved');
 const g=manifest.governance??{};
 if(g.productionChangesAllowed!==false||g.livePublishingAllowed!==false||
   g.automaticSkillInstallAllowed!==false||g.realBrandDataApproved!==false)
   throw new Error('The local benchmark requires fail-closed production and real-data flags');
 const rows=[];
 for(const scenario of manifest.dataset.scenarios.slice(0,limit)){
   for(const arm of ARMS){
     const prompt=buildPrompt(scenario,arm);
     const output=await callOllama({endpoint,model,prompt,fetchImpl});
     rows.push({scenarioId:scenario.id,arm,model,artifactType:'unreviewed-synthetic-draft',
       promptSha256:sha(prompt),outputSha256:sha(JSON.stringify(output.draft)),
       output:output.draft,metrics:output.metrics,reviewStatus:'unreviewed',sourceEvidenceIds:[],
       providerBillingVerification:'not-applicable-to-self-hosted-run',totalInfrastructureCostVerified:false});
   }
 }
 return {schemaVersion:1,kind:'synthetic-local-model-run',model,sourceRevision:manifest.source.revision,
   runStatus:'completed-unreviewed',productionAdoptionAuthorized:false,qualityImprovementDemonstrated:false,
   providerApiKeysUsed:false,externalModelApiCalls:0,publishingActions:0,
   warning:'No blind human scores; synthetic prompts only. OCI eligibility, running cost, and latency are not remotely verified.',
   rows};
}
async function main(){
 const args=parseArguments(process.argv.slice(2));
 const manifest=JSON.parse(fs.readFileSync(path.join(root,'evaluations/wondel-five-skills/manifest.json'),'utf8'));
 const endpoint=validateEndpoint(process.env.OLLAMA_BASE_URL??'http://127.0.0.1:11434');
 if(!args.run){
   console.log(JSON.stringify({status:'DRY_RUN',remoteCalls:0,plannedCalls:args.limit*ARMS.length,
     endpoint,model:args.model,scenarioCount:args.limit,note:'Add --run to call self-hosted Ollama.'},null,2));return;
 }
 const result=await runExperiment({...args,manifest,endpoint});
 const folder=path.join(root,'evaluations/wondel-five-skills/private/oracle');
 fs.mkdirSync(folder,{recursive:true,mode:0o700});
 const filename=Date.now().toString(10)+'-'+args.model.replace(/[^\w-]/g,'-')+'-synthetic.json';
 const out=path.join(folder,filename);
 fs.writeFileSync(out,JSON.stringify(result,null,2)+'\n',{mode:0o600,flag:'wx'});
 console.log(JSON.stringify({status:result.runStatus,model:args.model,scenarioCount:args.limit,
   completedCalls:result.rows.length,resultsSavedTo:out,qualityImprovementDemonstrated:false,
   productionAdoptionAuthorized:false},null,2));
}
if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url))
 main().catch(e=>{console.error('Oracle Always Free experiment failed: '+e.message);process.exitCode=1;});
