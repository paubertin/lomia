// ASTRA V3 research reception: conditional finite monotone permission envelopes.
// The caller must establish structural admissibility independently of these observations.
import {evidenceDigest} from './quantitative-evidence.mjs';
const need=(v,m)=>{if(!v)throw Error(m);};
const int=(v,l,h)=>Number.isSafeInteger(v)&&!Object.is(v,-0)&&v>=l&&v<=h;
const hash=v=>typeof v==='string'&&/^[0-9a-f]{64}$/.test(v);
const exact=(v,ks)=>v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).length===ks.length&&ks.every(k=>Object.hasOwn(v,k));
const count=x=>{let n=0;while(x){x&=x-1n;n++;}return n;};
function prepare(request){
 need(exact(request,['version','grid','context','assumptions','observations'])&&request.version===1,'frontier request');
 const {grid,context,assumptions,observations}=request;
 need(exact(grid,['nx','ny','forbidden'])&&int(grid.nx,1,64)&&int(grid.ny,1,64)&&grid.nx*grid.ny<=256,'bounded grid');
 const n=grid.nx*grid.ny,full=(1n<<BigInt(n))-1n;
 need(Array.isArray(grid.forbidden)&&grid.forbidden.length===n&&grid.forbidden.every(x=>x===0||x===1),'forbidden domain');
 need(exact(context,['baseSha256','headSha256','contractSha256','adapterSha256','environmentSha256'])&&Object.values(context).every(hash),'frontier context');
 need(exact(assumptions,['baseMonotonicityProofSha256','headMonotonicityProofSha256'])&&Object.values(assumptions).every(v=>v===null||hash(v)),'monotonicity evidence pins');
 need(Array.isArray(observations)&&observations.length<=n,'frontier observations');
 const up=[],down=[],bit=i=>1n<<BigInt(i);
 let forbidden=0n,seen=0n,physicalRegression=0n,physicalHeadViolation=0n;
 for(let i=0;i<n;i++){
  if(grid.forbidden[i]===1)forbidden|=bit(i);
  const x=Math.floor(i/grid.ny),y=i%grid.ny;let u=0n,d=0n;
  for(let j=0;j<n;j++){const a=Math.floor(j/grid.ny),b=j%grid.ny;if(a>=x&&b>=y)u|=bit(j);if(a<=x&&b<=y)d|=bit(j);}
  up.push(u);down.push(d);
 }
 let state=[[0n,full],[0n,full]];
 for(const o of observations){
  need(exact(o,['x','y','base','head'])&&int(o.x,0,grid.nx-1)&&int(o.y,0,grid.ny-1)&&[0,1].includes(o.base)&&[0,1].includes(o.head),'frontier observation');
  const i=o.x*grid.ny+o.y,b=bit(i);
  need(!(seen&b),'duplicate frontier observation');seen|=b;
  if((forbidden&b)&&o.head===1){physicalHeadViolation|=b;if(o.base===0)physicalRegression|=b;}
  if(state)state=branch(state,i,[o.base,o.head],up,down);
 }
 return {n,full,forbidden,seen,physicalRegression,physicalHeadViolation,state,up,down,bit,conditional:Object.values(assumptions).every(hash)};
}
function branch(state,i,pair,up,down){
 const s=state.map(([l,u],j)=>pair[j]?[l|up[i],u]:[l,u&~down[i]]);
 return s.some(([l,u])=>l&~u)?null:s;
}
function region(s,forbidden){const [[bl,bu],[hl,hu]]=s;return [hl&~bu&forbidden,hu&~bl&forbidden];}
const bounds=(a,b)=>({lower:count(a),upper:count(b)});
function evaluate(request){
 const p=prepare(request);
 const observed=bounds(p.physicalRegression,p.physicalRegression|(p.forbidden&~p.seen));
 const common={version:1,kind:'PERMISSION_FRONTIER_CERTIFICATE',requestSha256:evidenceDigest(request),domainSize:p.n,unit:'forbidden grid configurations',forbiddenSize:count(p.forbidden),observedPairs:request.observations.length,observedRegressionMass:count(p.physicalRegression),observedHeadViolationMass:count(p.physicalHeadViolation),unconditionalObservationBounds:observed,executionAuthenticated:false,integrationAuthorized:false};
 const refusal=(status,reason)=>({...common,status,reason,regressionMass:null,modelTransferEstablished:false,decision:p.physicalHeadViolation?'REJECTED_OBSERVED_VIOLATION':'INCONCLUSIVE'});
 if(!p.state)return refusal('INCONSISTENT','MONOTONICITY_CONTRADICTED');
 if(!p.conditional)return refusal('OBSERVATIONS_ONLY','INDEPENDENT_MONOTONICITY_PINS_MISSING');
 const [low,high]=region(p.state,p.forbidden);
 const [[bl,bu],[hl,hu]]=p.state;
 return {...common,status:'CONDITIONAL_MODEL_BOUND',assumptions:['both pinned policies isotone on this exact grid and stratum','observations authentic and deterministic','otherwise independent BASE and HEAD completions'],proofPinsVerified:false,modelTransferEstablished:false,regressionMass:bounds(low,high),repairMass:bounds(bl&~hu&p.forbidden,bu&~hl&p.forbidden),persistentMass:bounds(bl&hl&p.forbidden,bu&hu&p.forbidden),headViolationMass:bounds(hl&p.forbidden,hu&p.forbidden),lowerRegionHex:low.toString(16),upperRegionHex:high.toString(16),decision:p.physicalHeadViolation?'REJECTED_OBSERVED_VIOLATION':'INCONCLUSIVE'};
}
export function certifyPermissionFrontier(request){
 const result=evaluate(request),packet={request,result};
 return {packet,digest:evidenceDigest(packet)};
}
export function replayPermissionFrontier(packet,{expectedDigest}={}){
 need(exact(packet,['request','result']),'frontier packet');
 const d=evidenceDigest(packet);if(expectedDigest!==undefined)need(hash(expectedDigest)&&d===expectedDigest,'frontier external digest');
 need(evidenceDigest(evaluate(packet.request))===evidenceDigest(packet.result),'frontier replay mismatch');
 return {valid:true,anchored:expectedDigest!==undefined,result:packet.result};
}
// Minimax on the two unknown surfaces, with exact rational tie comparison.
// Selection is a planning hypothesis, not a source of structural proof.
export function nextPermissionFrontierProbe(request){
 const p=prepare(request);if(!p.state||!p.conditional)return null;
 let best=null;
 for(let i=0;i<p.n;i++){
  if(p.seen&p.bit(i))continue;
  const scores=[];
  for(const b of [0,1])for(const h of [0,1]){
   const s=branch(p.state,i,[b,h],p.up,p.down);if(s)scores.push(s.reduce((n,[l,u])=>n+count(u^l),0));
  }
  const worst=Math.max(...scores),sum=scores.reduce((a,b)=>a+b,0),k=scores.length;
  if(!best||worst<best.worst||worst===best.worst&&sum*best.k<best.sum*k)best={i,worst,sum,k};
 }
 if(!best)return null;
 const known=p.state.reduce((n,[l,u])=>n+count(u^l),0);
 if(known===0)return null;
 return {x:Math.floor(best.i/request.grid.ny),y:best.i%request.grid.ny,worstUnknownSurfaceSize:best.worst,meanUnknownSurfaceSize:{numerator:best.sum,denominator:best.k},scope:'minimax one-step model-conditional planning only'};
}
