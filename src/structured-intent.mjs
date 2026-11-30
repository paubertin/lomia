// Independent, finite-scenario intent delta; preservation is not baseline correctness.
import {normalizeStructuredData as normalize,structuredDataDigest as digest,sealStructuredEvidence} from './structured-evidence.mjs';
const need=(x,m)=>{if(!x)throw Error(m);};
const record=x=>x!==null&&typeof x==='object'&&!Array.isArray(x);
const keys=(x,k)=>record(x)&&Object.keys(x).length===k.length&&k.every(y=>Object.hasOwn(x,y));
const path=p=>Array.isArray(p)&&p.length>=1&&p.length<=16&&p.every(x=>typeof x==='string'&&Buffer.byteLength(x)<=256||Number.isSafeInteger(x)&&x>=0&&x<2048);
const prefix=(a,b)=>a.length<=b.length&&a.every((x,i)=>x===b[i]);
const missing=Symbol('absent');
const eq=(a,b)=>a===missing||b===missing?a===b:JSON.stringify(a)===JSON.stringify(b);
const describe=x=>{
 if(x===missing)return {present:false};
 const s=JSON.stringify(x);return Buffer.byteLength(s)<=1024?{present:true,value:x}:{present:true,digest:digest(x),bytes:Buffer.byteLength(s),truncated:true};
};
function outside(base,head,allowed){
 let count=0;const witnesses=[];
 function add(p,a,b){count++;if(witnesses.length<16)witnesses.push({path:p,base:describe(a),head:describe(b)});}
 function walk(a,b,p){
  if(eq(a,b)||allowed.some(q=>prefix(q,p)))return;
  if(Array.isArray(a)&&Array.isArray(b)&&a.length===b.length){
   for(let i=0;i<a.length;i++)walk(a[i],b[i],[...p,i]);
  }else if(record(a)&&record(b)){
   for(const k of [...new Set([...Object.keys(a),...Object.keys(b)])].sort())walk(Object.hasOwn(a,k)?a[k]:missing,Object.hasOwn(b,k)?b[k]:missing,[...p,k]);
  }else add(p,a,b);
 }
 walk(base,head,[]);return {count,witnesses};
}
function derive(packet){
 need(keys(packet,['schemaVersion','intent','context','rows'])&&packet.schemaVersion===1,'intent packet');
 const {intent,context,rows}=packet;
 need(keys(intent,['version','cases'])&&intent.version===1&&Array.isArray(intent.cases)&&intent.cases.length>=1&&intent.cases.length<=256,'intent contract');
 const contract={version:1,cases:intent.cases.map(c=>{
  need(keys(c,['id','input','allowedPaths','requirements'])&&Array.isArray(c.allowedPaths)&&c.allowedPaths.length<=32&&c.allowedPaths.every(path)&&Array.isArray(c.requirements)&&c.requirements.length<=32,'intent case');
  for(let i=0;i<c.allowedPaths.length;i++)for(let j=i+1;j<c.allowedPaths.length;j++)need(!prefix(c.allowedPaths[i],c.allowedPaths[j])&&!prefix(c.allowedPaths[j],c.allowedPaths[i]),'overlapping intent paths');
  // Root presence is a neutral internal check when no HEAD requirements are declared.
  return {id:c.id,input:c.input,properties:c.requirements.length?c.requirements:[{id:'observation-present',op:'exists',path:[]}]};
 })};
 const evidence=sealStructuredEvidence(contract,context,rows).result,byId=new Map(rows.map(r=>[r.caseId,r]));
 const outcomes=[],witnesses=[];let violating=0,conforming=0,unknown=0,outsideCount=0,requirementCount=0;
 for(let i=0;i<intent.cases.length;i++){
  const c=intent.cases[i],r=byId.get(c.id),e=evidence.caseResults[i];
  const compared=r?.base?.status==='observed'&&r?.head?.status==='observed';
  const diff=compared?outside(r.base.value,r.head.value,c.allowedPaths):null;
  const required=e.headViolations;
  outsideCount+=diff?.count??0;requirementCount+=required.length;
  const status=required.length||diff?.count?'FAIL':compared&&e.head==='PASS'?'PASS':'UNKNOWN';
  if(status==='FAIL')violating++;else if(status==='PASS')conforming++;else unknown++;
  outcomes.push({caseId:c.id,status,preservation:compared?(diff.count?'FAIL':'PASS'):'UNKNOWN',headRequirements:e.head,outsideChanges:diff?.count??null,failedRequirements:required});
  for(const w of diff?.witnesses??[])if(witnesses.length<32)witnesses.push({caseId:c.id,kind:'UNINTENDED_CHANGE',...w});
 }
 return {kind:'STRUCTURED_INTENT_EVIDENCE',scope:'declared cases only; preservation outside approved paths and HEAD requirements; no baseline correctness claim',intentSha256:digest(intent),contextSha256:digest(context),totalCases:intent.cases.length,conforming,violating,unknown,violationMass:{lower:violating,upper:violating+unknown},outsideChangeCount:outsideCount,failedRequirementCount:requirementCount,outcomes,witnesses,requirementWitnesses:evidence.witnesses,baselineCorrectnessEstablished:false,executionAuthenticated:false,integrationAuthorized:false,status:violating?'INTENT_VIOLATION_OBSERVED':unknown?'INTENT_EVIDENCE_INCOMPLETE':'ALL_DECLARED_INTENT_CHECKS_OBSERVED'};
}
export function sealStructuredIntent(intent,context,rows){
 const packet=normalize({schemaVersion:1,intent,context,rows});
 return {packet,digest:digest(packet),result:derive(packet),executionAuthenticated:false};
}
export function verifyStructuredIntent(packet,claimedDigest,{expectedDigest,expectedIntent,expectedContext}={}){
 const p=normalize(packet),actual=digest(p);
 need(typeof claimedDigest==='string'&&claimedDigest===actual,'intent packet integrity');
 if(expectedDigest!==undefined)need(expectedDigest===actual,'intent external digest');
 if(expectedIntent!==undefined)need(digest(expectedIntent)===digest(p.intent),'intent contract mismatch');
 if(expectedContext!==undefined)need(digest(expectedContext)===digest(p.context),'intent context mismatch');
 return {digest:actual,result:derive(p),executionAuthenticated:false,integrity:expectedDigest===undefined?'SELF_HASH_ONLY':'EXTERNAL_DIGEST_MATCH'};
}
