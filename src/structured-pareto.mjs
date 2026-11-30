// I77: finite goal-oriented experimental planning. No scalar weighted utility.
import {createHash} from 'node:crypto';
import {modelView} from './structured-adviser.mjs';
const need=(x,m)=>{if(!x)throw Error(m);};
const exact=(x,k)=>x&&typeof x==='object'&&!Array.isArray(x)&&Object.keys(x).length===k.length&&k.every(y=>Object.hasOwn(x,y));
const int=(x,a,b)=>Number.isSafeInteger(x)&&!Object.is(x,-0)&&x>=a&&x<=b;
const sum=x=>x.reduce((a,b)=>a+b,0);
export function validateGoal(g,cases){
 need(exact(g,['weights','maxInventedModels','maxNoValueCalls'])&&Array.isArray(g.weights)&&g.weights.length===cases.length&&g.weights.every(w=>int(w,-1000,1000))&&g.weights.some(w=>w!==0)&&int(g.maxInventedModels,0,4)&&int(g.maxNoValueCalls,1,8),'goal configuration');
}
export function goalBounds(spec,cases,observations,transfer,weights){
 const ref=spec.models.find(m=>m.id===spec.referenceId),idx=new Map(cases.map((c,i)=>[c.id,i]));
 const known=new Map(observations.filter(r=>r.label!==null).map(r=>[r.caseId,r.label]));
 let center=0,pos=0,neg=0;const z=[],o=[];
 for(const [i,c] of cases.entries()){
  const p=ref.predictions[i],w=weights[i],y=known.get(c.id);
  center+=w*p;
  if(y===undefined)(p?o:z).push(p?-w:w);
  else {center+=w*(y-p);if(y!==p)p?neg++:pos++;}
 }
 const det={lower:center+sum([...z,...o].filter(x=>x<0)),upper:center+sum([...z,...o].filter(x=>x>0))};
 const pref=arr=>[0,...arr.map((_,i)=>sum(arr.slice(0,i+1)))];
 const Z=z.slice().sort((a,b)=>a-b),O=o.slice().sort((a,b)=>a-b);
 const zl=pref(Z),zu=pref(Z.slice().reverse()),ol=pref(O),ou=pref(O.slice().reverse());
 const K=new Set(transfer.direct.compatibleTotals),M=transfer.modelMass;
 let lo=Infinity,hi=-Infinity,feasibleCounts=0;
 for(const d of transfer.disagreement.compatibleTotals){
  const u=d-pos-neg;
  for(let a=Math.max(0,u-o.length);a<=Math.min(z.length,u);a++){
   const b=u-a,k=M+pos-neg+a-b;
   if(!K.has(k))continue;
   feasibleCounts++;lo=Math.min(lo,center+zl[a]+ol[b]);hi=Math.max(hi,center+zu[a]+ou[b]);
  }
 }
 return {kind:'SIGNED_GOAL_RESIDUAL_BOUND',modelGoal:sum(weights.map((w,i)=>w*ref.predictions[i])),observedCorrectedCenter:center,deterministic:det,conditional:feasibleCounts?{lower:lo,upper:hi}:null,feasibleCounts,unit:'owner-declared signed integer goal units',familyAlpha:transfer.familyAlpha,scope:'exact extrema over relaxed binary completions constrained by the same fixed-reference K,D sets; no new statistical test, no CRE norm or execution authentication',integrationAuthorized:false};
}
function separated(view,ids){
 const pairs=new Set();
 for(const id of ids){const k=view.index.get(id);for(let i=0;i<view.active.length;i++)for(let j=i+1;j<view.active.length;j++)if(view.active[i].predictions[k]!==view.active[j].predictions[k])pairs.add(i+':'+j);}
 return pairs;
}
export function candidateVectors(view,ids,already,priorities,weights){
 const covered=separated(view,already),base=view.active.find(m=>m.id===view.bestModelId);
 return ids.map(id=>{
  const k=view.index.get(id),cost=priorities.get(id).estimatedCost;
  return {id,predictedDiscovery:base.predictions[k],marginalDiscrimination:[...separated(view,[id])].filter(p=>!covered.has(p)).length,guaranteedDeterministicWidthReduction:Math.abs(weights[k]),estimatedCost:cost};
 });
}
export function paretoFront(v){
 const dominates=(a,b)=>a.predictedDiscovery>=b.predictedDiscovery&&a.marginalDiscrimination>=b.marginalDiscrimination&&a.guaranteedDeterministicWidthReduction>=b.guaranteedDeterministicWidthReduction&&a.estimatedCost<=b.estimatedCost&&(a.predictedDiscovery>b.predictedDiscovery||a.marginalDiscrimination>b.marginalDiscrimination||a.guaranteedDeterministicWidthReduction>b.guaranteedDeterministicWidthReduction||a.estimatedCost<b.estimatedCost);
 return v.filter(b=>!v.some(a=>dominates(a,b)));
}
export function paretoPlan(view,remaining,priorities,weights,objective,salt,step,count,initial=[]){
 const selected=initial.slice(),trace=[];
 const keys=objective==='DISCOVERY'?['predictedDiscovery','marginalDiscrimination','guaranteedDeterministicWidthReduction']:['guaranteedDeterministicWidthReduction','marginalDiscrimination','predictedDiscovery'];
 while(selected.length<count){
  const vectors=candidateVectors(view,remaining.filter(c=>!selected.includes(c.id)).map(c=>c.id),selected,priorities,weights);
  const front=paretoFront(vectors);need(front.length,'empty Pareto front');
  const tie=x=>createHash('sha256').update(salt+'|'+step+'|'+x.id).digest('hex');
  front.sort((a,b)=>{for(const k of keys){const diff=b[k]-a[k];if(diff)return diff;}return a.estimatedCost-b.estimatedCost||tie(a).localeCompare(tie(b))||a.id.localeCompare(b.id);});
  trace.push({front:front.map(x=>x.id),chosen:front[0].id,vector:front[0]});selected.push(front[0].id);
 }
 return {ids:selected,trace};
}
export function initialExperimental(spec){return {models:spec.models,inventions:[],batches:[],noValueCalls:0,advisedWitnesses:0,reserveWitnesses:0,sentinelWitnesses:0,mathWitnesses:0};}
export function experimentalUpdate(s,selection,labels,prior,after,plan,prop,modelMs,campaignMs){
 const next={...s,models:s.models.slice(),inventions:s.inventions.slice(),batches:s.batches.slice()};
 if(selection.invented){next.models.push(selection.invented);next.inventions.push({id:selection.invented.id,priorObservedPairs:prior.known,priorErrors:prior.inventedErrors,prospectiveObservedPairs:labels.filter(x=>x.label!==null).length,prospectiveErrors:labels.filter(x=>x.label!==null&&selection.invented.predictions[plan.index.get(x.caseId)]!==x.label).length});}
 const advised=new Set(selection.advisedIds),reserve=new Set(plan.reservedIds);
 const observed=labels.filter(x=>x.label===1);
 const a=observed.filter(x=>advised.has(x.caseId)).length,r=observed.filter(x=>reserve.has(x.caseId)).length;
 next.advisedWitnesses+=a;next.reserveWitnesses+=r;
 if(selection.status==='INDEPENDENT_SENTINEL')next.sentinelWitnesses+=observed.length;
 else next.mathWitnesses+=observed.length-a-r;
 const marginal=ids=>[...separated(plan.view,ids)].filter(x=>!separated(plan.view,plan.reservedIds).has(x)).length;
 const am=marginal(selection.advisedIds),mm=marginal(plan.mathIds);
 const width=b=>b?b.upper-b.lower:null;
 const before=width(prior.goal.conditional),end=width(after.conditional);
 const record={objective:plan.objective,status:selection.status,advisedWitnesses:a,reserveWitnesses:r,observedRegressions:observed.length,advisedMarginalDiscrimination:am,mathMarginalDiscrimination:mm,deterministicWidthReduction:width(prior.goal.deterministic)-width(after.deterministic),conditionalWidthReduction:before===null||end===null?null:before-end,modelMs,campaignMs,estimatedExperimentCost:sum(selection.ids.map(id=>plan.priorities.get(id).estimatedCost)),advisedEstimatedCost:sum(selection.advisedIds.map(id=>plan.priorities.get(id).estimatedCost)),mathAlternativeEstimatedCost:sum(plan.mathIds.map(id=>plan.priorities.get(id).estimatedCost)),paretoTrace:plan.trace};
 const advisedWidth=sum(selection.advisedIds.map(id=>Math.abs(plan.weights[plan.index.get(id)]))),mathWidth=sum(plan.mathIds.map(id=>Math.abs(plan.weights[plan.index.get(id)])));
 record.advisedPotentialWidthReduction=advisedWidth;record.mathPotentialWidthReduction=mathWidth;
 // Explicit objective-specific gate, not a causal estimator or scalar score.
 const useful=selection.status==='ADMITTED'&&(plan.objective==='DISCOVERY'?(a>0||am>mm):(advisedWidth>mathWidth||am>mm));
 record.positiveGateEvidence=useful;
 if(prop.status!=='NOT_REQUESTED'){if(useful)next.noValueCalls=0;else next.noValueCalls++;}
 next.batches.push(record);return next;
}
