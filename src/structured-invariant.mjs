// I79: exact evaluation of untrusted subset-count structural hypotheses.
// Hypothetical constraints never modify the certified K,D or the decision.
const need=(v,m)=>{if(!v)throw Error(m);};
const sum=a=>a.reduce((s,v)=>s+v,0);
const int=(v,l,h)=>Number.isSafeInteger(v)&&!Object.is(v,-0)&&v>=l&&v<=h;
export function validateStructure(s){need(s&&Object.keys(s).join(',')==='maxInvariants'&&int(s.maxInvariants,0,4),'structure config');}
export function validateInvariant(h,n){
 need(h&&Object.keys(h).sort().join(',')==='mask,total'&&Array.isArray(h.mask)&&h.mask.length===n&&h.mask.every(v=>v===0||v===1)&&sum(h.mask)>=2&&int(h.total,0,sum(h.mask)),'subset invariant');
}
export function assessInvariant(h,spec,cases,observations,transfer,weights){
 validateInvariant({mask:h.mask,total:h.total},cases.length);
 const ref=spec.models.find(m=>m.id===spec.referenceId).predictions,known=new Map(observations.filter(r=>r.label!==null).map(r=>[r.caseId,r.label]));
 let observedInside=0,unknownInside=0,K0=0,D0=0,center=0;
 // Four groups: model label 0/1 crossed with outside/inside subset.
 const groups=[[],[],[],[]];
 for(let i=0;i<cases.length;i++){
  const y=known.get(cases[i].id),inside=h.mask[i];
  if(y===undefined){unknownInside+=inside;groups[2*ref[i]+inside].push(weights[i]);}
  else{K0+=y;D0+=Number(y!==ref[i]);center+=weights[i]*y;observedInside+=inside*y;}
 }
 const remaining=h.total-observedInside;
 const status=remaining<0||remaining>unknownInside?'REFUTED_BY_OBSERVATIONS':unknownInside===0?'VERIFIED_ON_OBSERVED_SUBSET':'UNVERIFIED_HYPOTHESIS';
 const result={id:h.id,status,observedInside,unknownInside,remainingRequired:remaining,subsetSize:sum(h.mask),hypotheticalGoal:null,feasibleCountPatterns:0,conditionalStatus:'NOT_EVALUATED',oracleAuthority:false,integrationAuthorized:false};
 if(status==='REFUTED_BY_OBSERVATIONS')return result;
 if(!transfer.combinedTotals.length){result.conditionalStatus='BASE_CONFIDENCE_SET_EMPTY';return result;}
 const K=new Set(transfer.direct.compatibleTotals),D=new Set(transfer.disagreement.compatibleTotals);
 const prefix=xs=>{const p=[0];for(const v of xs)p.push(p.at(-1)+v);return p;};
 const low=groups.map(g=>prefix(g.slice().sort((a,b)=>a-b))),high=groups.map(g=>prefix(g.slice().sort((a,b)=>b-a)));
 const [n00,n01,n10,n11]=groups.map(g=>g.length);
 let lo=Infinity,hi=-Infinity,patterns=0;
 for(let a=Math.max(0,remaining-n11);a<=Math.min(n01,remaining);a++){
  const b=remaining-a;
  for(let c=0;c<=n00;c++)for(let d=0;d<=n10;d++){
   if(!K.has(K0+a+b+c+d)||!D.has(D0+a+c+n10+n11-b-d))continue;
   const counts=[c,a,d,b];
   lo=Math.min(lo,center+sum(counts.map((k,j)=>low[j][k])));
   hi=Math.max(hi,center+sum(counts.map((k,j)=>high[j][k])));patterns++;
  }
 }
 result.feasibleCountPatterns=patterns;
 result.hypotheticalGoal=patterns?{lower:lo,upper:hi}:null;
 result.conditionalStatus=patterns?'FEASIBLE_IF_HYPOTHESIS_TRUE':'INCOMPATIBLE_WITH_CURRENT_K_D_SET';
 return result;
}
export function structureReport(invariants,spec,cases,observations,transfer,weights,certifiedGoal){
 const hypotheses=invariants.map(h=>{
  const r=assessInvariant(h,spec,cases,observations,transfer,weights);
  const potential=r.hypotheticalGoal&&certifiedGoal?certifiedGoal.upper-certifiedGoal.lower-(r.hypotheticalGoal.upper-r.hypotheticalGoal.lower):null;
  need(potential===null||potential>=0,'hypothetical containment');
  return {...r,hypotheticalWidthReduction:potential};
 });
 return {kind:'STRUCTURAL_HYPOTHESIS_ASSESSMENT',hypotheses,scope:'each proposal separately, exact observation constraints and hypothetical intersection with fixed K,D; never used to tighten the actual certificate without independent proof',statisticalGuaranteeForInventions:false,integrationAuthorized:false};
}
export function invariantChallenges(invariants,reports,cases){
 return new Map(cases.map((c,i)=>[c.id,invariants.filter((h,j)=>h.mask[i]===1&&reports[j].status==='UNVERIFIED_HYPOTHESIS'&&(reports[j].remainingRequired===0||reports[j].remainingRequired===reports[j].unknownInside)).length]));
}
