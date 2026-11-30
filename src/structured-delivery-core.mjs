// Receive owner-pinned local source files. No host execution of candidate code, no Git effect.
import {createHash,randomUUID} from 'node:crypto';
import {spawn} from 'node:child_process';
import {readFileSync,lstatSync,realpathSync,mkdirSync,mkdtempSync,rmSync,writeFileSync} from 'node:fs';
import {dirname,join,resolve,basename} from 'node:path';
import {tmpdir} from 'node:os';
import {isDeepStrictEqual as eq} from 'node:util';
import {stageJob} from './staging.mjs';
import {sandboxArgs} from './sandbox.mjs';
import {parseWorkerRows} from './worker-protocol.mjs';
import {normalizeStructuredData as norm,sealStructuredEvidence} from './structured-evidence.mjs';
import {sealStructuredIntent} from './structured-intent.mjs';
import {runStructuredAgent,replayStructuredAgent} from './structured-agent.mjs';
import {validateSeverity,quantifyStructuredSeverity} from './structured-severity.mjs';
import {validateSentinelOptions} from './structured-sentinel.mjs';
import {validateAdviser} from './structured-adviser.mjs';
import {validateGoal} from './structured-pareto.mjs';
import {validateOptimization} from './structured-goal-optimal.mjs';
import {validateStructure} from './structured-invariant.mjs';
import {validateArm} from './i80-arms.mjs';
import {validateJoint} from './structured-joint-design.mjs';
const need=(x,m)=>{if(!x)throw Error(m);};
const sha=x=>createHash('sha256').update(x).digest('hex');
const hash=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x);
const exact=(x,k)=>x&&typeof x==='object'&&!Array.isArray(x)&&eq(Object.keys(x).sort(),k.slice().sort());
const int=(x,a,b)=>Number.isSafeInteger(x)&&x>=a&&x<=b;
const U={status:'unavailable'};
function read(path,max,pin){
 const p=resolve(path),s=lstatSync(p);
 need(s.isFile()&&!s.isSymbolicLink()&&realpathSync(p)===p&&s.size>0&&s.size<=max,'regular bounded canonical input required');
 const b=readFileSync(p);need(b.length<=max&&hash(pin)&&sha(b)===pin,'input digest mismatch');
 const t=b.toString('utf8');need(Buffer.from(t).equals(b),'input UTF-8');return t;
}
function json(raw){const v=JSON.parse(raw);norm(v);return v;}
function artifact(dir,p,max){
 need(exact(p,['file','sha256'])&&typeof p.file==='string'&&/^[A-Za-z0-9][A-Za-z0-9._-]{0,119}$/.test(p.file)&&basename(p.file)===p.file&&hash(p.sha256),'artifact pin');
 return read(join(dir,p.file),max,p.sha256);
}
export function validateDeliveryOptions(request,{rich,priorities}){
 const v3=rich,v2=priorities;
 const o=request.options,joint=v3&&o?.policyVersion===9,comparison=v3&&o?.policyVersion===8,structural=joint||comparison||v3&&o?.policyVersion===7,optimal=structural||v3&&o?.policyVersion===6,pareto=optimal||v3&&o?.policyVersion===5,adaptive=pareto||v3&&o?.policyVersion===4,hybrid=adaptive||v3&&o?.policyVersion===3;
 need(exact(o,joint?['budget','batch','maxModelCalls','salt','policyVersion','priorities','sentinels','adviser','goal','optimization','structure','joint']:comparison?['budget','batch','maxModelCalls','salt','policyVersion','priorities','sentinels','adviser','goal','optimization','structure','arm']:structural?['budget','batch','maxModelCalls','salt','policyVersion','priorities','sentinels','adviser','goal','optimization','structure']:optimal?['budget','batch','maxModelCalls','salt','policyVersion','priorities','sentinels','adviser','goal','optimization']:pareto?['budget','batch','maxModelCalls','salt','policyVersion','priorities','sentinels','adviser','goal']:adaptive?['budget','batch','maxModelCalls','salt','policyVersion','priorities','sentinels','adviser']:hybrid?['budget','batch','maxModelCalls','salt','policyVersion','priorities','sentinels']:v2?['budget','batch','maxModelCalls','salt','policyVersion','priorities']:['budget','batch','maxModelCalls','salt'])&&int(o.budget,1,16)&&int(o.batch,1,8)&&int(o.maxModelCalls,0,4)&&typeof o.salt==='string'&&o.salt.length<=100,'delivery budget');
 need(request.mode==='deterministic'?o.maxModelCalls===0:o.maxModelCalls>0,'delivery inference mode');
 if(v2){
  need((o.policyVersion===2||hybrid)&&Array.isArray(o.priorities),'delivery priority policy');
  if(hybrid)validateSentinelOptions(o.sentinels);
  if(adaptive)need(o.sentinels.alphaDenominator<=500,'joint risk denominator');
  if(optimal){validateOptimization(o.optimization);need(o.batch<=4,'optimization batch bound');}
  if(structural)validateStructure(o.structure);
  if(comparison)validateArm(o);
  if(joint)validateJoint(o.joint);
 }
}
export async function localDocker(args,{signal,timeout=15000,max=128*1024}={}){
 signal?.throwIfAborted();
 return new Promise((resolve,reject)=>{
  const p=spawn('docker',['--host','unix:///var/run/docker.sock',...args],{stdio:['ignore','pipe','pipe'],env:{PATH:process.env.PATH,HOME:process.env.HOME,LANG:'C'}});
  let reason=null,size=0;const out=[],err=[];
  const kill=r=>{if(!reason){reason=r;p.kill('SIGKILL');}};
  const abort=()=>kill('cancelled');
  const timer=setTimeout(()=>kill('timeout'),timeout);
  const finish=()=>{clearTimeout(timer);signal?.removeEventListener('abort',abort);};
  signal?.addEventListener('abort',abort,{once:true});if(signal?.aborted)abort();
  const append=(a,b)=>{if(!reason){size+=b.length;if(size>max)kill('output bound');else a.push(b);}};
  p.stdout.on('data',b=>append(out,b));p.stderr.on('data',b=>append(err,b));
  p.on('error',e=>{finish();reject(e);});
  p.on('close',code=>{
   finish();if(reason||!int(code,0,255)){reject(Error(reason??'Docker termination unknown'));return;}
   const raw=Buffer.concat(out),stderr=Buffer.concat(err);
   if(!Buffer.from(raw.toString('utf8')).equals(raw)||!Buffer.from(stderr.toString('utf8')).equals(stderr)){reject(Error('Docker output encoding'));return;}
   resolve({exitCode:code,stdout:raw.toString('utf8'),stderr:stderr.toString('utf8')});
  });
 });
}
export function decodeStructuredWorker(raw,plan){
 return parseWorkerRows(raw,plan.length).map((r,i)=>{
  let observation=U;
  if(r.ok&&typeof r.value==='string'){
   try{
    const v=JSON.parse(r.value);
    need(JSON.stringify(v)===r.value,'noncanonical worker value');
    observation={status:'observed',value:norm(v)};
   }catch{}
  }
  return {caseId:plan[i].caseId,observation};
 });
}

