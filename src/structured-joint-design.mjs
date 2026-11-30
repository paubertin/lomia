// I81: exact bounded joint design on the frozen finite K,D admissible set.
import {batchGain,optimizedPlan} from './structured-goal-optimal.mjs';
import {createHash} from 'node:crypto';
const need=(v,m)=>{if(!v)throw Error(m);};
const sum=a=>a.reduce((s,v)=>s+v,0);
export function validateJoint(o){
 need(o&&Object.keys(o).join(',')==='maxCandidates'&&Number.isSafeInteger(o.maxCandidates)&&o.maxCandidates>=4&&o.maxCandidates<=8,'joint shortlist cap');
}
export function propagateLabels(spec,cases,obs,transfer){
 const m=spec.models.find(x=>x.id===spec.referenceId).predictions,known=new Map(obs.filter(x=>x.label!==null).map(x=>[x.caseId,x.label]));
 let fn=0,fp=0;const groups=[[],[]];
 for(let i=0;i<cases.length;i++){
  const y=known.get(cases[i].id);
  if(y===undefined)groups[m[i]].push(cases[i].id);
  else if(y!==m[i])m[i]?fp++:fn++;
 }
 const K=new Set(transfer.direct.compatibleTotals),M=sum(m),pairs=[];
 for(const d of transfer.disagreement.compatibleTotals){
  const u=d-fn-fp;
  for(let a=Math.max(0,u-groups[1].length);a<=Math.min(groups[0].length,u);a++){
   const b=u-a;if(K.has(M+fn-fp+a-b))pairs.push([a,b]);
  }
 }
 const forced=[],residualRanges=pairs.length?groups.map((g,j)=>{
  const lower=Math.min(...pairs.map(p=>p[j])),upper=Math.max(...pairs.map(p=>p[j]));
  if(upper===0||lower===g.length)for(const id of g)forced.push({caseId:id,label:upper===0?j:1-j});
  return {referenceLabel:j,unknown:g.length,lower,upper};
 }):null;
 return {kind:'FROZEN_COUNT_PROPAGATION',feasibleCountPairs:pairs.length,residualRanges,forced,scope:'logical implication on the current joint K,D coverage event only; not executable observations or additional betting labels',integrationAuthorized:false};
}
function subsets(ids,k,start=0,prefix=[]){
 if(k===0)return [prefix];
 const out=[];for(let i=start;i<=ids.length-k;i++)out.push(...subsets(ids,k-1,i+1,[...prefix,ids[i]]));return out;
}
export function jointPlan(view,remaining,priorities,weights,objective,salt,step,count,spec,cases,obs,transfer,challenges,maxCandidates){
 need(objective==='CERTIFICATION'&&count>=1&&count<=4&&count<=remaining.length,'joint design scope');
 validateJoint({maxCandidates});
 const greedy=optimizedPlan(view,remaining,priorities,weights,objective,salt,step,count,spec,cases,obs,transfer,challenges);
 const hash=id=>createHash('sha256').update(salt+'|'+step+'|'+id).digest('hex');
 const cmp=(a,b)=>{const x=greedy.values.get(a),y=greedy.values.get(b);
  return (y.guaranteedGain??-1)-(x.guaranteedGain??-1)||(y.potentialGain??-1)-(x.potentialGain??-1)||priorities.get(a).estimatedCost-priorities.get(b).estimatedCost||hash(a).localeCompare(hash(b))||a.localeCompare(b);};
 const pool=[...greedy.ids,...remaining.map(c=>c.id).filter(id=>!greedy.ids.includes(id)).sort(cmp)].slice(0,maxCandidates);
 const evaluated=subsets(pool,count).map(ids=>({...batchGain(spec,cases,obs,transfer,weights,ids),ids,cost:sum(ids.map(id=>priorities.get(id).estimatedCost))}));
 const compare=(a,b)=>(b.guaranteedGain??-1)-(a.guaranteedGain??-1)||(b.potentialGain??-1)-(a.potentialGain??-1)||a.cost-b.cost||hash(a.ids.slice().sort().join('|')).localeCompare(hash(b.ids.slice().sort().join('|')));
 const ordered=evaluated.slice().sort(compare),best=ordered[0],baseline=evaluated.find(x=>x.ids.every(id=>greedy.ids.includes(id)));
 need(best&&baseline&&compare(best,baseline)<=0,'joint optimum or greedy baseline missing');
 const dominates=(a,b)=>(a.guaranteedGain??-1)>=(b.guaranteedGain??-1)&&(a.potentialGain??-1)>=(b.potentialGain??-1)&&a.cost<=b.cost&&((a.guaranteedGain??-1)>(b.guaranteedGain??-1)||(a.potentialGain??-1)>(b.potentialGain??-1)||a.cost<b.cost);
 const pareto=evaluated.filter(b=>!evaluated.some(a=>dominates(a,b)));
 const info={kind:'BOUNDED_EXACT_JOINT_DESIGN',pool,remainingCount:remaining.length,globalWithinRemaining:pool.length===remaining.length,evaluatedCount:evaluated.length,paretoCount:pareto.length,best,greedy:baseline,guaranteedImprovement:best.guaranteedGain===null||baseline.guaranteedGain===null?null:best.guaranteedGain-baseline.guaranteedGain,scope:'exact nonadaptive batch minimax within declared pool; complete authentic observations and frozen joint coverage required; not global multi-step optimum'};
 return {ids:best.ids,values:greedy.values,trace:greedy.trace,joint:info};
}
