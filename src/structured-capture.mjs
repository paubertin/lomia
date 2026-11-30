// APS V1 live projection. Private evidence files, public pipe contains only coarse digests.
import {createHash} from 'node:crypto';
import {mkdirSync,writeFileSync,readFileSync} from 'node:fs';
import {join} from 'node:path';
const need=(x,m)=>{if(!x)throw Error(m);};
const sha=x=>createHash('sha256').update(x).digest('hex');
const stages=['trigger','delivery','contract','llm','plan','execution','observation','verdict','effect','receipt'];
const verdicts=['REJECTED','ACCEPTED_DECLARED_CASES','INCONCLUSIVE','CANCELLED'];
export function createCapture({out,runId,revision,writeLine}){
 need(typeof runId==='string'&&/^[a-zA-Z0-9][a-zA-Z0-9_.-]{0,63}$/.test(runId)&&/^[a-f0-9]{40}$/.test(revision)&&typeof writeLine==='function','capture identity');
 const dir=join(out,'capture-private');mkdirSync(dir,{mode:0o700});
 let index=0,disabled=false;
 return {emit(stage,evidence){
  if(disabled)return;
  if(stage!==stages[index]){disabled=true;return;}
  const seq=index+1;
  const source={version:1,runId,revision,seq,stage,observedAt:new Date().toISOString(),evidence};
  const bytes=JSON.stringify(source)+'\n';
  need(Buffer.byteLength(bytes)<=1024*1024,'capture evidence bound');
  const event={version:1,runId,seq,stage,sourceSha256:sha(bytes)};
  if(stage==='verdict'){need(verdicts.includes(evidence.verdict),'capture verdict');event.verdict=evidence.verdict;}
  writeFileSync(join(dir,String(seq).padStart(2,'0')+'-'+stage+'.json'),bytes,{flag:'wx',mode:0o600,flush:true});
  writeLine(JSON.stringify(event)+'\n');index++;
 },get complete(){return index===10&&!disabled;},get emitted(){return index;},get interrupted(){return disabled;}};
}
// Audit emitted sources against the independent terminal receipt. Does not attest
// physical time or authenticate the model/worker backend or declared Git revision.
export function verifyCaptureEvidence({dir,lines,receiptRaw,expectedRevision,expectedReceiptSha256,expectedVersion=3}){
 need(typeof lines==='string'&&Buffer.byteLength(lines)<=16384&&lines.endsWith('\n'),'capture stream bound');
 const events=lines.trimEnd().split('\n').map(JSON.parse),p=JSON.parse(receiptRaw),agent=JSON.parse(p.agentRaw);
 need(events.length===10&&sha(receiptRaw)===expectedReceiptSha256&&[3,4].includes(expectedVersion)&&p.version===expectedVersion,'capture terminal pin');
 const first=agent.events[0],batch=JSON.parse(first.campaign),plan=batch.contract.cases.map(c=>({caseId:c.id,input:c.input})),worker=p.executions[0];
 need(first.selection.status==='ADMITTED'&&first.proposal.status==='RESPONSE'&&worker.started===true,'capture actual model/dispatch');
 const expected=[
  {requestSha256:p.requestSha256},
  {requestSha256:p.requestSha256,sourcePins:p.sourcePins,adapterFiles:p.adapterFiles},
  {contractSha256:sha(p.contractText),intentSha256:p.intentText===null?null:sha(p.intentText)},
  {proposal:first.proposal,promptSha256:first.promptSha256,selection:first.selection},
  {selection:first.selection,contract:batch.contract,context:agent.context},
  {binding:worker.binding,plan,workerSha256:worker.workerSha256,image:worker.image},
  {campaignDigest:first.campaignDigest,evidenceDigest:batch.report.evidence.digest,completePairs:batch.report.evidence.result.completePairs},
  {verdict:agent.terminal==='CANCELLED'?'CANCELLED':agent.report.decision,agentDigest:p.agentDigest,severity:p.severity},
  {integrationAuthorized:false,cleanupObserved:p.cleanupObserved},
  {receiptSha256:expectedReceiptSha256}
 ];
 let prev=-Infinity;
 for(const [i,e] of events.entries()){
  const stage=stages[i],seq=i+1;
  need(e.version===1&&e.runId===events[0].runId&&e.seq===seq&&e.stage===stage&&Object.keys(e).length===(stage==='verdict'?6:5),'capture order/schema');
  const raw=readFileSync(join(dir,String(seq).padStart(2,'0')+'-'+stage+'.json'),'utf8'),s=JSON.parse(raw);
  need(sha(raw)===e.sourceSha256&&s.version===1&&s.runId===e.runId&&s.seq===seq&&s.stage===stage&&s.revision===expectedRevision,'capture source binding');
  const t=Date.parse(s.observedAt);need(Number.isFinite(t)&&t>=prev,'capture timestamp order');prev=t;
  // Compare decoded data, not object insertion order.
  need(shaCanonical(s.evidence)===shaCanonical(expected[i]),'capture receipt correspondence '+stage);
  if(stage==='verdict')need(e.verdict===expected[i].verdict,'capture verdict binding');
 }
 return {valid:true,stages:10,revision:expectedRevision,receiptSha256:expectedReceiptSha256,executionAuthenticated:false,continuityAuthenticated:false,integrationAuthorized:false};
}
function shaCanonical(x){function enc(v){if(Array.isArray(v))return '['+v.map(enc).join(',')+']';if(v&&typeof v==='object')return '{'+Object.keys(v).sort().map(k=>JSON.stringify(k)+':'+enc(v[k])).join(',')+'}';return JSON.stringify(v);}return sha(enc(x));}