// A delivery format supplies its own request and response rules, independent of execution.
export function createDeliveryProtocol({versions,rich,validateRequest,checkModelResponse,requestKey,filesFor}){
function loadStructuredDelivery(path,requestSha){
 const raw=read(path,65536,requestSha),request=json(raw),dir=dirname(resolve(path));
 validateRequest(request);const o=request.options;
 const sources={base:artifact(dir,request.base,65536),head:artifact(dir,request.head,65536)};
 need(request.base.sha256!==request.head.sha256,'distinct sources required');
 const contractText=artifact(dir,request.contract,128*1024),intentText=request.intent===null?null:artifact(dir,request.intent,128*1024);
 const contract=json(contractText),intent=intentText===null?null:json(intentText);
 if(rich(request))validateSeverity(request.severity,contract);
 const files=filesFor(request);
 const adapterFiles=Object.fromEntries(files.map(m=>[m,sha(readFileSync(new URL('./'+m,import.meta.url)))]));
 const worker=readFileSync(new URL('./structured-worker.mjs',import.meta.url),'utf8');
 need(sha(worker)===adapterFiles['structured-worker.mjs'],'worker snapshot drift');
 const placeholder={baseSha256:sha(sources.base),headSha256:sha(sources.head),adapterSha256:sha(JSON.stringify(adapterFiles)),environmentSha256:'0'.repeat(64)};
 sealStructuredEvidence(contract,placeholder,[]);
 need(contract.cases.length<=64&&o.budget<=contract.cases.length,'delivery scenario bound');
 if(request.version>=2)need(o.priorities.length===contract.cases.length&&o.priorities.every((x,i)=>exact(x,['caseId','impact','estimatedCost'])&&x.caseId===contract.cases[i].id&&int(x.impact,1,1000)&&int(x.estimatedCost,1,1000)),'delivery priority entries');
 if(o.policyVersion>=4)validateAdviser(o.adviser,contract.cases);
 if(o.policyVersion>=5){validateGoal(o.goal,contract.cases);need(o.adviser.models.every(m=>m.id!=='NEW'&&!m.id.startsWith('invented-')),'reserved invention identity');}
 if(intent){sealStructuredIntent(intent,placeholder,[]);need(eq(norm(intent.cases.map(c=>[c.id,c.input])),norm(contract.cases.map(c=>[c.id,c.input]))),'delivery intent cases');}
 return {request,requestRaw:raw,requestSha,contract,contractText,intent,intentText,sources,worker,adapterFiles,placeholder};
}
async function runStructuredDelivery(d,propose,{signal,docker=localDocker,milestone,planAudit,roundAudit}={}){
 const {request,sources,worker,contract,intent,adapterFiles}=d;
 const started=performance.now();
 const img=await docker(['image','inspect','--format','{{.Id}}',request.image],{signal,timeout:10000});
 need(img.exitCode===0&&img.stdout.trim()===request.image,'installed image identity');
 const version=await docker(['version','--format','{{.Server.Version}}'],{signal,timeout:10000});
 need(version.exitCode===0&&version.stdout.trim().length>0&&version.stdout.length<=256,'local Docker identity');
 const environment={image:request.image,dockerServer:version.stdout.trim(),hostNode:process.version,platform:process.platform,arch:process.arch};
 const context={...d.placeholder,environmentSha256:sha(JSON.stringify(environment))};
 const executions=[];let unsafe=false,firstExecution=false;
 async function observe(req,abort){
  need(!unsafe&&!abort?.aborted,'execution unavailable');
  const {plan,...binding}=req;
  need(req.sourceSha256===sha(sources[req.role])&&req.adapterSha256===context.adapterSha256&&req.environmentSha256===context.environmentSha256&&req.planSha256===sha(JSON.stringify(plan)),'adapter binding');
  const dir=mkdtempSync(join(tmpdir(),'falsify-structured-')),name='falsify-'+randomUUID();
  const entry={binding,plan,container:name,workerSha256:sha(worker),image:request.image,started:false,admitted:false,raw:null,cleanupObserved:false,elapsedMs:null};
  executions.push(entry);const t=performance.now();let decoded=null;
  try{
   stageJob(dir,{source:sources[req.role],worker,inputs:plan.map(p=>p.input)});
   const args=sandboxArgs({name,dir,image:request.image});abort?.throwIfAborted();
   if(!firstExecution){milestone?.('execution',{binding,plan,workerSha256:entry.workerSha256,image:request.image});firstExecution=true;}
   entry.started=true;
   const result=await docker(args,{signal:abort,timeout:15000,max:64*1024});
   entry.raw=result;
   if(result.exitCode===0)decoded=decodeStructuredWorker(result.stdout,plan);
  }catch(e){entry.failure=String(e.message).slice(0,300);}
  finally{
   try{
    if(entry.started){
     try{await docker(['rm','-f',name],{timeout:5000});}catch{}
     const list=await docker(['ps','-a','--format','{{.Names}}'],{timeout:5000,max:256*1024});
     entry.cleanupObserved=list.exitCode===0&&!list.stdout.split(/\r?\n/).includes(name);
    }else entry.cleanupObserved=true;
   }catch{}
   if(entry.cleanupObserved)rmSync(dir,{recursive:true,force:true});
   else{unsafe=true;entry.stagingRetained=dir;}
   entry.elapsedMs=Math.round(performance.now()-t);
  }
  if(!entry.cleanupObserved||abort?.aborted||decoded===null)throw Error('complete worker observation unavailable');
  entry.admitted=true;
  return {...binding,exitCode:0,stdout:JSON.stringify(decoded)+'\n'};
 }
 const modelRequests=new Set();
 const boundPropose=request.version>=2&&propose?async(messages,abort)=>{
  const r=await propose(messages,abort);checkModelResponse(request,r);
  const id=requestKey(request,r);if(id!==null){need(!modelRequests.has(id),'delivery duplicate model request');modelRequests.add(id);}
  return r;
 }:propose;
 const result=await runStructuredAgent(contract,context,request.options,observe,boundPropose,{intent,signal,milestone,planAudit,roundAudit});
 const decisionMs=Math.round(performance.now()-started);
 const replayStart=performance.now();
 replayStructuredAgent(result.raw,{expectedDigest:result.digest,expectedContract:contract,expectedContext:context,expectedIntent:intent});
 const replayMs=Math.round(performance.now()-replayStart);
 const packet={version:request.version,kind:'STRUCTURED_SOURCE_DELIVERY',requestSha256:d.requestSha,requestRaw:d.requestRaw,contractText:d.contractText,intentText:d.intentText,sourcePins:{base:sha(sources.base),head:sha(sources.head)},adapterFiles,environment,agentRaw:result.raw,agentDigest:result.digest,executions,cleanupObserved:!unsafe,measurements:{decisionMs,replayMs,monetaryCost:'not measured'},integrationAuthorized:false};
 if(rich(request))packet.severity=quantifyStructuredSeverity(request.severity,result.report);
 const raw=JSON.stringify(packet)+'\n';need(Buffer.byteLength(raw)<=16*1024*1024,'delivery packet size');
 const report=verifyStructuredDelivery(raw,{expectedDigest:sha(raw),expectedRequestSha256:d.requestSha,expectedContract:contract,expectedIntent:intent});
 return {raw,digest:sha(raw),report,executionAuthenticated:false,integrationAuthorized:false};
}
function verifyStructuredDelivery(raw,{expectedDigest,expectedRequestSha256,expectedContract,expectedIntent}={}){
 need(typeof raw==='string'&&Buffer.byteLength(raw)<=16*1024*1024&&raw.endsWith('\n'),'delivery receipt size');
 const digest=sha(raw);if(expectedDigest!==undefined)need(digest===expectedDigest,'delivery external digest');
 const p=JSON.parse(raw);need(JSON.stringify(p)+'\n'===raw&&versions.includes(p.version)&&p.kind==='STRUCTURED_SOURCE_DELIVERY'&&p.integrationAuthorized===false,'delivery packet');
 if(expectedRequestSha256!==undefined)need(p.requestSha256===expectedRequestSha256,'delivery request digest');
 need(typeof p.requestRaw==='string'&&sha(p.requestRaw)===p.requestSha256,'delivery request bytes');
 const request=json(p.requestRaw);
 need(p.version===request.version,'delivery version binding');
 if(p.version>=2)validateRequest(request);
 need(p.sourcePins.base===request.base.sha256&&p.sourcePins.head===request.head.sha256&&p.environment.image===request.image,'delivery request pins');
 need(typeof p.contractText==='string'&&sha(p.contractText)===request.contract.sha256,'delivery contract bytes');
 const contract=json(p.contractText);
 const intent=p.intentText===null?null:json(p.intentText);
 need(request.intent===null?p.intentText===null:typeof p.intentText==='string'&&sha(p.intentText)===request.intent.sha256,'delivery intent bytes');
 if(expectedContract!==undefined)need(eq(norm(expectedContract),norm(contract)),'delivery contract pin');
 if(expectedIntent!==undefined)need(eq(norm(expectedIntent),norm(intent)),'delivery intent pin');
 const context={baseSha256:p.sourcePins.base,headSha256:p.sourcePins.head,adapterSha256:sha(JSON.stringify(p.adapterFiles)),environmentSha256:sha(JSON.stringify(p.environment))};
 const a=replayStructuredAgent(p.agentRaw,{expectedDigest:p.agentDigest,expectedContext:context,expectedContract:contract,expectedIntent:intent});
 const agent=JSON.parse(p.agentRaw);need(eq(agent.options,norm(request.options)),'delivery options');
 if(p.version>=2){
  const ids=new Set();
  for(const event of agent.events)if(event.proposal.status==='RESPONSE'){
   checkModelResponse(request,event.proposal);
   const id=requestKey(request,event.proposal);if(id!==null){need(!ids.has(id),'delivery duplicate model request');ids.add(id);}
  }
 }
 const expected=[];
 for(const event of agent.events){
  const c=JSON.parse(event.campaign),plan=c.contract.cases.map(x=>({caseId:x.id,input:x.input}));
  for(const attempt of c.attempts){
   const role=attempt.role;
   const binding={role,sourceSha256:context[role+'Sha256'],adapterSha256:context.adapterSha256,environmentSha256:context.environmentSha256,planSha256:sha(JSON.stringify(plan))};
   expected.push({attempt,binding,plan});
  }
 }
 need(Array.isArray(p.executions)&&p.executions.length<=32&&p.cleanupObserved===p.executions.every(e=>e.cleanupObserved===true),'delivery cleanup inventory');
 const seen=new Set(),matched=new Set();let last=-1;
 for(const e of p.executions){
  const index=expected.findIndex((x,i)=>i>last&&eq(x.binding,e.binding)&&eq(x.plan,e.plan));
  need(index>=0&&typeof e.admitted==='boolean'&&typeof e.cleanupObserved==='boolean'&&e.workerSha256===p.adapterFiles['structured-worker.mjs']&&e.image===p.environment.image&&/^falsify-[a-zA-Z0-9-]+$/.test(e.container)&&!seen.has(e.container),'delivery worker binding');
  last=index;seen.add(e.container);
  const attempt=expected[index].attempt;
  if(e.admitted){
   need(e.started===true&&e.raw?.exitCode===0&&e.cleanupObserved===true&&attempt.status==='RECEIPT','delivery admitted worker');
   const decoded=decodeStructuredWorker(e.raw.stdout,e.plan);
   const receipt={...e.binding,exitCode:0,stdout:JSON.stringify(decoded)+'\n'};
   need(eq(attempt.receipt,receipt),'raw worker receipt mismatch');matched.add(index);
  }else need(attempt.status!=='RECEIPT','unadmitted worker used');
 }
 need(expected.every((x,i)=>x.attempt.status!=='RECEIPT'||matched.has(i)),'missing raw worker receipt');
 if(rich(request))need(eq(p.severity,quantifyStructuredSeverity(request.severity,a.report)),'delivery severity replay mismatch');
 return {decision:a.report.decision,terminal:a.terminal,evidence:a.report.evidence.result,intent:a.report.intent?.result??null,observedCases:a.observedCases,modelAttempts:a.modelAttempts,...(p.version>=2?{planning:a.report.planning,modelBinding:request.modelBinding}:{}),...(rich(request)?{severity:p.severity}:{}),cleanupObserved:p.cleanupObserved,measurements:p.measurements,integrity:expectedDigest===undefined?'SELF_HASH_ONLY':'EXTERNAL_DIGEST_MATCH',executionAuthenticated:false,integrationAuthorized:false};
}

 return {loadStructuredDelivery,runStructuredDelivery,verifyStructuredDelivery};
}
