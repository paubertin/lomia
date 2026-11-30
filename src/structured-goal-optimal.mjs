// I78: exact finite completion optimization, conditional on the frozen K,D sets.
import {goalBounds,candidateVectors} from './structured-pareto.mjs';
import {createHash} from 'node:crypto';
const need=(v,m)=>{if(!v)throw Error(m);};
const sum=a=>a.reduce((s,x)=>s+x,0);
const width=b=>b===null?null:b.upper-b.lower;
export function validateOptimization(o){
 need(o&&Object.keys(o).sort().join(',')==='exploreEvery'&&Number.isInteger(o.exploreEvery)&&o.exploreEvery>=2&&o.exploreEvery<=8,'optimization schedule');
}
function problem(spec,cases,obs,weights){
 const m=spec.models.find(x=>x.id===spec.referenceId).predictions, known=new Map(obs.filter(x=>x.label!==null).map(x=>[x.caseId,x.label]));
 let center=0,fn=0,fp=0;const groups=[[],[]];
 for(let i=0;i<cases.length;i++){
  const y=known.get(cases[i].id);center+=weights[i]*m[i];
  if(y===undefined)groups[m[i]].push({id:cases[i].id,c:weights[i]*(1-2*m[i])||0});
  else{center+=weights[i]*(y-m[i]);if(y!==m[i])m[i]?fp++:fn++;}
 }
 return {center,fn,fp,groups,M:sum(m)};
}
function counts(p,t){
 const out=[],K=new Set(t.direct.compatibleTotals);
 for(const d of t.disagreement.compatibleTotals){
  const u=d-p.fn-p.fp;
  for(let a=Math.max(0,u-p.groups[1].length);a<=Math.min(p.groups[0].length,u);a++){
   const b=u-a;if(K.has(p.M+p.fn-p.fp+a-b))out.push([a,b]);
  }
 }
 return out;
}
// Cardinality subproblem min c.x subject to sum x=k and 0<=x<=1.
// dual lower bound k*lambda + sum min(0,c_i-lambda).
// Sign reversal gives the upper bound. Integer primal witnesses attain it.
function solveGroup(g,k,sign){
 const sorted=g.map(x=>({id:x.id,c:sign*x.c||0})).sort((a,b)=>a.c-b.c||a.id.localeCompare(b.id));
 const lambda=k===0?(sorted[0]?.c??0):sorted[k-1].c;
 const ids=sorted.slice(0,k).map(x=>x.id),value=sum(sorted.slice(0,k).map(x=>x.c));
 return {lambda,value,ids};
}
function checkGroup(g,k,sign,w){
 need(Number.isSafeInteger(w.lambda)&&Array.isArray(w.ids)&&w.ids.length===k&&new Set(w.ids).size===k,'dual witness shape');
 const c=new Map(g.map(x=>[x.id,sign*x.c]));
 need(w.ids.every(id=>c.has(id)),'primal admissibility');
 const primal=sum(w.ids.map(id=>c.get(id))),dual=k*w.lambda+sum([...c.values()].map(v=>Math.min(0,v-w.lambda)));
 need(primal===w.value&&dual===primal,'primal dual gap');
 return primal;
}
function localDecomposition(p,lower,upper){
 if(!lower||!upper)return null;
 const l=new Set(lower.groups.flatMap(g=>g.ids)),u=new Set(upper.groups.flatMap(g=>g.ids));
 return p.groups.flatMap((g,j)=>g.map(x=>({caseId:x.id,lowerResidual:l.has(x.id)?x.c:0,upperResidual:u.has(x.id)?x.c:0,spread:(u.has(x.id)?x.c:0)-(l.has(x.id)?x.c:0),lowerReducedCost:(x.c-lower.groups[j].lambda)||0,upperReducedCost:(-x.c-upper.groups[j].lambda)||0})));
}
export function certifyGoalOptimization(spec,cases,obs,transfer,weights){
 const p=problem(spec,cases,obs,weights),rows=[];
 for(const [a,b] of counts(p,transfer)){
  const lower=[solveGroup(p.groups[0],a,1),solveGroup(p.groups[1],b,1)];
  const upper=[solveGroup(p.groups[0],a,-1),solveGroup(p.groups[1],b,-1)];
  rows.push({a,b,lowerDual:lower.map(x=>x.lambda),upperDual:upper.map(x=>x.lambda),lower:p.center+sum(lower.map(x=>x.value)),upper:p.center-sum(upper.map(x=>x.value))});
 }
 const lower=rows.reduce((best,x)=>best===null||x.lower<best.lower?x:best,null),upper=rows.reduce((best,x)=>best===null||x.upper>best.upper?x:best,null);
 const witness=(row,sign)=>row===null?null:{a:row.a,b:row.b,groups:[solveGroup(p.groups[0],row.a,sign),solveGroup(p.groups[1],row.b,sign)]};
 const packet={kind:'FINITE_CARDINALITY_PRIMAL_DUAL',center:p.center,rows,interval:lower?{lower:lower.lower,upper:upper.upper}:null,lowerWitness:witness(lower,1),upperWitness:witness(upper,-1),scope:'exact conditional finite completion extrema; no execution authentication or CRE energy identity',integrationAuthorized:false};
 packet.local=localDecomposition(p,packet.lowerWitness,packet.upperWitness);
 verifyGoalOptimization(spec,cases,obs,transfer,weights,packet);return packet;
}
export function verifyGoalOptimization(spec,cases,obs,transfer,weights,packet){
 const p=problem(spec,cases,obs,weights),ab=counts(p,transfer);
 need(packet.kind==='FINITE_CARDINALITY_PRIMAL_DUAL'&&packet.center===p.center&&packet.integrationAuthorized===false&&packet.rows.length===ab.length,'dual certificate domain');
 let lo=Infinity,hi=-Infinity;
 for(let i=0;i<ab.length;i++){
  const r=packet.rows[i],[a,b]=ab[i];need(r.a===a&&r.b===b,'dual count coverage');
  const dual=(sign,l)=>{need(Array.isArray(l)&&l.length===2&&l.every(Number.isSafeInteger),'dual thresholds');return sum(p.groups.map((g,j)=>[a,b][j]*l[j]+sum(g.map(x=>Math.min(0,sign*x.c-l[j])))));};
  need(r.lower===p.center+dual(1,r.lowerDual)&&r.upper===p.center-dual(-1,r.upperDual)&&r.lower<=r.upper,'dual row bounds');
  lo=Math.min(lo,r.lower);hi=Math.max(hi,r.upper);
 }
 if(!ab.length){need(packet.interval===null&&packet.lowerWitness===null&&packet.upperWitness===null&&packet.local===null,'empty dual certificate');return true;}
 need(packet.interval?.lower===lo&&packet.interval?.upper===hi,'dual extrema');
 for(const [w,sign,target] of [[packet.lowerWitness,1,lo],[packet.upperWitness,-1,hi]]){
  need(w&&ab.some(([a,b])=>a===w.a&&b===w.b)&&w.groups?.length===2,'global witness counts');
  const v=p.center+sign*(checkGroup(p.groups[0],w.a,sign,w.groups[0])+checkGroup(p.groups[1],w.b,sign,w.groups[1]));
  need(v===target,'global primal dual gap');
 }
 need(JSON.stringify(packet.local)===JSON.stringify(localDecomposition(p,packet.lowerWitness,packet.upperWitness))&&sum(packet.local.map(x=>x.spread))===hi-lo,'local witness decomposition');
 return true;
}
// Freeze the current K,D sets: branches add only an exact label, no invented betting update.
// Empty branches are impossible only on the current conditional coverage event.
export function branchValues(spec,cases,obs,transfer,weights,id,view){
 const prior=goalBounds(spec,cases,obs,transfer,weights).conditional;
 if(!prior)return {conditionalAvailable:false,branches:[null,null],guaranteedGain:null,potentialGain:null,expectedGain:null};
 const branches=[0,1].map(label=>goalBounds(spec,cases,[...obs,{caseId:id,mode:'DIRECTED',label}],transfer,weights).conditional);
 const gains=branches.map(b=>b===null?null:width(prior)-width(b));
 const feasible=gains.filter(v=>v!==null);need(feasible.length&&feasible.every(v=>v>=0),'branch containment');
 const k=view.index.get(id),n=view.active.length,positive=view.active.filter(m=>m.predictions[k]===1).length;
 // An expectation is meaningful only under the explicit empirical equal-model mixture,
 // restricted to feasible outcomes. No claim of calibrated probability.
 const masses=[n-positive,positive].map((v,i)=>gains[i]===null?0:v),den=sum(masses);
 return {conditionalAvailable:true,branches,guaranteedGain:Math.min(...feasible),potentialGain:Math.max(...feasible),expectedGain:den?{numerator:sum(masses.map((v,i)=>v*(gains[i]??0))),denominator:den,assumption:'uniform active hypothesis votes conditioned on feasible outcomes; not calibrated'}:null};
}
export function optimizedPlan(view,remaining,priorities,weights,objective,salt,step,count,spec,cases,obs,transfer,challenges){
 const values=new Map(remaining.map(c=>[c.id,branchValues(spec,cases,obs,transfer,weights,c.id,view)])),ids=[],trace=[];
 while(ids.length<count){
  const vectors=candidateVectors(view,remaining.filter(c=>!ids.includes(c.id)).map(c=>c.id),ids,priorities,weights).map(x=>({...x,...values.get(x.id),...(challenges?{invariantChallengeCount:challenges.get(x.id)??0}:{})}));
  const keys=objective==='CERTIFICATION'?['guaranteedGain','potentialGain','guaranteedDeterministicWidthReduction','marginalDiscrimination','predictedDiscovery']:['predictedDiscovery','marginalDiscrimination','guaranteedGain','potentialGain','guaranteedDeterministicWidthReduction'];
  if(challenges)keys.splice(keys.indexOf('marginalDiscrimination')+1,0,'invariantChallengeCount');
  const val=(v,k)=>v[k]??-1;
  const dominates=(a,b)=>keys.every(k=>val(a,k)>=val(b,k))&&a.estimatedCost<=b.estimatedCost&&(keys.some(k=>val(a,k)>val(b,k))||a.estimatedCost<b.estimatedCost);
  const front=vectors.filter(b=>!vectors.some(a=>dominates(a,b)));
  const tie=x=>createHash('sha256').update(salt+'|'+step+'|'+x.id).digest('hex');
  front.sort((a,b)=>{for(const k of keys){const d=val(b,k)-val(a,k);if(d)return d;}return a.estimatedCost-b.estimatedCost||tie(a).localeCompare(tie(b))||a.id.localeCompare(b.id);});
  ids.push(front[0].id);trace.push({front:front.map(x=>x.id),chosen:front[0].id,vector:front[0]});
 }
 return {ids,trace,values};
}

export function batchGain(spec,cases,obs,transfer,weights,ids){
 need(ids.length<=4&&new Set(ids).size===ids.length,'bounded joint lookahead');
 const prior=goalBounds(spec,cases,obs,transfer,weights).conditional;
 if(prior===null)return {feasibleBranches:0,guaranteedGain:null,potentialGain:null};
 let lo=Infinity,hi=-Infinity,n=0;
 for(let mask=0;mask<2**ids.length;mask++){
  const b=goalBounds(spec,cases,[...obs,...ids.map((caseId,i)=>({caseId,mode:'DIRECTED',label:(mask>>i)&1}))],transfer,weights).conditional;
  if(b===null)continue;
  const g=width(prior)-width(b);need(g>=0,'joint branch containment');lo=Math.min(lo,g);hi=Math.max(hi,g);n++;
 }
 need(n>0,'joint branch feasibility');
 return {feasibleBranches:n,guaranteedGain:lo,potentialGain:hi};
}
