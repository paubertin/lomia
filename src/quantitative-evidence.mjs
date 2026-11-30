// Generic data-only paired evidence. Hash integrity is NOT proof of execution.
import {createHash} from 'node:crypto';
import {estimateObservations} from './quantitative.mjs';
const need=(v,m)=>{if(!v)throw Error(m);};
const record=x=>x!==null&&typeof x==='object'&&!Array.isArray(x)&&(Object.getPrototypeOf(x)===Object.prototype||Object.getPrototypeOf(x)===null);
const integer=x=>Number.isSafeInteger(x)&&!Object.is(x,-0);
const hash=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x);
const keys=(o,k)=>record(o)&&Object.keys(o).length===k.length&&k.every(x=>Object.hasOwn(o,x));
const sha=s=>createHash('sha256').update(s).digest('hex');
// Canonical decoded data, not raw JSON lexical identity. Explicit bounded tree.
function canonical(value){
 let nodes=0;
 function encode(x,d){
  need(++nodes<=100000&&d<=40,'canonical data bound');
  if(x===null||typeof x==='boolean')return JSON.stringify(x);
  if(typeof x==='string'){need(Buffer.byteLength(x)<=4096,'string bound');return JSON.stringify(x);}
  if(typeof x==='number'){need(integer(x),'canonical integer');return String(x);}
  if(Array.isArray(x)){need(x.length<=4096&&Object.keys(x).length===x.length,'array bound');return '['+Array.from(x,y=>encode(y,d+1)).join(',')+']';}
  need(record(x),'canonical record');
  const k=Object.keys(x).sort();need(k.length<=128,'record bound');
  return '{'+k.map(y=>{need(Buffer.byteLength(y)<=128,'key bound');return JSON.stringify(y)+':'+encode(x[y],d+1);}).join(',')+'}';
 }
 const s=encode(value,0);need(Buffer.byteLength(s)<=512*1024,'receipt byte bound');return s;
}
export const evidenceDigest=x=>sha(canonical(x));
function prepare(spec,context,plan){
 need(record(spec)&&!Object.hasOwn(spec,'model'),'independent contract required (no model)');
 need(keys(context,['baseSha256','headSha256','environmentSha256','adapterSha256'])&&Object.values(context).every(hash),'evidence context');
 need(Array.isArray(plan)&&plan.length<=4096,'plan bound');
 // Validate the whole contract even for empty plans.
 const initial=estimateObservations(spec,[]);
 const inputs=new Set();
 for(const input of plan){
  need(record(input)&&Object.keys(input).length===spec.axes.length,'plan input');
  for(const a of spec.axes)need(Object.hasOwn(input,a.name)&&integer(input[a.name])&&input[a.name]>=a.min&&input[a.name]<=a.max,'plan input domain');
  const key=canonical(input);need(!inputs.has(key),'duplicate plan input');inputs.add(key);
 }
 return {initial,contractSha256:evidenceDigest(spec),contextSha256:evidenceDigest(context),planSha256:evidenceDigest(plan)};
}
function derive(spec,context,plan,rows){
 const meta=prepare(spec,context,plan);
 need(Array.isArray(rows)&&rows.length<=plan.length,'paired row bound');
 const counts={corrected:0n,regressed:0n,persistent:0n,conforming:0n};
 const base=[],head=[];
 for(let i=0;i<rows.length;i++){
  const row=rows[i];
  need(keys(row,['input','base','head'])&&canonical(row.input)===canonical(plan[i]),'paired plan order');
  const b={input:row.input,output:row.base},h={input:row.input,output:row.head};
  const a=estimateObservations(spec,[b]),z=estimateObservations(spec,[h]);
  const badB=BigInt(a.incorrect),badH=BigInt(z.incorrect),w=BigInt(a.incorrect)+BigInt(a.conforming);
  need(w===BigInt(z.incorrect)+BigInt(z.conforming),'paired mass mismatch');
  counts[badB>0n?(badH>0n?'persistent':'corrected'):(badH>0n?'regressed':'conforming')]+=w;
  base.push(b);head.push(h);
 }
 const b=estimateObservations(spec,base),h=estimateObservations(spec,head),n=BigInt(meta.initial.total),known=Object.values(counts).reduce((s,x)=>s+x,0n),unknown=n-known;
 need(unknown===BigInt(b.unknown)&&unknown===BigInt(h.unknown),'paired unknown mismatch');
 const net=counts.corrected-counts.regressed;
 return {kind:'PAIRED_POINT_OBSERVATION_BOUND',scope:'conditional on authentic deterministic paired observations, no extrapolation',contractSha256:meta.contractSha256,contextSha256:meta.contextSha256,planSha256:meta.planSha256,plannedPoints:plan.length,observedPairs:rows.length,total:String(n),unknown:String(unknown),classes:Object.fromEntries(Object.entries(counts).map(([k,v])=>[k,{lower:String(v),upper:String(v+unknown)}])),netImprovement:{lower:String(net-unknown),upper:String(net+unknown)},base:b,head:h};
}
export function sealPairedEvidence(spec,context,plan,rows){
 const packet={schemaVersion:1,spec,context,plan,rows};
 const digest=evidenceDigest(packet);
 const result=derive(spec,context,plan,rows);
 return {packet,digest,result,integrity:'SELF_HASH_ONLY',executionAuthenticated:false};
}
export function verifyPairedEvidence(packet,digest,{expectedDigest,expectedContext,expectedContractSha256,expectedPlanSha256}={}){
 need(keys(packet,['schemaVersion','spec','context','plan','rows'])&&packet.schemaVersion===1,'packet shape');
 need(hash(digest)&&evidenceDigest(packet)===digest,'packet integrity');
 if(expectedDigest!==undefined)need(hash(expectedDigest)&&expectedDigest===digest,'external digest mismatch');
 const result=derive(packet.spec,packet.context,packet.plan,packet.rows);
 if(expectedContext!==undefined)need(evidenceDigest(expectedContext)===result.contextSha256,'context mismatch');
 if(expectedContractSha256!==undefined)need(hash(expectedContractSha256)&&expectedContractSha256===result.contractSha256,'contract mismatch');
 if(expectedPlanSha256!==undefined)need(hash(expectedPlanSha256)&&expectedPlanSha256===result.planSha256,'plan mismatch');
 return {digest,result,integrity:expectedDigest===undefined?'SELF_HASH_ONLY':'EXTERNAL_DIGEST_MATCH',executionAuthenticated:false};
}
