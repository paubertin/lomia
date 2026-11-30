// I76: bounded abstract binary models of contract regression, not trusted oracles.
import {structuredDataDigest as digest} from './structured-evidence.mjs';
import {regressionConfidenceSequence} from './structured-sentinel.mjs';
const need=(x,m)=>{if(!x)throw Error(m);};
const exact=(x,k)=>x&&typeof x==='object'&&!Array.isArray(x)&&Object.keys(x).length===k.length&&k.every(y=>Object.hasOwn(x,y));
const int=(x,a,b)=>Number.isSafeInteger(x)&&!Object.is(x,-0)&&x>=a&&x<=b;
const id=x=>typeof x==='string'&&/^[a-zA-Z0-9][a-zA-Z0-9_.-]{0,63}$/.test(x);
export function validateAdviser(spec,cases){
 need(exact(spec,['models','referenceId','minCalibrationPairs','maxExcessErrors'])&&Array.isArray(spec.models)&&spec.models.length>=2&&spec.models.length<=8&&int(spec.minCalibrationPairs,1,64)&&int(spec.maxExcessErrors,0,64),'adviser config');
 const ids=new Set();
 for(const m of spec.models){
  need(exact(m,['id','predictions'])&&id(m.id)&&!ids.has(m.id)&&Array.isArray(m.predictions)&&m.predictions.length===cases.length&&m.predictions.every(x=>x===0||x===1),'abstract model');
  ids.add(m.id);
 }
 need(ids.has(spec.referenceId),'fixed reference model');
}
export function initialAdviser(){return {pairedPredictions:0,adviserErrors:0,mathErrors:0,attempts:0,admittedCalls:0,invalidCalls:0,failedCalls:0,cancelledCalls:0,selectedCases:0,overlapWithMath:0,adviserMarginalPairs:0,mathMarginalPairs:0,advisedEstimatedCost:0,mathEstimatedCost:0,modelMs:0,promptTokensKnown:0,completionTokensKnown:0,promptTokenUnknownCalls:0,completionTokenUnknownCalls:0,records:[]};}
export function modelView(spec,cases,observations){
 const index=new Map(cases.map((c,i)=>[c.id,i]));
 const scored=spec.models.map(m=>{
  let errors=0,known=0;
  for(const r of observations)if(r.label!==null){need(index.has(r.caseId),'model case');known++;errors+=Number(m.predictions[index.get(r.caseId)]!==r.label);}
  return {id:m.id,errors,known};
 });
 // No refuted model can provide a certificate. Retain minimum empirical loss models
 // as planning hypotheses, including after every model is contradicted.
 const min=Math.min(...scored.map(m=>m.errors)),best=scored.filter(m=>m.errors===min);
 const active=spec.models.filter(m=>best.some(x=>x.id===m.id));
 return {scored,bestModelId:best[0].id,active,allRefuted:min>0,index};
}
export function discrimination(view,caseId){
 const i=view.index.get(caseId),positive=view.active.reduce((n,m)=>n+m.predictions[i],0);
 return positive*(view.active.length-positive);
}
export function adviserAllowed(spec,state){
 return state.pairedPredictions<spec.minCalibrationPairs||state.adviserErrors-state.mathErrors<=spec.maxExcessErrors;
}
function pairCoverage(view,ids){
 const out=new Set();
 for(const caseId of ids){
  const k=view.index.get(caseId);need(k!==undefined,'discrimination case');
  for(let i=0;i<view.active.length;i++)for(let j=i+1;j<view.active.length;j++)if(view.active[i].predictions[k]!==view.active[j].predictions[k])out.add(i+':'+j);
 }
 return out;
}
export function scoreAdvice(spec,cases,prior,state,selection,mathIds,labels,modelMs,proposal,priorities,chosenOverride){
 const next={...state,records:state.records.slice()};
 if(proposal.status==='NOT_REQUESTED')return next;
 next.attempts++;next.modelMs+=modelMs;
 for(const [key,sum,unknown] of [['promptTokens','promptTokensKnown','promptTokenUnknownCalls'],['completionTokens','completionTokensKnown','completionTokenUnknownCalls']]){
  const v=proposal.metadata?.[key];
  if(int(v,0,1000000000))next[sum]+=v;else next[unknown]++;
 }
 if(selection.status!=='ADMITTED'){
  if(proposal.status==='CALL_FAILED')next.failedCalls++;
  else if(proposal.status==='CANCELLED')next.cancelledCalls++;
  else next.invalidCalls++;
  next.records.push({status:selection.status,modelMs});
  return next;
 }
 const view=modelView(spec,cases,prior),chosen=chosenOverride??spec.models.find(x=>x.id===selection.hypothesis),math=spec.models.find(x=>x.id===view.bestModelId);
 need((chosen||selection.hypothesis===null)&&math,'admitted model identity');
 let count=0,ae=0,me=0;
 for(const r of labels)if(r.label!==null&&chosen){
  const i=view.index.get(r.caseId);count++;ae+=Number(chosen.predictions[i]!==r.label);me+=Number(math.predictions[i]!==r.label);
 }
 const overlap=selection.advisedIds.filter(x=>mathIds.includes(x)).length;
 const reserve=pairCoverage(view,selection.ids.filter(x=>!selection.advisedIds.includes(x)));
 const marginal=ids=>[...pairCoverage(view,ids)].filter(x=>!reserve.has(x)).length;
 const am=marginal(selection.advisedIds),mm=marginal(mathIds);
 const cost=new Map(priorities.map(p=>[p.caseId,p.estimatedCost])),estimated=ids=>ids.reduce((s,id)=>s+cost.get(id),0);
 const ac=estimated(selection.advisedIds),mc=estimated(mathIds);
 next.advisedEstimatedCost+=ac;next.mathEstimatedCost+=mc;
 next.pairedPredictions+=count;next.adviserErrors+=ae;next.mathErrors+=me;next.admittedCalls++;next.selectedCases+=selection.advisedIds.length;next.overlapWithMath+=overlap;next.adviserMarginalPairs+=am;next.mathMarginalPairs+=mm;
 next.records.push({status:'ADMITTED',modelId:chosen?.id??null,baselineModelId:chosen?math.id:null,observedPairs:count,adviserErrors:ae,mathErrors:me,selectedCases:selection.advisedIds.length,overlapWithMath:overlap,adviserMarginalPairs:am,mathMarginalPairs:mm,advisedEstimatedCost:ac,mathEstimatedCost:mc,modelMs});
 return next;
}
// Family of two fixed targets. Bonferroni allocation alpha/2 each;
// no independence between the two certificates is assumed.
export function transferReport(spec,cases,observations,alphaDenominator){
 need(Array.isArray(cases)&&cases.length>=1&&cases.length<=64&&cases.every(c=>id(c.id))&&new Set(cases.map(c=>c.id)).size===cases.length,'transfer domain');
 validateAdviser(spec,cases);
 need(int(alphaDenominator,4,500)&&Array.isArray(observations)&&observations.length<=cases.length,'transfer risk/transcript');
 const ids=new Set(cases.map(c=>c.id)),seen=new Set();
 for(const r of observations){
  need(exact(r,['caseId','mode','label'])&&ids.has(r.caseId)&&!seen.has(r.caseId)&&['DIRECTED','HOST_CRYPTO_RANDOM_INT','CONTROLLED_TEST_INDEX'].includes(r.mode)&&[0,1,null].includes(r.label),'transfer observation');
  seen.add(r.caseId);
 }
 const ref=spec.models.find(m=>m.id===spec.referenceId),view=modelView(spec,cases,observations),N=cases.length;
 const modelMass=ref.predictions.reduce((n,x)=>n+x,0);
 const steps=observations.map(r=>({mode:r.mode,label:r.label}));
 const residual=observations.map(r=>({mode:r.mode,label:r.label===null?null:Number(ref.predictions[view.index.get(r.caseId)]!==r.label)}));
 const direct=regressionConfidenceSequence(N,steps,2*alphaDenominator),disagreement=regressionConfidenceSequence(N,residual,2*alphaDenominator);
 let pos=0,neg=0,unknownZero=N-modelMass,unknownOne=modelMass;
 for(const r of observations)if(r.label!==null){
  const p=ref.predictions[view.index.get(r.caseId)];if(p===0){unknownZero--;pos+=r.label;}else{unknownOne--;neg+=1-r.label;}
 }
 const center=modelMass+pos-neg;
 const signed={lower:center-unknownOne,upper:center+unknownZero};
 // For a possible total discrepancy d, the unknown false negatives a and
 // unknown false positives b obey a+b=d-pos-neg. Enumerate attainable signed
 // sums a-b, preserving parity rather than widening to an interval.
 const possible=new Set();
 for(const d of disagreement.compatibleTotals){
  const u=d-pos-neg;
  for(let a=Math.max(0,u-unknownOne);a<=Math.min(unknownZero,u);a++)possible.add(center+2*a-u);
 }
 const viaTotals=[...possible].sort((a,b)=>a-b);
 const joint=direct.compatibleTotals.filter(k=>possible.has(k));
 const hull=x=>x.length?{lower:x[0],upper:x.at(-1)}:null;
 return {kind:'FIXED_ABSTRACTION_TRANSFER',status:!joint.length?'EMPTY_JOINT_SET':direct.status,referenceId:ref.id,referenceSha256:digest(ref),modelMass,observedFalseNegative:pos,observedFalsePositive:neg,unobservedModelZero:unknownZero,unobservedModelOne:unknownOne,deterministicSignedBounds:signed,direct,disagreement,viaDisagreementTotals:viaTotals,viaDisagreement:hull(viaTotals),combinedTotals:joint,combined:hull(joint),familyAlpha:{numerator:1,denominator:alphaDenominator},allocation:'two predeclared fixed targets, each alpha/2; union bound over time',scope:'conditional on authentic fixed regression labels and fresh uniform sentinel draws; no assertion of executable equivalence',empiricalModels:view.scored,allModelsRefuted:view.allRefuted,randomizationAuthenticated:false,executionAuthenticated:false,integrationAuthorized:false};
}
