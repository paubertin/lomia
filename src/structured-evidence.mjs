// Finite declared scenario evidence, not a universal software correctness claim.
// Adapter receipts are data; hashes do not authenticate their execution.
import {createHash} from 'node:crypto';
const need=(x,m)=>{if(!x)throw Error(m);};
const record=x=>x!==null&&typeof x==='object'&&!Array.isArray(x)&&(Object.getPrototypeOf(x)===Object.prototype||Object.getPrototypeOf(x)===null);
const keys=(x,k)=>record(x)&&Object.keys(x).length===k.length&&k.every(y=>Object.hasOwn(x,y));
const integer=x=>Number.isSafeInteger(x)&&!Object.is(x,-0);
const str=(x,n)=>typeof x==='string'&&Buffer.byteLength(x)<=n&&Buffer.from(x).toString('utf8')===x;
const id=x=>typeof x==='string'&&/^[a-zA-Z0-9][a-zA-Z0-9_.-]{0,63}$/.test(x);
const hash=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x);
const sha=x=>createHash('sha256').update(x).digest('hex');
function canonical(x){
 let nodes=0;
 function enc(v,depth){
  need(++nodes<=100000&&depth<=32,'structured node/depth bound');
  if(v===null||typeof v==='boolean'||integer(v))return JSON.stringify(v);
  if(typeof v==='string'){need(str(v,8192),'structured string');return JSON.stringify(v);}
  if(Array.isArray(v)){
   need(v.length<=2048&&Reflect.ownKeys(v).length===v.length+1,'structured array');
   return '['+Array.from({length:v.length},(_,i)=>{const d=Object.getOwnPropertyDescriptor(v,String(i));need(d&&Object.hasOwn(d,'value')&&d.enumerable,'structured array element');return enc(d.value,depth+1);}).join(',')+']';
  }
  need(record(v),'structured JSON value (safe integers only)');
  const k=Reflect.ownKeys(v);need(k.length<=128&&k.every(s=>str(s,256)),'structured keys');
  return '{'+k.sort().map(s=>{const d=Object.getOwnPropertyDescriptor(v,s);need(d.enumerable&&Object.hasOwn(d,'value'),'structured data property');return JSON.stringify(s)+':'+enc(d.value,depth+1);}).join(',')+'}';
 }
 const result=enc(x,0);need(Buffer.byteLength(result)<=512*1024,'structured byte bound');return result;
}
const digest=x=>sha(canonical(x));
export const normalizeStructuredData=x=>JSON.parse(canonical(x));
export const structuredDataDigest=digest;
const absent=Symbol('missing');
const path=p=>Array.isArray(p)&&p.length<=16&&p.every(x=>str(x,256)||integer(x)&&x>=0&&x<2048);
function at(x,p){
 for(const k of p){
  if(Array.isArray(x)){if(typeof k!=='number'||!Object.hasOwn(x,k))return absent;}
  else if(!record(x)||typeof k!=='string'||!Object.hasOwn(x,k))return absent;
  x=x[k];
 }
 return x;
}
// Numeric severity uses precisely the same own-property path semantics as equality.
export function integerEqualityValue(property,root){
 need(property.op==='equals'&&integer(property.value)&&path(property.path),'integer equality property');
 const x=at(root,property.path);return integer(x)?x:null;
}
const boundedValue=x=>{const s=canonical(x);return Buffer.byteLength(s)<=2048?{value:x}:{valueSha256:sha(s),valueBytes:Buffer.byteLength(s),truncated:true};};
const show=x=>x===absent?{present:false}:{present:true,...boundedValue(x)};
const type=x=>x===absent?'missing':x===null?'null':Array.isArray(x)?'array':record(x)?'object':typeof x==='number'?'integer':typeof x;
const equal=(a,b)=>a!==absent&&b!==absent&&canonical(a)===canonical(b);
function bag(x){
 const m=new Map();for(const v of x){const k=canonical(v);const old=m.get(k);m.set(k,{value:v,count:(old?.count??0)+1});}return m;
}
function bagDiff(a,b){
 const am=bag(a),bm=bag(b),out=[];
 for(const k of [...new Set([...am.keys(),...bm.keys()])].sort()){
  const actual=am.get(k)?.count??0,expected=bm.get(k)?.count??0;
  if(actual!==expected)out.push({...boundedValue((am.get(k)??bm.get(k)).value),actualCount:actual,expectedCount:expected});
 }
 return out;
}
const types=['null','boolean','integer','string','array','object'];
// Exact integer moments and conservation. The expected relation belongs to
// the independent contract; no adviser can add a property during execution.
function validateConservation(p){
 need(keys(p,['id','op','path','terms','rhs'])&&p.path.length===0&&integer(p.rhs)&&Array.isArray(p.terms)&&p.terms.length>=1&&p.terms.length<=16,'conservation property');
 need(p.terms.some(t=>t?.source==='OUTPUT'),'conservation output required');
 for(const t of p.terms){
  need(record(t)&&['INPUT','OUTPUT'].includes(t.source)&&path(t.path)&&integer(t.coefficient)&&Math.abs(t.coefficient)<=1000&&t.coefficient!==0,'conservation term');
  if(t.kind==='SCALAR')need(keys(t,['kind','source','path','coefficient']),'conservation scalar shape');
  else need(t.kind==='MOMENT'&&keys(t,['kind','source','path','coefficient','valuePath','keyPath','power'])&&path(t.valuePath)&&[0,1,2].includes(t.power)&&(t.power===0?t.keyPath===null:path(t.keyPath)),'conservation moment shape');
 }
}
function conservationTerm(t,root){
 const x=at(root,t.path),coef=BigInt(t.coefficient);
 if(t.kind==='SCALAR')return integer(x)?coef*BigInt(x):null;
 if(!Array.isArray(x))return null;
 let s=0n;
 for(const row of x){
  const v=at(row,t.valuePath),k=t.power===0?1:at(row,t.keyPath);
  if(!integer(v)||!integer(k))return null;
  s+=BigInt(v)*BigInt(k)**BigInt(t.power);
 }
 return coef*s;
}
function conservation(p,root,input){
 const values=p.terms.map(t=>conservationTerm(t,t.source==='INPUT'?input:root));
 const invalid=values.flatMap((v,i)=>v===null?[i]:[]);
 if(invalid.length)return {invalidTerms:invalid,expected:p.rhs,residual:null};
 const s=values.reduce((a,b)=>a+b,0n),residual=s-BigInt(p.rhs);
 return residual===0n?null:{actualSum:s.toString(),expected:p.rhs,residual:residual.toString(),termValues:values.map(String)};
}
// Exact signed residual, using the same evaluator as the independent oracle.
export function linearConservationResidual(p,root,input){
 need(p.op==='linear-conservation','conservation residual property');validateConservation(p);
 const d=conservation(p,root,input);return d===null?0n:d.residual===null?null:BigInt(d.residual);
}
function validateProperty(p){
 need(record(p)&&id(p.id)&&path(p.path),'property identity/path');
 if(['exists','absent'].includes(p.op))need(keys(p,['id','op','path']),'property shape');
 else if(['equals','not-equals','bag-equals','type'].includes(p.op)){
  need(keys(p,['id','op','path','value']),'property shape');
  if(p.op==='bag-equals')need(Array.isArray(p.value),'bag expectation');
  if(p.op==='type')need(types.includes(p.value),'type expectation');
 }else if(p.op==='equal-paths'||p.op==='unique-by')need(keys(p,['id','op','path','other'])&&path(p.other),'property paths');
 else if(p.op==='linear-conservation')validateConservation(p);
 else throw Error('unsupported structured property');
}
function check(p,root,input){
 if(p.op==='linear-conservation'){const d=conservation(p,root,input);return d===null?null:{property:p.id,op:p.op,path:p.path,...d};}
 const x=at(root,p.path);let ok=false,detail={actual:show(x)};
 switch(p.op){
  case 'exists':ok=x!==absent;break;
  case 'absent':ok=x===absent;break;
  case 'equals':ok=equal(x,p.value);detail.expected=boundedValue(p.value);break;
  case 'not-equals':ok=x!==absent&&!equal(x,p.value);detail.forbidden=boundedValue(p.value);break;
  case 'type':ok=type(x)===p.value;detail={actualType:type(x),expectedType:p.value};break;
  case 'equal-paths':{const y=at(root,p.other);ok=equal(x,y);detail.other=show(y);detail.otherPath=p.other;break;}
  case 'bag-equals':{
   ok=Array.isArray(x);
   if(ok){const differences=bagDiff(x,p.value);ok=differences.length===0;detail={differenceCount:differences.length,differences:differences.slice(0,8)};}
   break;
  }
  case 'unique-by':{
   ok=Array.isArray(x);
   if(ok){const seen=new Map();for(let i=0;i<x.length;i++){const y=at(x[i],p.other);
    if(y===absent){ok=false;detail={missingKeyAt:i,keyPath:p.other};break;}
    const k=canonical(y);if(seen.has(k)){ok=false;detail={duplicateIndices:[seen.get(k),i],key: boundedValue(y),keyPath:p.other};break;}seen.set(k,i);
   }}
   break;
  }
 }
 return ok?null:{property:p.id,op:p.op,path:p.path,...detail};
}
function observe(c,o){
 need(keys(o,['status'])&&o.status==='unavailable'||keys(o,['status','value'])&&o.status==='observed','observation envelope');
 if(o.status==='unavailable')return {status:'UNKNOWN',violations:[]};
 const violations=c.properties.map(p=>check(p,o.value,c.input)).filter(Boolean);
 return {status:violations.length?'FAIL':'PASS',violations};
}
const U={status:'unavailable'};
function derive(packet){
 need(keys(packet,['schemaVersion','contract','context','rows'])&&packet.schemaVersion===1,'structured packet');
 const {contract,context,rows}=packet;
 need(keys(contract,['version','cases'])&&contract.version===1&&Array.isArray(contract.cases)&&contract.cases.length>=1&&contract.cases.length<=256,'structured contract');
 need(keys(context,['baseSha256','headSha256','adapterSha256','environmentSha256'])&&Object.values(context).every(hash)&&context.baseSha256!==context.headSha256,'structured context');
 const cases=new Map();
 for(const c of contract.cases){
  need(keys(c,['id','input','properties'])&&id(c.id)&&!cases.has(c.id)&&Array.isArray(c.properties)&&c.properties.length>=1&&c.properties.length<=32,'case shape');
  const ids=new Set();for(const p of c.properties){validateProperty(p);if(p.op==='linear-conservation')need(p.terms.filter(t=>t.source==='INPUT').every(t=>conservationTerm(t,c.input)!==null),'invalid independent conservation input');need(!ids.has(p.id),'duplicate property');ids.add(p.id);}
  cases.set(c.id,c);
 }
 need(Array.isArray(rows)&&rows.length<=cases.size,'structured rows');
 const observations=new Map();
 for(const r of rows){need(keys(r,['caseId','base','head'])&&cases.has(r.caseId)&&!observations.has(r.caseId),'row identity');observations.set(r.caseId,r);}
 const counts={base:{PASS:0,FAIL:0,UNKNOWN:0},head:{PASS:0,FAIL:0,UNKNOWN:0}};
 const labels={conforming:['PASS','PASS'],regressed:['PASS','FAIL'],corrected:['FAIL','PASS'],persistent:['FAIL','FAIL']};
 const paired=Object.fromEntries(Object.keys(labels).map(k=>[k,{lower:0,upper:0}]));
 let completePairs=0,violationCount=0;const witnesses=[],caseResults=[];
 for(const c of cases.values()){
  const r=observations.get(c.id),b=observe(c,r?r.base:U),h=observe(c,r?r.head:U);
  counts.base[b.status]++;counts.head[h.status]++;
  if(b.status!=='UNKNOWN'&&h.status!=='UNKNOWN')completePairs++;
  for(const [k,[x,y]] of Object.entries(labels)){
   if(b.status===x&&h.status===y)paired[k].lower++;
   if((b.status===x||b.status==='UNKNOWN')&&(h.status===y||h.status==='UNKNOWN'))paired[k].upper++;
  }
  caseResults.push({caseId:c.id,base:b.status,head:h.status,baseViolations:b.violations.map(v=>v.property),headViolations:h.violations.map(v=>v.property)});
  for(const v of h.violations){violationCount++;if(witnesses.length<32)witnesses.push({caseId:c.id,...v});}
 }
 const side=s=>({conforming:counts[s].PASS,violating:counts[s].FAIL,unknown:counts[s].UNKNOWN,violationMass:{lower:counts[s].FAIL,upper:counts[s].FAIL+counts[s].UNKNOWN}});
 return {kind:'STRUCTURED_SCENARIO_EVIDENCE',scope:'declared finite scenarios and properties only; conditional on authentic observations',contractSha256:digest(contract),contextSha256:digest(context),totalCases:cases.size,completePairs,base:side('base'),head:side('head'),paired,caseResults,witnesses,violationCount,witnessesTruncated:violationCount>witnesses.length,
 status:counts.head.FAIL?'VIOLATION_OBSERVED':counts.head.UNKNOWN?'EVIDENCE_INCOMPLETE':'ALL_DECLARED_PROPERTIES_OBSERVED',executionAuthenticated:false,integrationAuthorized:false};
}
export function sealStructuredEvidence(contract,context,rows){
 const packet=JSON.parse(canonical({schemaVersion:1,contract,context,rows}));
 return {packet,digest:digest(packet),result:derive(packet),executionAuthenticated:false};
}
export function verifyStructuredEvidence(packet,claimedDigest,{expectedDigest,expectedContractSha256,expectedContext}={}){
 const normalized=JSON.parse(canonical(packet)),actual=digest(normalized);
 need(hash(claimedDigest)&&claimedDigest===actual,'structured packet integrity');
 if(expectedDigest!==undefined)need(expectedDigest===actual,'structured external digest');
 const result=derive(normalized);
 if(expectedContractSha256!==undefined)need(expectedContractSha256===result.contractSha256,'structured contract mismatch');
 if(expectedContext!==undefined)need(digest(expectedContext)===result.contextSha256,'structured context mismatch');
 return {digest:actual,result,integrity:expectedDigest===undefined?'SELF_HASH_ONLY':'EXTERNAL_DIGEST_MATCH',executionAuthenticated:false};
}
