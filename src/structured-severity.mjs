// Quantify the same independently verified structured observations, not a new execution.
import {structuredDataDigest as digest,normalizeStructuredData as norm,integerEqualityValue,linearConservationResidual} from './structured-evidence.mjs';
import {certifyPermissionFrontier} from './quantitative-permission-frontier.mjs';
const need=(x,m)=>{if(!x)throw Error(m);};
const exact=(x,k)=>x&&typeof x==='object'&&!Array.isArray(x)&&Object.keys(x).length===k.length&&k.every(y=>Object.hasOwn(x,y));
const hash=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x);
const int=(x,a,b)=>Number.isSafeInteger(x)&&!Object.is(x,-0)&&x>=a&&x<=b;
export function validateSeverity(spec,contract){
 need(spec&&['OBSERVED_MASS','PERMISSION_FRONTIER','WEIGHTED_EXPOSURE','INTEGER_RESIDUAL','INTEGER_RESIDUAL_CHANGE','INTEGER_RESIDUAL_GRAPH','CONSERVATION_RESIDUALS'].includes(spec.kind),'severity method');
 if(spec.kind==='OBSERVED_MASS'){need(exact(spec,['kind']),'mass specification');return;}
 if(['INTEGER_RESIDUAL','INTEGER_RESIDUAL_CHANGE','INTEGER_RESIDUAL_GRAPH'].includes(spec.kind)){
  const graph=spec.kind==='INTEGER_RESIDUAL_GRAPH';
  const safe=x=>int(x,Number.MIN_SAFE_INTEGER,Number.MAX_SAFE_INTEGER);
  need(exact(spec,graph?['kind','properties','edges']:['kind','properties'])&&Array.isArray(spec.properties)&&spec.properties.length===contract.cases.length&&spec.properties.every((entry,i)=>{
   const c=contract.cases[i];
   if(!exact(entry,['caseId','propertyId','range'])||entry.caseId!==c.id)return false;
   const property=c.properties.find(p=>p.id===entry.propertyId);
   return property?.op==='equals'&&safe(property.value)&&(entry.range===null||exact(entry.range,['min','max'])&&safe(entry.range.min)&&safe(entry.range.max)&&entry.range.min<=entry.range.max);
  }),'integer residual specification');
  if(graph)validateResidualForest(spec.edges,contract.cases);
  return;
 }
 if(spec.kind==='CONSERVATION_RESIDUALS'){
  const decimal=x=>typeof x==='string'&&x.length<=96&&/^(0|-?[1-9][0-9]*)$/.test(x);
  const ids=new Set(),refs=new Set();
  need(exact(spec,['kind','components'])&&contract.cases.length<=64&&Array.isArray(spec.components)&&spec.components.length>=1&&spec.components.length<=8&&spec.components.every(f=>{
   if(!exact(f,['id','unit','properties'])||typeof f.id!=='string'||!/^[a-zA-Z0-9][a-zA-Z0-9_.-]{0,63}$/.test(f.id)||ids.has(f.id)||typeof f.unit!=='string'||Buffer.byteLength(f.unit)>80||!f.unit.trim()||!Array.isArray(f.properties)||f.properties.length!==contract.cases.length)return false;
   ids.add(f.id);
   return f.properties.every((e,i)=>{
    const c=contract.cases[i];if(!exact(e,['caseId','propertyId','range'])||e.caseId!==c.id||!c.properties.some(p=>p.id===e.propertyId&&p.op==='linear-conservation'))return false;
    const key=JSON.stringify([e.caseId,e.propertyId]);if(refs.has(key))return false;refs.add(key);
    return e.range===null||exact(e.range,['min','max'])&&decimal(e.range.min)&&decimal(e.range.max)&&BigInt(e.range.min)<=BigInt(e.range.max);
   });
  }),'conservation residual specification');return;
 }
 if(spec.kind==='WEIGHTED_EXPOSURE'){
  need(exact(spec,['kind','weights'])&&Array.isArray(spec.weights)&&spec.weights.length===contract.cases.length&&spec.weights.every((w,i)=>exact(w,['caseId','weight'])&&w.caseId===contract.cases[i].id&&int(w.weight,0,1000000))&&spec.weights.some(w=>w.weight>0),'weighted exposure specification');
  return;
 }
 need(exact(spec,['kind','nx','ny','assumptions'])&&int(spec.nx,1,64)&&int(spec.ny,1,64)&&spec.nx*spec.ny===contract.cases.length,'frontier domain');
 need(exact(spec.assumptions,['baseMonotonicityProofSha256','headMonotonicityProofSha256'])&&Object.values(spec.assumptions).every(x=>x===null||hash(x)),'frontier assumptions');
 const seen=new Set();
 for(const c of contract.cases){
  need(exact(c.input,['x','y'])&&int(c.input.x,0,spec.nx-1)&&int(c.input.y,0,spec.ny-1),'frontier coordinate');
  const key=c.input.x*spec.ny+c.input.y;need(!seen.has(key),'frontier coordinate duplicate');seen.add(key);
  need(c.properties.length===1&&c.properties[0].op==='equals'&&JSON.stringify(c.properties[0].path)==='["allowed"]'&&[0,1].includes(c.properties[0].value),'frontier independent permission oracle');
 }
}
// Each unknown BASE/HEAD label is completed independently with PASS or FAIL.
// Per-case minima/maxima add exactly for any one marginal objective.
// These extrema need not be attainable simultaneously across different objectives.
function weightedExposure(spec,results){
 const metrics=['baseViolation','headViolation','conforming','regressed','corrected','persistent','netChange'];
 const bounds=Object.fromEntries(metrics.map(k=>[k,{lower:0,upper:0}]));
 const labels=s=>s==='UNKNOWN'?[0,1]:s==='PASS'?[0]:s==='FAIL'?[1]:null;
 let totalWeight=0,completePairWeight=0;
 need(results.length===spec.weights.length,'weighted exposure result length');
 for(let i=0;i<results.length;i++){
  const r=results[i],w=spec.weights[i];
  const bs=labels(r.base),hs=labels(r.head);
  need(w.caseId===r.caseId&&bs!==null&&hs!==null,'weighted exposure result identity');
  totalWeight+=w.weight;
  if(bs.length===1&&hs.length===1)completePairWeight+=w.weight;
  const possibilities=bs.flatMap(b=>hs.map(h=>[b,h,Number(!b&&!h),Number(!b&&h),Number(b&&!h),Number(b&&h),h-b]));
  for(let k=0;k<metrics.length;k++){
   const values=possibilities.map(x=>x[k]*w.weight),v=bounds[metrics[k]];
   v.lower+=Math.min(...values);v.upper+=Math.max(...values);
  }
 }
 return {unit:'declared impact points',scope:'sharp marginal extrema over independent completions of unknown contract labels; not probability or measured monetary loss',totalWeight,completePairWeight,bounds};
}
// Bounds are exact marginal extrema over independent integer completions,
// conditional on explicitly declared ranges for unobserved values.
function integerResidual(spec,contract,rows){
 const observed=new Map(rows.map(r=>[r.caseId,r]));
 const abs=x=>x<0n?-x:x,min=(a,b)=>a<b?a:b,max=(a,b)=>a>b?a:b;
 const interval=(lower,upper)=>({lower:lower.toString(),upper:upper.toString()});
 const aggregate=side=>{
  let comparable=0,unavailable=0,incompatible=0,unbounded=0,rangeViolations=0,signed=0n,absolute=0n,sl=0n,su=0n,al=0n,au=0n;
  for(let i=0;i<contract.cases.length;i++){
   const c=contract.cases[i],entry=spec.properties[i],p=c.properties.find(p=>p.id===entry.propertyId),expected=BigInt(p.value),o=observed.get(c.id)?.[side];
   if(o?.status==='observed'){
    const v=integerEqualityValue(p,o.value);
    if(v===null){incompatible++;continue;}
    comparable++;
    const r=BigInt(v)-expected,a=abs(r);
    signed+=r;absolute+=a;sl+=r;su+=r;al+=a;au+=a;
    if(entry.range&&(v<entry.range.min||v>entry.range.max))rangeViolations++;
   }else{
    unavailable++;
    if(entry.range===null){unbounded++;continue;}
    const lo=BigInt(entry.range.min)-expected,hi=BigInt(entry.range.max)-expected;
    sl+=lo;su+=hi;al+=lo<=0n&&hi>=0n?0n:min(abs(lo),abs(hi));au+=max(abs(lo),abs(hi));
   }
  }
  const exactTotal=comparable===contract.cases.length?{signed:signed.toString(),absolute:absolute.toString()}:null;
  const conditionalBounds=incompatible||unbounded||rangeViolations?null:{signed:interval(sl,su),absolute:interval(al,au)};
  return {comparable,unavailable,incompatible,unbounded,rangeViolations,observed:{signed:signed.toString(),absolute:absolute.toString()},exactTotal,conditionalBounds};
 };
 const base=aggregate('base'),head=aggregate('head');
 const difference=(b,h)=>interval(BigInt(h.lower)-BigInt(b.upper),BigInt(h.upper)-BigInt(b.lower));
 return {unit:'declared common integer unit',scope:'integer equality residuals; observed sums exclude unavailable and incompatible values; exact totals require full comparable coverage; conditional marginal bounds assume independent completions in declared ranges, not certified range validity or financial loss',base,head,
  exactChange:base.exactTotal&&head.exactTotal?{signed:(BigInt(head.exactTotal.signed)-BigInt(base.exactTotal.signed)).toString(),absolute:(BigInt(head.exactTotal.absolute)-BigInt(base.exactTotal.absolute)).toString()}:null,
  conditionalChange:base.conditionalBounds&&head.conditionalBounds?{signed:difference(base.conditionalBounds.signed,head.conditionalBounds.signed),absolute:difference(base.conditionalBounds.absolute,head.conditionalBounds.absolute)}:null};
}
// Non-cancelling paired change in local absolute residuals. A new method
// preserves byte-compatible replay of earlier INTEGER_RESIDUAL receipts.
function pairedResidualChange(spec,contract,rows){
 const byId=new Map(rows.map(r=>[r.caseId,r])),abs=x=>x<0n?-x:x,min=(a,b)=>a<b?a:b,max=(a,b)=>a>b?a:b,pos=x=>max(0n,x);
 const names=['deterioration','improvement','net','worstDeterioration','worstImprovement','deterioratedCases','improvedCases','unchangedCases'];
 const zero=()=>Object.fromEntries(names.map(k=>[k,0n]));
 const observed=zero(),lower=zero(),upper=zero();
 let comparablePairs=0,unavailablePairs=0,incompatiblePairs=0,unboundedPairs=0,rangeViolationPairs=0;
 const absoluteRange=(o,p,range)=>{
  const y=BigInt(p.value);
  if(o?.status==='observed'){
   const x=integerEqualityValue(p,o.value);
   if(x===null)return {incompatible:true};
   const a=abs(BigInt(x)-y);
   return {lo:a,hi:a,observed:true,rangeViolation:range!==null&&(x<range.min||x>range.max)};
  }
  if(range===null)return {unavailable:true,unbounded:true};
  const lo=BigInt(range.min)-y,hi=BigInt(range.max)-y;
  return {lo:lo<=0n&&hi>=0n?0n:min(abs(lo),abs(hi)),hi:max(abs(lo),abs(hi)),unavailable:true};
 };
 const add=(a,d,i,n,dc,ic,uc)=>{
  a.deterioration+=d;a.improvement+=i;a.net+=n;
  a.worstDeterioration=max(a.worstDeterioration,d);a.worstImprovement=max(a.worstImprovement,i);
  a.deterioratedCases+=dc;a.improvedCases+=ic;a.unchangedCases+=uc;
 };
 for(let i=0;i<contract.cases.length;i++){
  const c=contract.cases[i],e=spec.properties[i],p=c.properties.find(p=>p.id===e.propertyId),r=byId.get(c.id);
  const b=absoluteRange(r?.base,p,e.range),h=absoluteRange(r?.head,p,e.range);
  if(b.incompatible||h.incompatible)incompatiblePairs++;
  if(b.unavailable||h.unavailable)unavailablePairs++;
  if(b.unbounded||h.unbounded)unboundedPairs++;
  if(b.rangeViolation||h.rangeViolation)rangeViolationPairs++;
  if(b.observed&&h.observed){
   comparablePairs++;const x=h.lo-b.lo;
   add(observed,pos(x),pos(-x),x,BigInt(x>0n),BigInt(x<0n),BigInt(x===0n));
  }
  if(b.lo===undefined||h.lo===undefined)continue;
  const l=h.lo-b.hi,u=h.hi-b.lo;
  add(lower,pos(l),pos(-u),l,BigInt(l>0n),BigInt(u<0n),BigInt(l===0n&&u===0n));
  add(upper,pos(u),pos(-l),u,BigInt(u>0n),BigInt(l<0n),BigInt(l<=0n&&u>=0n));
 }
 const strings=a=>Object.fromEntries(names.map(k=>[k,String(a[k])]));
 const bounds=Object.fromEntries(names.map(k=>[k,{lower:String(lower[k]),upper:String(upper[k])}]));
 return {unit:'declared common integer unit; case counts dimensionless',scope:'paired local absolute residual change; exact marginal extrema over independent integer completions conditional on declared ranges; not probability or release authority',
  comparablePairs,unavailablePairs,incompatiblePairs,unboundedPairs,rangeViolationPairs,observed:strings(observed),
  exactTotal:comparablePairs===contract.cases.length?strings(observed):null,
  conditionalBounds:incompatiblePairs||unboundedPairs||rangeViolationPairs?null:bounds};
}
// The graph is a declared forest, not an inferred physical topology.
function validateResidualForest(edges,cases){
 const indices=new Map(cases.map((c,i)=>[c.id,i])),parent=cases.map((_,i)=>i);
 const find=i=>parent[i]===i?i:find(parent[i]);
 need(cases.length<=64&&Array.isArray(edges)&&edges.length>=1&&edges.length<cases.length,'residual forest size');
 for(const e of edges){
  need(exact(e,['from','to','weight'])&&indices.has(e.from)&&indices.has(e.to)&&indices.get(e.from)<indices.get(e.to)&&int(e.weight,1,1000000),'residual forest edge');
  const a=find(indices.get(e.from)),b=find(indices.get(e.to));need(a!==b,'residual forest cycle or duplicate');parent[b]=a;
 }
}
// Min of weighted L1 edge differences on a box: exact on the global endpoint
// grid, by common monotone randomized rounding between adjacent endpoints.
// Max: coordinatewise convex, hence exact at individual box endpoints.
// A forest allows elimination of subtrees without assuming independent edges.
function forestExtrema(adj,intervals){
 const abs=x=>x<0n?-x:x,min=(a,b)=>a===null?b:b===null?a:a<b?a:b,max=(a,b)=>a>b?a:b;
 const grid=[...new Set(intervals.flatMap((x,i)=>adj[i].length?[x.lo,x.hi]:[]))].sort((a,b)=>a<b?-1:a>b?1:0);
 const seen=new Set();let lower=0n,upper=0n;
 function visit(i,parent){
  seen.add(i);const {lo,hi}=intervals[i],points=lo===hi?[lo]:[lo,hi];
  const low=grid.map(x=>x>=lo&&x<=hi?0n:null),high=points.map(()=>0n);
  for(const {to,w} of adj[i]){
   if(to===parent)continue;
   const child=visit(to,i),env=child.low.slice();
   // Exact distance transform on a sorted one-dimensional grid.
   for(let k=1;k<grid.length;k++)if(env[k-1]!==null)env[k]=min(env[k],env[k-1]+w*(grid[k]-grid[k-1]));
   for(let k=grid.length-2;k>=0;k--)if(env[k+1]!==null)env[k]=min(env[k],env[k+1]+w*(grid[k+1]-grid[k]));
   for(let k=0;k<grid.length;k++)if(low[k]!==null)low[k]+=env[k];
   for(let k=0;k<points.length;k++)high[k]+=child.points.map((y,j)=>child.high[j]+w*abs(points[k]-y)).reduce(max);
  }
  return {points,low,high};
 }
 for(let i=0;i<adj.length;i++)if(adj[i].length&&!seen.has(i)){
  const r=visit(i,-1);lower+=r.low.reduce(min,null);upper+=r.high.reduce(max);
 }
 return {lower:String(lower),upper:String(upper)};
}
function residualGraph(spec,contract,rows){
 const ids=new Map(contract.cases.map((c,i)=>[c.id,i])),byId=new Map(rows.map(r=>[r.caseId,r])),adj=contract.cases.map(()=>[]);
 const edges=spec.edges.map(e=>({i:ids.get(e.from),j:ids.get(e.to),w:BigInt(e.weight)}));
 for(const {i,j,w} of edges){adj[i].push({to:j,w});adj[j].push({to:i,w});}
 const abs=x=>x<0n?-x:x;
 const side=role=>{
  let incompatible=0,unbounded=0,rangeViolations=0,unavailable=0,comparable=0;
  const ranges=contract.cases.map((c,i)=>{
   if(!adj[i].length)return null;
   const e=spec.properties[i],p=c.properties.find(x=>x.id===e.propertyId),y=BigInt(p.value),o=byId.get(c.id)?.[role];
   if(o?.status==='observed'){
    const v=integerEqualityValue(p,o.value);
    if(v===null){incompatible++;return null;}
    comparable++;if(e.range&&(v<e.range.min||v>e.range.max))rangeViolations++;
    return {lo:BigInt(v)-y,hi:BigInt(v)-y,observed:true};
   }
   unavailable++;if(e.range===null){unbounded++;return null;}
   return {lo:BigInt(e.range.min)-y,hi:BigInt(e.range.max)-y,observed:false};
  });
  let total=0n,observedEdges=0;
  for(const {i,j,w} of edges)if(ranges[i]?.observed&&ranges[j]?.observed){total+=w*abs(ranges[i].lo-ranges[j].lo);observedEdges++;}
  return {comparableVertices:comparable,unavailableVertices:unavailable,incompatibleVertices:incompatible,unboundedVertices:unbounded,rangeViolations,observedEdges,observedVariation:String(total),exactTotal:observedEdges===edges.length?String(total):null,conditionalBounds:incompatible||unbounded||rangeViolations?null:forestExtrema(adj,ranges)};
 };
 const base=side('base'),head=side('head'),b=base.conditionalBounds,h=head.conditionalBounds;
 return {unit:'declared common integer residual unit times dimensionless edge weight',scope:'weighted total variation of signed oracle residuals on declared forest; sharp marginal extrema over independent integer range completions; constant component modes invisible; not a norm, verified topology, physical error or probability',vertices:adj.filter(x=>x.length).length,edges:edges.length,base,head,
 exactChange:base.exactTotal!==null&&head.exactTotal!==null?String(BigInt(head.exactTotal)-BigInt(base.exactTotal)):null,
 conditionalChange:b&&h?{lower:String(BigInt(h.lower)-BigInt(b.upper)),upper:String(BigInt(h.upper)-BigInt(b.lower))}:null};
}
// Each component has its own declared unit. Ranges constrain the signed
// relation residual, not the output fields. The box is a relaxation of any
// dependencies between relations sharing inputs/outputs.
function conservationResiduals(spec,contract,rows){
 const byId=new Map(rows.map(r=>[r.caseId,r]));
 const min=(a,b)=>a<b?a:b,max=(a,b)=>a>b?a:b,pos=x=>max(0n,x),abs=x=>x<0n?-x:x;
 const bound=(lo,hi)=>({lower:String(lo),upper:String(hi)}),mag=({lo,hi})=>({lo:lo<=0n&&hi>=0n?0n:min(abs(lo),abs(hi)),hi:max(abs(lo),abs(hi))});
 const metrics=['signed','absolute','positive','negative'];
 const sum=(acc,k,l,u)=>{acc[k][0]+=l;acc[k][1]+=u;};
 const box=keys=>Object.fromEntries(keys.map(k=>[k,[0n,0n]]));
 const pack=a=>Object.fromEntries(Object.entries(a).map(([k,[l,u]])=>[k,bound(l,u)]));
 const point=a=>Object.fromEntries(Object.entries(a).map(([k,[l]])=>[k,String(l)]));
 const add=(a,x)=>{const m=mag(x);sum(a,'signed',x.lo,x.hi);sum(a,'absolute',m.lo,m.hi);sum(a,'positive',pos(x.lo),pos(x.hi));sum(a,'negative',pos(-x.hi),pos(-x.lo));};
 const pairKeys=['deterioration','improvement','net'];
 const addPair=(a,b,h)=>{b=mag(b);h=mag(h);const l=h.lo-b.hi,u=h.hi-b.lo;sum(a,'deterioration',pos(l),pos(u));sum(a,'improvement',pos(-u),pos(-l));sum(a,'net',l,u);};
 return {scope:'separate signed conservation residual components; sharp marginal extrema on independent integer residual-box completions only; shared-output dependencies may make bounds conservative; no mixed-unit total or stability claim',components:spec.components.map(f=>{
  const aggregate=()=>({comparable:0,unavailable:0,incompatible:0,unbounded:0,rangeViolations:0,observed:box(metrics),conditional:box(metrics)});
  const sides={base:aggregate(),head:aggregate()},paired=box(pairKeys),pairedBounds=box(pairKeys),local=[];let comparablePairs=0;
  const read=(c,e,p,side)=>{
   const a=sides[side],o=byId.get(c.id)?.[side];
   if(o?.status==='observed'){
    const x=linearConservationResidual(p,o.value,c.input);
    if(x===null){a.incompatible++;return {kind:'INCOMPATIBLE'};}
    a.comparable++;const v={lo:x,hi:x};
    if(e.range&&(x<BigInt(e.range.min)||x>BigInt(e.range.max)))a.rangeViolations++;
    add(a.observed,v);add(a.conditional,v);return {kind:'OBSERVED',...v};
   }
   a.unavailable++;if(e.range===null){a.unbounded++;return {kind:'UNAVAILABLE'};}
   const v={lo:BigInt(e.range.min),hi:BigInt(e.range.max)};add(a.conditional,v);return {kind:'UNAVAILABLE',...v};
  };
  for(let i=0;i<contract.cases.length;i++){
   const c=contract.cases[i],e=f.properties[i],p=c.properties.find(p=>p.id===e.propertyId),b=read(c,e,p,'base'),h=read(c,e,p,'head');
   local.push({caseId:c.id,propertyId:p.id,base:{status:b.kind,residual:b.kind==='OBSERVED'?String(b.lo):null},head:{status:h.kind,residual:h.kind==='OBSERVED'?String(h.lo):null}});
   if(b.kind==='OBSERVED'&&h.kind==='OBSERVED'){comparablePairs++;addPair(paired,b,h);}
   if(b.lo!==undefined&&h.lo!==undefined)addPair(pairedBounds,b,h);
  }
  const finish=a=>({comparable:a.comparable,unavailable:a.unavailable,incompatible:a.incompatible,unbounded:a.unbounded,rangeViolations:a.rangeViolations,observed:point(a.observed),exactTotal:a.comparable===contract.cases.length?point(a.observed):null,conditionalBounds:a.incompatible||a.unbounded||a.rangeViolations?null:pack(a.conditional)});
  const base=finish(sides.base),head=finish(sides.head);
  return {id:f.id,unit:f.unit,local,base,head,paired:{comparablePairs,observed:point(paired),exactTotal:comparablePairs===contract.cases.length?point(paired):null,conditionalBounds:base.conditionalBounds&&head.conditionalBounds?pack(pairedBounds):null}};
 })};
}
export function quantifyStructuredSeverity(spec,report){
 const e=report.evidence,contract=e.packet.contract,rows=e.packet.rows;
 validateSeverity(spec,contract);
 const common={version:1,kind:'STRUCTURED_SEVERITY',scope:'same verified finite scenario observations; no release authorization',specSha256:digest(spec),observationEvidenceSha256:e.digest,intentEvidenceSha256:report.intent?.digest??null,unit:'declared configurations',total:e.result.totalCases,completePairs:e.result.completePairs,headViolationMass:e.result.head.violationMass,regressionMass:e.result.paired.regressed,repairMass:e.result.paired.corrected,persistentMass:e.result.paired.persistent,intentViolationMass:report.intent?.result.violationMass??null,...(report.statistics?{statisticalRegression:report.statistics}:{}),...(report.transfer?{abstractionTransfer:report.transfer,adviserValue:report.adviser}:{}),...(report.goal?{goalCertificate:report.goal,experimentalValue:report.experimental}:{}),...(report.goalOptimization?{goalOptimization:report.goalOptimization}:{}),...(report.structural?{structuralHypotheses:report.structural}:{}),...(report.propagation?{conditionalPropagation:report.propagation}:{}),executionAuthenticated:false,integrationAuthorized:false};
 if(spec.kind==='OBSERVED_MASS')return {...common,method:spec.kind,conditional:null};
 if(spec.kind==='WEIGHTED_EXPOSURE')return {...common,method:spec.kind,conditional:null,weighted:weightedExposure(spec,e.result.caseResults)};
 if(spec.kind==='CONSERVATION_RESIDUALS')return {...common,method:spec.kind,conditional:null,conservation:conservationResiduals(spec,contract,rows)};
 if(spec.kind==='INTEGER_RESIDUAL_GRAPH')return {...common,method:spec.kind,conditional:null,residual:integerResidual(spec,contract,rows),graphVariation:residualGraph(spec,contract,rows)};
 if(spec.kind==='INTEGER_RESIDUAL'||spec.kind==='INTEGER_RESIDUAL_CHANGE')return {...common,method:spec.kind,conditional:null,residual:integerResidual(spec,contract,rows),...(spec.kind==='INTEGER_RESIDUAL_CHANGE'?{pairedResidualChange:pairedResidualChange(spec,contract,rows)}:{})};
 const byId=new Map(contract.cases.map(c=>[c.id,c])),forbidden=Array(contract.cases.length).fill(0);
 for(const c of contract.cases)forbidden[c.input.x*spec.ny+c.input.y]=Number(c.properties[0].value===0);
 const observations=[];let incompatible=0,partial=0;
 for(const row of rows){
  if(row.base.status!=='observed'||row.head.status!=='observed'){partial++;continue;}
  const b=row.base.value?.allowed,h=row.head.value?.allowed;
  if(![0,1].includes(b)||![0,1].includes(h)){incompatible++;continue;}
  observations.push({...byId.get(row.caseId).input,base:b,head:h});
 }
 // Do not silently project malformed values onto binary permissions.
 if(incompatible)return {...common,method:spec.kind,conditional:null,refusal:'NON_BINARY_PERMISSION_OBSERVATION',incompatible,partial};
 const request={version:1,grid:{nx:spec.nx,ny:spec.ny,forbidden},context:{...e.packet.context,contractSha256:e.result.contractSha256},assumptions:spec.assumptions,observations};
 const certificate=certifyPermissionFrontier(request);
 return {...common,method:spec.kind,partial,conditional:certificate,scope:'generic contract bounds plus separate conditional newly granted forbidden permission mass; not all regressions or verified monotonicity'};
}
