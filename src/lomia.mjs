// Standalone public CLI. Only a user-pinned configuration selects inference.
import {createHash} from 'node:crypto';
import {readFileSync,openSync,closeSync,fstatSync,constants,realpathSync,mkdirSync,mkdtempSync,rmSync,writeFileSync,appendFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {resolve,join,dirname} from 'node:path';
import {pathToFileURL} from 'node:url';
import {validateProductJob,validateProductConfig,compileProductDelivery} from './product-profiles.mjs';
import {InferenceError} from './inference-config.mjs';
import {assessProductDocument,verifyProductIntake} from './product-intake.mjs';
import {discoverSemantic,verifySemantic} from './semantic-hypotheses.mjs';
import {createInferenceClient} from './inference-http.mjs';
import {loadProductDelivery,runProductDelivery,verifyProductDelivery} from './product-delivery.mjs';
import {createCapture,verifyCaptureEvidence} from './structured-capture.mjs';
const sha=x=>createHash('sha256').update(x).digest('hex');
const hash=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x);
const need=(v,m)=>{if(!v)throw new InferenceError(m);};
const json=x=>JSON.stringify(x)+'\n';
function readPinned(path,pin,max){
 const p=resolve(path);need(realpathSync(p)===p&&hash(pin),'PINNED_CANONICAL_INPUT');
 const fd=openSync(p,constants.O_RDONLY|constants.O_NOFOLLOW|constants.O_NONBLOCK);
 try{const s=fstatSync(fd);need(s.isFile()&&s.size>0&&s.size<=max,'INPUT_FILE_BOUND');const b=readFileSync(fd);need(b.length<=max&&sha(b)===pin,'INPUT_DIGEST_MISMATCH');return b;}finally{closeSync(fd);}
}
function decode(bytes){try{return JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(bytes));}catch{throw new InferenceError('INPUT_JSON_INVALID');}}
function prepareProductInputs({job,jobSha,config,configSha}){
 const j=validateProductJob(decode(readPinned(job,jobSha,65536)));
 const c=validateProductConfig(decode(readPinned(config,configSha,65536)));
 const dir=dirname(resolve(job)),artifacts=[j.base,j.head,j.contract,...(j.intent?[j.intent]:[])];
 const bytes=artifacts.map(p=>readPinned(join(dir,p.file),p.sha256,p===j.contract||p===j.intent?131072:65536));
 const contract=decode(bytes[2]),request=compileProductDelivery(j,c,contract);
 return {c,artifacts,bytes,request};
}
function stageProductInputs(staging,{artifacts,bytes,request}){
 const write=(path,data)=>writeFileSync(path,data,{flag:'wx',mode:0o600,flush:true});
 artifacts.forEach((p,i)=>write(join(staging,p.file),bytes[i]));
 const raw=json(request),requestSha=sha(raw),path=join(staging,'request.json');write(path,raw);
 return loadProductDelivery(path,requestSha);
}
// Validate exactly the same pinned bytes and delivery loader as run, without candidate execution.
export function checkProductJob(o){
 const prepared=prepareProductInputs(o);
 const dir=mkdtempSync(join(realpathSync(tmpdir()),'lomia-check-'));
 try{
  const d=stageProductInputs(dir,prepared),r=d.request;
  return {valid:true,scope:'offline-input-and-contract-validation',jobSha256:o.jobSha,configurationFileSha256:o.configSha,requestSha256:d.requestSha,profile:prepared.c.investigation.profile,mode:r.mode,caseCount:d.contract.cases.length,budget:r.options.budget,batch:r.options.batch,maxModelCalls:r.options.maxModelCalls,networkAccess:false,workerExecution:false,candidateExecution:false,integrationAuthorized:false};
 }finally{rmSync(dir,{recursive:true,force:true});}
}
export async function runLomia({job,jobSha,config,configSha,out},{signal,credential=null,fetcher=fetch,docker,captureOptions=null,investigationAudit,stopOnInferenceFailure=false}={}){
 const prepared=prepareProductInputs({job,jobSha,config,configSha}),{c}=prepared;
 // No full configuration, endpoint or credential is copied to a receipt.
 if(captureOptions!==null)need(captureOptions.ready===true&&c.inference!==null&&prepared.request.options.batch>=2&&prepared.request.options.budget>=2&&typeof captureOptions.writeLine==='function'&&/^[a-zA-Z0-9][a-zA-Z0-9_.-]{0,63}$/.test(captureOptions.runId??'')&&/^[a-f0-9]{40}$/.test(captureOptions.revision??''),'CAPTURE_ADMISSION');
 const root=resolve(out);mkdirSync(root,{mode:0o700});
 let capture=null,captureError=false;
 const emit=(stage,evidence)=>{if(!capture||captureError)return;try{capture.emit(stage,evidence);}catch{captureError=true;}};
 const write=(path,data)=>writeFileSync(path,data,{flag:'wx',mode:0o600,flush:true});
 const append=(name,event)=>appendFileSync(join(root,name),json({observedAt:new Date().toISOString(),...event}),{mode:0o600,flush:true});
 try{
  const staging=join(root,'input');mkdirSync(staging,{mode:0o700});
  const d=stageProductInputs(staging,prepared);
  if(captureOptions!==null){
   capture=createCapture({out:root,runId:captureOptions.runId,revision:captureOptions.revision,writeLine:line=>{appendFileSync(join(root,'capture-stream.ndjson'),line,{mode:0o600,flush:true});captureOptions.writeLine(line);}});
   emit('trigger',{requestSha256:d.requestSha});
   emit('delivery',{requestSha256:d.requestSha,sourcePins:{base:d.placeholder.baseSha256,head:d.placeholder.headSha256},adapterFiles:d.adapterFiles});
   emit('contract',{contractSha256:sha(d.contractText),intentSha256:d.intentText===null?null:sha(d.intentText)});
  }
  const localControl=new AbortController();
  const client=c.inference===null?null:createInferenceClient(c.inference,{credential,fetcher,onEvent:event=>{append('inference.ndjson',event);if(stopOnInferenceFailure&&event.event==='call-failed')localControl.abort();investigationAudit?.({kind:'inference',event});},onTelemetry:investigationAudit?event=>{append('inference-telemetry-private.ndjson',event);investigationAudit({kind:'inference-telemetry',event});}:undefined});
  need(c.inference!==null||credential===null,'UNEXPECTED_CREDENTIAL');
  const abort=AbortSignal.any([localControl.signal,...(signal?[signal]:[]),AbortSignal.timeout(c.campaignTimeoutMs)]);
  const propose=client===null?undefined:investigationAudit?async(messages,signal)=>{const promptSha256=sha(JSON.stringify(messages));append('prompts-private.ndjson',{promptSha256,messages});investigationAudit({kind:'prompt',promptSha256});return client.propose(messages,signal);}:client.propose;
  const r=await runProductDelivery(d,propose,{signal:abort,docker,milestone:capture?emit:undefined,planAudit:plan=>{append('investigation-private.ndjson',plan);investigationAudit?.({kind:'plan',plan});},roundAudit:investigationAudit?round=>{append('rounds-private.ndjson',round);investigationAudit({kind:'round',round});}:undefined});
  const packet=JSON.parse(r.raw),verdict=r.report.terminal==='CANCELLED'?'CANCELLED':r.report.decision;
  if(verdict!=='CANCELLED')emit('verdict',{verdict,agentDigest:packet.agentDigest,severity:packet.severity});
  if(r.report.cleanupObserved&&verdict!=='CANCELLED')emit('effect',{integrationAuthorized:false,cleanupObserved:true});
  write(join(root,'receipt.json'),r.raw);
  const agent=JSON.parse(packet.agentRaw),admitted=agent.events.filter(e=>e.selection.status==='ADMITTED').length;
  const report={...r.report,digest:r.digest,jobSha256:jobSha,configurationFileSha256:configSha,profile:c.investigation.profile,admittedModelProposals:admitted,inferenceUsage:client?.usage()??null,terminalReconciliationRequired:client!==null,physicalExecutionAuthenticated:false,integrationAuthorized:false};
  write(join(root,'finding.json'),json(report));
  if(capture){
   emit('receipt',{receiptSha256:r.digest});
   write(join(root,'capture-status.json'),json({complete:capture.complete&&!captureError,emitted:capture.emitted,interrupted:capture.interrupted||captureError,revision:captureOptions.revision,revisionIndependentlyVerified:false,receiptSha256:r.digest,executionAuthenticated:false}));
  }
  return {report,exitCode:r.report.terminal==='CANCELLED'?130:!r.report.cleanupObserved||client!==null&&admitted===0?3:r.report.decision==='REJECTED'?2:r.report.decision==='ACCEPTED_DECLARED_CASES'?0:3};
 }catch(e){
  write(join(root,'failure.json'),json({jobSha256:jobSha,configurationFileSha256:configSha,code:e instanceof InferenceError?e.code:'EXECUTION_REFUSED',terminalReconciliationRequired:c.inference!==null,integrationAuthorized:false}));
  throw e;
 }
}
export async function runLomiaIntake({kind,input,inputSha,config,configSha,out},{signal,credential=null,fetcher=fetch}={}){
 const bytes=readPinned(input,inputSha,16384),c=validateProductConfig(decode(readPinned(config,configSha,65536)));
 need(c.inference!==null,'INTAKE_MODEL_REQUIRED');
 const root=resolve(out);mkdirSync(root,{mode:0o700});
 const client=createInferenceClient(c.inference,{credential,fetcher,onEvent:event=>appendFileSync(join(root,'inference.ndjson'),json(event),{mode:0o600,flush:true})});
 const abort=AbortSignal.any([...(signal?[signal]:[]),AbortSignal.timeout(c.campaignTimeoutMs)]);
 const receipt=await assessProductDocument(kind,bytes,c.inference,client.propose,abort);
 writeFileSync(join(root,'receipt.json'),receipt.raw,{flag:'wx',mode:0o600,flush:true});
 return {report:receipt.report,exitCode:abort.aborted?130:receipt.report.modelStatus==='validated'?0:3};
}
function semanticInputs(o){
 const job=validateProductJob(decode(readPinned(o.job,o.jobSha,65536))),config=validateProductConfig(decode(readPinned(o.config,o.configSha,65536)));
 const pins=[job.base,job.head,job.contract,...(job.intent?[job.intent]:[])];
 const artifacts=pins.map((p,i)=>readPinned(join(dirname(resolve(o.job)),p.file),p.sha256,i<2?65536:131072));
 return {job,config,pins,artifacts};
}
export async function runLomiaSemantic(o,{signal,credential=null,fetcher=fetch}={}){
 need(o.shareSource===true,'EXPLICIT_SOURCE_DISCLOSURE_REQUIRED');
 const {job,config,pins,artifacts}=semanticInputs(o);
 need(!pins.some(p=>p.file==='semantic-job.json'),'SEMANTIC_ARTIFACT_NAME');
 need(config.inference!==null&&config.investigation.profile!=='QUICKSTART','SEMANTIC_PROFILE_OR_INFERENCE');
 const root=resolve(o.out);mkdirSync(root,{mode:0o700});
 const write=(name,data)=>writeFileSync(join(root,name),data,{flag:'wx',mode:0o600,flush:true});
 const client=createInferenceClient(config.inference,{credential,fetcher,onEvent:event=>appendFileSync(join(root,'inference.ndjson'),json(event),{mode:0o600,flush:true})});
 const abort=AbortSignal.any([...(signal?[signal]:[]),AbortSignal.timeout(config.campaignTimeoutMs)]);
 const r=await discoverSemantic(job,config,artifacts,client.propose,{signal:abort,sourceDisclosureApproved:true});
 // Separate receipt and job directories avoid collision with user artifact names.
 const staged=join(root,'job');mkdirSync(staged,{mode:0o700});
 pins.forEach((p,i)=>writeFileSync(join(staged,p.file),artifacts[i],{flag:'wx',mode:0o600,flush:true}));
 writeFileSync(join(staged,'semantic-job.json'),json(r.augmentedJob),{flag:'wx',mode:0o600,flush:true});
 write('semantic-receipt.json',r.raw);
 const report={status:r.report.status,receiptSha256:r.digest,jobSha256:sha(json(r.augmentedJob)),originalJobFileSha256:o.jobSha,configurationFileSha256:o.configSha,admittedHypotheses:r.report.hypotheses.filter(h=>h.status==='ADMITTED_HYPOTHESIS').length,usage:client.usage(),terminalReconciliationRequired:true,physicalExecutionAuthenticated:false,integrationAuthorized:false};
 write('semantic-finding.json',json(report));
 return {report,exitCode:abort.aborted?130:r.report.status==='HYPOTHESES_ADMITTED'?0:3};
}
function argsOf(args,keys){
 need(args.length===keys.length*2,'CLI_ARGUMENTS');
 const o=Object.create(null);for(let i=0;i<args.length;i+=2){const k=args[i].slice(2);need(args[i]==='--'+k&&keys.includes(k)&&!Object.hasOwn(o,k)&&args[i+1]&&!args[i+1].startsWith('--'),'CLI_ARGUMENTS');o[k]=args[i+1];}return o;
}
if(process.argv[1]&&import.meta.url===pathToFileURL(resolve(process.argv[1])).href){
 const control=new AbortController(),cancel=()=>control.abort();process.once('SIGINT',cancel);process.once('SIGTERM',cancel);
 try{
  const [cmd,...args]=process.argv.slice(2);
  if(cmd==='run'){
   const capturing=args.length===14;
   const o=argsOf(args,['job','job-sha','config','config-sha','out',...(capturing?['capture-run-id','capture-revision']:[])]);
   const c=validateProductConfig(decode(readPinned(o.config,o['config-sha'],65536)));
   const credential=c.inference?.auth==='bearer'?process.env.LOMIA_API_KEY??null:null;
   const r=await runLomia({job:o.job,jobSha:o['job-sha'],config:o.config,configSha:o['config-sha'],out:o.out},{signal:control.signal,credential,captureOptions:capturing?{ready:process.env.LOMIA_CAPTURE_READY==='1',runId:o['capture-run-id'],revision:o['capture-revision'],writeLine:line=>process.stdout.write(line)}:null});
   if(!capturing)console.log(json(r.report));process.exitCode=r.exitCode;
  }else if(cmd==='verify-capture'){
   const o=argsOf(args,['receipt','receipt-sha','request-sha','capture-dir','stream','stream-sha','revision']);
   const raw=new TextDecoder('utf-8',{fatal:true}).decode(readPinned(o.receipt,o['receipt-sha'],16*1024*1024));
   const lines=new TextDecoder('utf-8',{fatal:true}).decode(readPinned(o.stream,o['stream-sha'],16384));
   need(hash(o['request-sha'])&&/^[a-f0-9]{40}$/.test(o.revision),'CAPTURE_PINS');
   verifyProductDelivery(raw,{expectedDigest:o['receipt-sha'],expectedRequestSha256:o['request-sha']});
   console.log(json(verifyCaptureEvidence({dir:o['capture-dir'],lines,receiptRaw:raw,expectedRevision:o.revision,expectedReceiptSha256:o['receipt-sha'],expectedVersion:4})));
  }else if(cmd==='verify'){
   const o=argsOf(args,['receipt','receipt-sha','request-sha']);
   const raw=new TextDecoder('utf-8',{fatal:true}).decode(readPinned(o.receipt,o['receipt-sha'],16*1024*1024));
   need(hash(o['request-sha']),'REQUEST_DIGEST_REQUIRED');
   console.log(json(verifyProductDelivery(raw,{expectedDigest:o['receipt-sha'],expectedRequestSha256:o['request-sha']})));
  }else if(cmd==='intake'){
   const o=argsOf(args,['kind','input','input-sha','config','config-sha','out']);
   const c=validateProductConfig(decode(readPinned(o.config,o['config-sha'],65536)));
   const credential=c.inference?.auth==='bearer'?process.env.LOMIA_API_KEY??null:null;
   const r=await runLomiaIntake({kind:o.kind,input:o.input,inputSha:o['input-sha'],config:o.config,configSha:o['config-sha'],out:o.out},{signal:control.signal,credential});
   console.log(json(r.report));process.exitCode=r.exitCode;
  }else if(cmd==='verify-intake'){
   const o=argsOf(args,['receipt','receipt-sha','input','input-sha']);
   const raw=new TextDecoder('utf-8',{fatal:true}).decode(readPinned(o.receipt,o['receipt-sha'],131072));
   console.log(json(verifyProductIntake(raw,readPinned(o.input,o['input-sha'],16384),{expectedDigest:o['receipt-sha']})));
  }else if(cmd==='semantic'){
   const o=argsOf(args,['job','job-sha','config','config-sha','out','share-source']);
   need(o['share-source']==='yes','EXPLICIT_SOURCE_DISCLOSURE_REQUIRED');
   const c=validateProductConfig(decode(readPinned(o.config,o['config-sha'],65536)));
   const credential=c.inference?.auth==='bearer'?process.env.LOMIA_API_KEY??null:null;
   const r=await runLomiaSemantic({job:o.job,jobSha:o['job-sha'],config:o.config,configSha:o['config-sha'],out:o.out,shareSource:true},{signal:control.signal,credential});
   console.log(json(r.report));process.exitCode=r.exitCode;
  }else if(cmd==='verify-semantic'){
   const o=argsOf(args,['job','job-sha','config','config-sha','receipt','receipt-sha']);
   const {job,config,artifacts}=semanticInputs({job:o.job,jobSha:o['job-sha'],config:o.config,configSha:o['config-sha']});
   const raw=new TextDecoder('utf-8',{fatal:true}).decode(readPinned(o.receipt,o['receipt-sha'],262144));
   const r=verifySemantic(raw,{job,config,artifacts,expectedDigest:o['receipt-sha']});
   console.log(json({valid:r.valid,augmentedJobSha256:r.augmentedJobSha256,status:r.report.status,integrationAuthorized:false}));
  }else if(cmd==='probe'){
   const o=argsOf(args,['config','config-sha']);
   const c=validateProductConfig(decode(readPinned(o.config,o['config-sha'],65536)));
   need(c.inference!==null,'PROBE_MODEL_REQUIRED');
   const credential=c.inference.auth==='bearer'?process.env.LOMIA_API_KEY??null:null;
   const client=createInferenceClient(c.inference,{credential,onEvent:event=>console.error(json(event))});
   const signal=AbortSignal.any([control.signal,AbortSignal.timeout(c.campaignTimeoutMs)]);
   const result=await client.propose([{role:'system',content:'Return only one JSON object. No tools or external actions.'},{role:'user',content:'Return {"probe":"ok"}.'}],signal);
   const value=JSON.parse(result.raw);
   const passed=value!==null&&Object.keys(value).length===1&&value.probe==='ok';
   console.log(json({passed,response:result.raw,metadata:result.metadata,usage:client.usage(),terminalReconciliationRequired:true,physicalExecutionAuthenticated:false,integrationAuthorized:false}));
   process.exitCode=passed?0:3;
  }else if(cmd==='check-job'){
   const o=argsOf(args,['job','job-sha','config','config-sha']);
   console.log(json(checkProductJob({job:o.job,jobSha:o['job-sha'],config:o.config,configSha:o['config-sha']})));
  }else if(cmd==='check-config'){
   const o=argsOf(args,['config','config-sha']);const c=validateProductConfig(decode(readPinned(o.config,o['config-sha'],65536)));
   console.log(json({valid:true,profile:c.investigation.profile,protocol:c.inference?.protocol??null,configurationFileSha256:o['config-sha'],networkAccess:false}));
  }else throw new InferenceError('CLI_COMMAND');
 }catch(e){console.error(e instanceof InferenceError?e.code:'EXECUTION_REFUSED');process.exitCode=control.signal.aborted?130:3;}
 finally{process.removeListener('SIGINT',cancel);process.removeListener('SIGTERM',cancel);}
}
