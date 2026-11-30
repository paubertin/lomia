// Trusted adapter bridge. No network, subprocess or candidate execution in this module.
import {createHash} from 'node:crypto';
import {sealStructuredEvidence} from './structured-evidence.mjs';
import {isDeepStrictEqual as eq} from 'node:util';
const need=(x,m)=>{if(!x)throw Error(m);};
const sha=x=>createHash('sha256').update(x).digest('hex');
const exact=(x,ks)=>x!==null&&typeof x==='object'&&!Array.isArray(x)&&eq(Object.keys(x).sort(),ks.slice().sort());
const freeze=x=>{if(x&&typeof x==='object'){for(const v of Object.values(x))freeze(v);Object.freeze(x);}return x;};
const roles=['base','head'],U={status:'unavailable'};
function setup(contract,context){
 // Reuse the strict decoded JSON contract validation and canonical snapshot.
 const {packet}=sealStructuredEvidence(contract,context,[]);
 const plan=packet.contract.cases.map(c=>({caseId:c.id,input:c.input}));
 const requests=roles.map(role=>freeze({role,sourceSha256:packet.context[role+'Sha256'],adapterSha256:packet.context.adapterSha256,environmentSha256:packet.context.environmentSha256,planSha256:sha(JSON.stringify(plan)),plan:structuredClone(plan)}));
 return {contract:packet.contract,context:packet.context,plan,requests};
}
function parse(req,attempt){
 if(exact(attempt,['role','status'])&&attempt.role===req.role&&['CALL_FAILED','CANCELLED','INVALID_RECEIPT'].includes(attempt.status))return {status:attempt.status,observations:null};
 need(exact(attempt,['role','status','receipt'])&&attempt.role===req.role&&attempt.status==='RECEIPT','structured attempt');
 const r=attempt.receipt;
 try{
  need(exact(r,['role','sourceSha256','adapterSha256','environmentSha256','planSha256','exitCode','stdout']),'structured receipt shape');
  for(const k of ['role','sourceSha256','adapterSha256','environmentSha256','planSha256'])need(r[k]===req[k],'structured receipt binding');
  need(Number.isSafeInteger(r.exitCode)&&r.exitCode>=0&&r.exitCode<=255&&typeof r.stdout==='string'&&Buffer.byteLength(r.stdout)<=160*1024&&Buffer.from(r.stdout).toString('utf8')===r.stdout,'structured receipt bound');
  if(r.exitCode!==0)return {status:'EXECUTION_FAILED',observations:null};
  const rows=JSON.parse(r.stdout);
  need(Array.isArray(rows)&&rows.length===req.plan.length&&JSON.stringify(rows)+'\n'===r.stdout,'structured wire rows');
  for(let i=0;i<rows.length;i++){
   const row=rows[i];need(exact(row,['caseId','observation'])&&row.caseId===req.plan[i].caseId,'structured row order');
  }
  return {status:'RECEIVED',observations:rows};
 }catch{return {status:'INVALID_RECEIPT',observations:null};}
}
function derive(s,attempts){
 need(Array.isArray(attempts)&&attempts.length===2,'structured attempts');
 let sides=s.requests.map((r,i)=>parse(r,attempts[i]));
 // Per-side decoded schema validation. A malformed receipt never supplies a partial proof.
 for(let i=0;i<sides.length;i++)if(sides[i].observations){
  const rows=s.plan.map((p,j)=>({caseId:p.caseId,base:i===0?sides[i].observations[j].observation:U,head:i===1?sides[i].observations[j].observation:U}));
  try{sealStructuredEvidence(s.contract,s.context,rows);}catch{sides[i]={status:'INVALID_OBSERVATION',observations:null};}
 }
 const rows=s.plan.map((p,j)=>({caseId:p.caseId,base:sides[0].observations?sides[0].observations[j].observation:U,head:sides[1].observations?sides[1].observations[j].observation:U}));
 const evidence=sealStructuredEvidence(s.contract,s.context,rows);
 return {attemptStatus:{base:sides[0].status,head:sides[1].status},evidence};
}
function build(s,attempts){
 const report=derive(s,attempts);
 const packet={schemaVersion:1,kind:'STRUCTURED_ADAPTER_CAMPAIGN',contract:s.contract,context:s.context,attempts,report};
 const raw=JSON.stringify(packet)+'\n';need(Buffer.byteLength(raw)<=2*1024*1024,'structured campaign size');
 return {raw,digest:sha(raw),report,executionAuthenticated:false,integrationAuthorized:false};
}
export async function runStructuredCampaign(contract,context,observe,{signal,strictCancellation=false}={}){
 need(typeof observe==='function','trusted adapter callback required');
 const s=setup(contract,context),attempts=[];
 for(const req of s.requests){
  if(signal?.aborted){attempts.push({role:req.role,status:'CANCELLED'});continue;}
  let r;
  try{r=await observe(req,signal);}catch{attempts.push({role:req.role,status:strictCancellation&&signal?.aborted?'CANCELLED':'CALL_FAILED'});continue;}
  if(strictCancellation&&signal?.aborted){attempts.push({role:req.role,status:'CANCELLED'});continue;}
  // Callback is trusted, but the receipt and stdout may be malformed.
  let raw;try{raw=JSON.stringify(r);}catch{}
  if(typeof raw!=='string'||Buffer.byteLength(raw)>1024*1024){attempts.push({role:req.role,status:'INVALID_RECEIPT'});continue;}
  attempts.push({role:req.role,status:'RECEIPT',receipt:JSON.parse(raw)});
 }
 return build(s,attempts);
}
export function replayStructuredCampaign(raw,{expectedDigest,expectedContext,expectedContract}={}){
 need(typeof raw==='string'&&Buffer.byteLength(raw)<=2*1024*1024&&raw.endsWith('\n'),'structured campaign size');
 if(expectedDigest!==undefined)need(sha(raw)===expectedDigest,'structured campaign digest');
 const p=JSON.parse(raw);
 need(p.schemaVersion===1&&p.kind==='STRUCTURED_ADAPTER_CAMPAIGN','structured campaign version');
 const s=setup(p.contract,p.context);
 if(expectedContext!==undefined)need(eq(s.context,setup(p.contract,expectedContext).context),'structured campaign context');
 if(expectedContract!==undefined)need(eq(s.contract,setup(expectedContract,p.context).contract),'structured campaign contract');
 const rebuilt=build(s,p.attempts);need(rebuilt.raw===raw,'structured campaign replay mismatch');
 return {...rebuilt,valid:true,anchored:expectedDigest!==undefined};
}
