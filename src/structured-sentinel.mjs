// Exact finite-population confidence sequence with predictable directed withdrawals.
import {randomInt} from 'node:crypto';
import {structuredDataDigest as digest} from './structured-evidence.mjs';
const need=(v,m)=>{if(!v)throw Error(m);};
const int=(v,l,h)=>Number.isSafeInteger(v)&&!Object.is(v,-0)&&v>=l&&v<=h;
export function validateSentinelOptions(s){
 need(s&&Object.keys(s).sort().join(',')==='alphaDenominator,continueAfterWitness,every,targetWidth'&&int(s.alphaDenominator,4,1000)&&int(s.every,2,8)&&typeof s.continueAfterWitness==='boolean'&&(s.targetWidth===null||int(s.targetWidth,0,64)),'sentinel options');
}
export function drawSentinel(remaining,controlledIndex){
 need(Array.isArray(remaining)&&remaining.length>0&&remaining.length<=64,'sentinel population');
 const draw={method:controlledIndex===undefined?'HOST_CRYPTO_RANDOM_INT':'CONTROLLED_TEST_INDEX',populationSha256:digest(remaining),size:remaining.length,index:controlledIndex===undefined?randomInt(remaining.length):controlledIndex};verifyDraw(draw,remaining);return draw;
}
export function verifyDraw(draw,remaining){
 need(draw&&Object.keys(draw).sort().join(',')==='index,method,populationSha256,size'&&['HOST_CRYPTO_RANDOM_INT','CONTROLLED_TEST_INDEX'].includes(draw.method)&&draw.populationSha256===digest(remaining)&&draw.size===remaining.length&&int(draw.index,0,remaining.length-1),'sentinel draw binding');
 return remaining[draw.index];
}
// q=(2*random positives+1)/(2*random draws+2), strictly interior.
// At endpoints the possible factor is q or 1-q, hence expectation <=1.
// Eliminate crossed hypotheses permanently; directed labels only update the frame.
export function regressionConfidenceSequence(N,steps,alphaDenominator){
 need(int(N,1,64)&&int(alphaDenominator,4,1000)&&Array.isArray(steps)&&steps.length<=N,'confidence domain');
 const bets=Array.from({length:N+1},()=>({a:1n,b:1n,alive:true}));
 let t=0,s=0,random=0,randomPositive=0,directed=0,unknown=false,controlled=false;
 // Validate the full transcript even when inference must stop at the first missing label.
 for(const row of steps)need(row&&Object.keys(row).sort().join(',')==='label,mode'&&['DIRECTED','HOST_CRYPTO_RANDOM_INT','CONTROLLED_TEST_INDEX'].includes(row.mode)&&[0,1,null].includes(row.label),'confidence observation');
 for(const row of steps){
  need(row&&Object.keys(row).sort().join(',')==='label,mode'&&['DIRECTED','HOST_CRYPTO_RANDOM_INT','CONTROLLED_TEST_INDEX'].includes(row.mode)&&[0,1,null].includes(row.label),'confidence observation');
  if(row.mode==='CONTROLLED_TEST_INDEX')controlled=true;
  if(row.label===null){unknown=true;break;}
  const y=row.label,remaining=N-t,qn=BigInt(2*randomPositive+1),qd=BigInt(2*random+2);
  for(let k=0;k<=N;k++){
   const e=bets[k];if(!e.alive)continue;
   const positive=k-s;
   if(positive<0||positive>remaining||y===1&&positive===0||y===0&&positive===remaining){e.alive=false;continue;}
   if(row.mode!=='DIRECTED'){
    const num=y?qn:qd-qn,den=y?positive:remaining-positive;
    e.a*=num*BigInt(remaining);e.b*=qd*BigInt(den);
    if(e.a>=BigInt(alphaDenominator)*e.b)e.alive=false;
   }
  }
  t++;s+=y;
  if(row.mode==='DIRECTED')directed++;else{random++;randomPositive+=y;}
  for(let k=0;k<=N;k++)if(k<s||k>s+N-t)bets[k].alive=false;
 }
 const compatible=bets.flatMap((e,k)=>e.alive?[k]:[]);
 return {kind:'FINITE_REGRESSION_CONFIDENCE_SEQUENCE',status:controlled?'CONTROLLED_ONLY':unknown?'PREFIX_ONLY_MISSING_OBSERVATION':!compatible.length?'EMPTY_CONFIDENCE_SET':random===0?'NO_RANDOM_OBSERVATIONS':'CONDITIONAL_RANDOMIZATION_BOUND',population:N,completePrefix:t,directed,random,randomPositive,observedRegressions:s,alpha:{numerator:1,denominator:alphaDenominator},compatibleTotals:compatible,bounds:compatible.length?{lower:compatible[0],upper:compatible.at(-1)}:null,deterministicBounds:{lower:s,upper:s+N-t},scope:'fixed deterministic labels, authentic complete prefix, fresh uniform draws from remaining cases, predictable directed choices; simultaneous over time under these assumptions',randomizationAuthenticated:false,executionAuthenticated:false,integrationAuthorized:false};
}
