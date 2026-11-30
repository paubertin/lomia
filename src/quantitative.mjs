// Falsify Quantitative/Adaptive v1: exact integer interval arithmetic on a
// deliberately bounded declarative model. Never executes candidate code.
// Model bounds and point-observation bounds are separate evidence classes.
const need=(v,m)=>{if(!v)throw Error(m);};
const MAX=1n<<256n;
const name=x=>typeof x==='string'&&/^[a-z][a-zA-Z0-9_]{0,30}$/.test(x);
const integer=x=>Number.isSafeInteger(x)&&!Object.is(x,-0);
const record=x=>x!==null&&typeof x==='object'&&!Array.isArray(x);
const own=(x,k)=>Object.hasOwn(x,k);
const min=(a,b)=>a<b?a:b,max=(a,b)=>a>b?a:b;
class ArithmeticBoundError extends Error {}
function interval(lo,hi=lo){need(lo<=hi,'invalid interval');if(lo< -MAX||hi>MAX)throw new ArithmeticBoundError('arithmetic bound');return [lo,hi];}
const hull=(a,b)=>interval(min(a[0],b[0]),max(a[1],b[1]));
function arithmetic(op,a,b){
 const [l,h]=a;
 if(op==='abs')return interval(l>=0n?l:h<=0n?-h:0n,max(l<0n?-l:l,h<0n?-h:h));
 const [u,v]=b;
 switch(op){
 case 'add':return interval(l+u,h+v);
 case 'sub':return interval(l-v,h-u);
 case 'mul':{const t=[l*u,l*v,h*u,h*v];return interval(t.reduce(min),t.reduce(max));}
 case 'min':return interval(min(l,u),min(h,v));
 case 'max':return interval(max(l,u),max(h,v));
 case 'lt':return interval(h<u?1n:0n,l>=v?0n:1n);
 case 'le':return interval(h<=u?1n:0n,l>v?0n:1n);
 case 'eq':return interval(l===h&&u===v&&l===u?1n:0n,h<u||v<l?0n:1n);
 default:throw Error('unsupported operator');
 }
}
function compile(expr,inputs,outputs,limit,depth=0){
 need(++limit.nodes<=512&&depth<=24,'expression bound');
 if(integer(expr)){const n=BigInt(expr);return ()=>interval(n);}
 need(Array.isArray(expr)&&expr.length>=2&&typeof expr[0]==='string','expression shape');
 const [op,...args]=expr;
 if(op==='in'||op==='out'){
  need(args.length===1&&name(args[0])&&(op==='in'?inputs:outputs).has(args[0]),'unknown reference');
  return (i,o)=>(op==='in'?i:o).get(args[0]);
 }
 const arity=op==='abs'?1:op==='if'?3:['add','sub','mul','min','max','lt','le','eq'].includes(op)?2:0;
 need(arity&&args.length===arity,'operator arity');
 const f=args.map(x=>compile(x,inputs,outputs,limit,depth+1));
 if(op==='if')return (i,o)=>{
  const c=f[0](i,o);need(c[0]>=0n&&c[1]<=1n,'nonboolean condition');
  return c[0]===1n?f[1](i,o):c[1]===0n?f[2](i,o):hull(f[1](i,o),f[2](i,o));
 };
 return (i,o)=>arithmetic(op,f[0](i,o),f[1]?.(i,o));
}
// Correlation-preserving identities over mathematical integers. The original
// interval is still evaluated and intersected with this independently sound form.
// If bounded rewriting cannot finish, use the original enclosure.
function tightened(expr,model,inputs){
 const budget={nodes:0},same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
 const op=(a,k)=>Array.isArray(a)&&a[0]===k;
 function tick(d){need(++budget.nodes<=2048&&d<=32,'rewrite bound');}
 function difference(a,b,d){
  tick(d);
  if(same(a,b))return 0;
  if(op(a,'if')&&op(b,'if')&&same(a[1],b[1]))return ['if',a[1],difference(a[2],b[2],d+1),difference(a[3],b[3],d+1)];
  if(op(a,'if'))return ['if',a[1],difference(a[2],b,d+1),difference(a[3],b,d+1)];
  if(op(b,'if'))return ['if',b[1],difference(a,b[2],d+1),difference(a,b[3],d+1)];
  if(op(a,'add')&&same(a[1],b))return a[2];
  if(op(a,'add')&&same(a[2],b))return a[1];
  if(op(a,'min')||op(a,'max'))return [a[0],difference(a[1],b,d+1),difference(a[2],b,d+1)];
  if(op(b,'min')||op(b,'max'))return [b[0]==='min'?'max':'min',difference(a,b[1],d+1),difference(a,b[2],d+1)];
  if(op(a,'mul')&&op(b,'mul')&&same(a[1],b[1]))return ['mul',a[1],difference(a[2],b[2],d+1)];
  return ['sub',a,b];
 }
 function rewrite(e,d){
  tick(d);
  if(!Array.isArray(e))return e;
  if(e[0]==='out')return rewrite(model[e[1]],d+1);
  if(e[0]==='in')return e;
  const args=e.slice(1).map(x=>rewrite(x,d+1));
  return e[0]==='sub'?difference(args[0],args[1],d+1):[e[0],...args];
 }
 try{return compile(rewrite(expr,0),inputs,new Set(),{nodes:0});}catch{return null;}
}
function build(spec){
 need(record(spec)&&Array.isArray(spec.axes)&&spec.axes.length>=1&&spec.axes.length<=6,'axis bound');
 const names=new Set();
 const axes=spec.axes.map(a=>{
  need(record(a)&&name(a.name)&&!names.has(a.name)&&integer(a.min)&&integer(a.max)&&a.min<=a.max,'invalid axis');
  names.add(a.name);return {name:a.name,min:BigInt(a.min),max:BigInt(a.max)};
 });
 need(Array.isArray(spec.outputs)&&spec.outputs.length>=1&&spec.outputs.length<=8&&spec.outputs.every(name),'output bound');
 const outputs=new Set(spec.outputs);need(outputs.size===spec.outputs.length,'duplicate output');
 need(Array.isArray(spec.constraints)&&spec.constraints.length>=1&&spec.constraints.length<=12,'constraint bound');
 const ids=new Set(),limit={nodes:0};
 const constraints=spec.constraints.map(c=>{
  need(record(c)&&name(c.id)&&!ids.has(c.id),'constraint identity');ids.add(c.id);
  // Each residual is defined as max(0, expression). Zero is compliant.
  return {id:c.id,evaluate:compile(c.residual,names,outputs,limit)};
 });
 let model=null;
 if(spec.model!==undefined){
  need(record(spec.model)&&Object.keys(spec.model).length===outputs.size&&[...outputs].every(x=>own(spec.model,x)),'model output shape');
  model=[...outputs].map(k=>[k,compile(spec.model[k],names,new Set(),limit)]);
  for(let j=0;j<constraints.length;j++)constraints[j].tight=tightened(spec.constraints[j].residual,spec.model,names);
 }
 const root=axes.map(a=>interval(a.min,a.max));
 const weighted=spec.weights!==undefined;
 need(!weighted||record(spec.weights)&&Object.keys(spec.weights).every(k=>names.has(k)),'weight axes');
 const weights=axes.map(a=>{
  if(!weighted||!own(spec.weights,a.name))return [{lo:a.min,hi:a.max,weight:1n}];
  const segments=spec.weights[a.name];
  need(Array.isArray(segments)&&segments.length>=1&&segments.length<=64,'weight segment bound');
  let next=a.min;
  const out=segments.map(x=>{
   need(record(x)&&integer(x.min)&&integer(x.max)&&integer(x.weight)&&x.weight>0,'invalid weight segment');
   const lo=BigInt(x.min),hi=BigInt(x.max),weight=BigInt(x.weight);
   need(lo===next&&hi>=lo&&hi<=a.max,'weights must cover disjoint contiguous domain');
   next=hi+1n;return {lo,hi,weight};
  });
  need(next===a.max+1n,'incomplete weights');
  return out;
 });
 // Direct syntactic comparisons supply candidate cuts only, not a proof.
 const dependencies=new Set(),thresholds=axes.map(()=>new Set());
 const axisOf=e=>Array.isArray(e)&&e[0]==='in'?axes.findIndex(a=>a.name===e[1]):-1;
 function walk(e){
  if(!Array.isArray(e))return;
  const [op,a,b]=e;
  if(op==='in')dependencies.add(axisOf(e));
  if(['eq','lt','le'].includes(op)){
   const i=axisOf(a),j=axisOf(b);
   const axis=i>=0&&integer(b)?i:j>=0&&integer(a)?j:-1;
   if(axis>=0){
    const t=BigInt(i>=0?b:a);
    for(const cut of op==='eq'?[t-1n,t]:op==='lt'?[i>=0?t-1n:t]:[i>=0?t:t-1n]){
     if(cut>=axes[axis].min&&cut<axes[axis].max)thresholds[axis].add(cut);
    }
   }
  }
  for(const child of e.slice(1))walk(child);
 }
 if(model){for(const e of Object.values(spec.model))walk(e);for(const c of spec.constraints)walk(c.residual);}
 return {axes,outputs,constraints,model,root,weights,weighted,dependencies,thresholds:thresholds.map(t=>[...t].sort((a,b)=>a<b?-1:a>b?1:0))};
}
const cardinality=box=>box.reduce((n,[a,b])=>n*(b-a+1n),1n);
const mass=(s,box)=>box.reduce((n,[a,b],j)=>n*s.weights[j].reduce((sum,r)=>{
 const lo=max(a,r.lo),hi=min(b,r.hi);
 return sum+(hi>=lo?(hi-lo+1n)*r.weight:0n);
},0n),1n);
const strings=box=>box.map(a=>a.map(String));
function inputMap(s,box){return new Map(s.axes.map((a,j)=>[a.name,box[j]]));}
function residuals(s,i,o,tight=false){return s.constraints.map(c=>{let [a,b]=c.evaluate(i,o);if(tight&&c.tight){let t;try{t=c.tight(i,new Map());}catch(e){if(!(e instanceof ArithmeticBoundError))throw e;}if(t){a=max(a,t[0]);b=min(b,t[1]);need(a<=b,'inconsistent rewritten enclosure');}}return {id:c.id,lo:max(0n,a),hi:max(0n,b)};});}
function classify(s,box){
 const i=inputMap(s,box),o=new Map(s.model.map(([k,f])=>[k,f(i,new Map())]));
 const r=residuals(s,i,o,true);
 return {box,mass:mass(s,box),state:r.some(x=>x.lo>0n)?'INCORRECT':r.every(x=>x.hi===0n)?'CONFORMING':'UNKNOWN',residuals:r};
}
function summary(cells,total,ids){
 let good=0n,bad=0n,unknown=0n;
 const sums=ids.map(id=>({id,lower:0n,upper:0n}));
 for(const c of cells){
  if(c.state==='CONFORMING')good+=c.mass;else if(c.state==='INCORRECT')bad+=c.mass;else unknown+=c.mass;
  for(let i=0;i<sums.length;i++){sums[i].lower+=c.mass*c.residuals[i].lo;sums[i].upper+=c.mass*c.residuals[i].hi;}
 }
 need(good+bad+unknown===total,'partition mass invariant');
 return {total:total.toString(),conforming:good.toString(),incorrect:bad.toString(),unknown:unknown.toString(),failureMassLower:bad.toString(),failureMassUpper:(bad+unknown).toString(),residualSums:sums.map(x=>({id:x.id,lower:String(x.lower),upper:String(x.upper)})),cells:cells.length};
}
function longestAxis(box){
 let axis=-1,span=0n;for(let i=0;i<box.length;i++){const d=box[i][1]-box[i][0];if(d>span){axis=i;span=d;}}
 return axis;
}
function split(box,axis=longestAxis(box),cut){
 if(axis<0||box[axis][0]===box[axis][1])return null;
 const [l,h]=box[axis],m=cut??l+(h-l)/2n;
 need(m>=l&&m<h,'invalid split boundary');
 const a=box.slice(),b=box.slice();a[axis]=interval(l,m);b[axis]=interval(m+1n,h);return [a,b];
}
// Monotone refinement of the model's unknown region, largest mass first.
// Deterministic tie break is the existing cell order. No probability claim.
export function estimateModel(spec,{maxCells=256,objective='failure',strategy='longest',maxEvaluations=49141}={}){
 need(integer(maxCells)&&maxCells>=1&&maxCells<=4096,'cell budget');
 need(integer(maxEvaluations)&&maxEvaluations>=1&&maxEvaluations<=49141,'evaluation budget');
 need(['longest','anisotropic','predicate'].includes(strategy),'refinement strategy');
 const s=build(spec);need(s.model,'model required');
 const total=mass(s,s.root),ids=s.constraints.map(c=>c.id),cells=[classify(s,s.root)],history=[summary(cells,total,ids)];
 let evaluations=1,stopReason='CELL_BUDGET';const refinement=[];
 const typed=record(objective);const failure=typed?objective.kind==='failure'&&Object.keys(objective).length===1:objective==='failure';
 const residualIndex=typed?(objective.kind==='residual'&&Object.keys(objective).length===2?ids.indexOf(objective.id):-1):ids.indexOf(objective);
 need(failure||residualIndex>=0,'refinement objective');
 const contribution=c=>failure?(c.state==='UNKNOWN'?c.mass:0n):c.mass*(c.residuals[residualIndex].hi-c.residuals[residualIndex].lo);
 const priority=c=>cardinality(c.box)<=1n?0n:contribution(c);
 function evaluateSplit(parent,axis,cut,kind='midpoint'){
  const parts=split(parent.box,axis,cut);need(parts,'unsplittable cell');
  const children=parts.map(b=>classify(s,b));evaluations+=2;
  // Intersect each child's interval with its parent's already valid residual
  // interval, ensuring refinement never widens the residual bounds.
  for(const c of children){
   c.residuals=c.residuals.map((r,i)=>({id:r.id,lo:max(r.lo,parent.residuals[i].lo),hi:min(r.hi,parent.residuals[i].hi)}));
   need(c.residuals.every(r=>r.lo<=r.hi),'inconsistent enclosure');
   c.state=c.residuals.some(r=>r.lo>0n)?'INCORRECT':c.residuals.every(r=>r.hi===0n)?'CONFORMING':'UNKNOWN';
  }
  need(children.reduce((n,c)=>n+c.mass,0n)===parent.mass,'split mass invariant');
  return {axis,cut:children[0].box[axis][1],kind,children,gain:contribution(parent)-children.reduce((n,c)=>n+contribution(c),0n)};
 }
 while(cells.length<maxCells){
  let j=-1,best=0n;for(let k=0;k<cells.length;k++){const score=priority(cells[k]);if(score>best){best=score;j=k;}}
  if(j<0){stopReason='OBJECTIVE_RESOLVED';break;}
  const parent=cells[j],axis=longestAxis(parent.box);
  const axes=strategy==='longest'?[axis]:[axis,...parent.box.map((b,i)=>b[0]!==b[1]&&i!==axis?i:-1).filter(i=>i>=0)];
  let candidates=axes.map(a=>({axis:a,kind:'midpoint'}));
  if(strategy==='predicate'){
   // Absence from the complete model and constraint ASTs proves independence
   // for this model only. Do not discard these axes in physical proposals.
   const relevant=axes.filter(a=>s.dependencies.has(a));
   const active=(relevant.length?relevant:axes).sort((a,b)=>{
    const x=parent.box[a][1]-parent.box[a][0],y=parent.box[b][1]-parent.box[b][0];
    return x>y?-1:x<y?1:a-b;
   });
   candidates=active.map(a=>({axis:a,kind:'midpoint'}));
   const extras=[];
   for(const a of active){
    const [l,h]=parent.box[a],m=l+(h-l)/2n;
    for(const cut of s.thresholds[a])if(cut>=l&&cut<h&&cut!==m)extras.push({axis:a,cut,kind:'predicate'});
   }
   candidates.push(...extras.slice(0,24));
   // Budgeted subset, midpoint progression first; record evaluated count.
   candidates=candidates.slice(0,Math.floor((maxEvaluations-evaluations)/2));
  }
  if(!candidates.length||evaluations+2*candidates.length>maxEvaluations){stopReason='EVALUATION_BUDGET';break;}
  let selected=null;
  for(const c of candidates){const r=evaluateSplit(parent,c.axis,c.cut,c.kind);if(selected===null||r.gain>selected.gain)selected=r;}
  need(selected&&selected.gain>=0n,'refinement gain invariant');
  cells.splice(j,1,...selected.children);
  refinement.push({axis:s.axes[selected.axis].name,cut:String(selected.cut),kind:selected.kind,candidatesEvaluated:candidates.length,localGain:String(selected.gain),evaluations});
  history.push(summary(cells,total,ids));
 }
 const last=history.at(-1);
 return {schemaVersion:1,kind:'MODEL_INTERVAL_BOUND',objective,strategy,measure:s.weighted?'SEPARABLE_INTEGER_WEIGHT':'UNIFORM_COUNT',domainCardinality:String(cardinality(s.root)),evaluations,stopReason,refinement,scope:'exact enclosure of declared integer model only; not proof of executable behavior',...last,history,partition:cells.map(c=>({box:strings(c.box),mass:String(c.mass),state:c.state,residuals:c.residuals.map(r=>({id:r.id,lo:String(r.lo),hi:String(r.hi)}))}))};
}
// Bounds using ONLY distinct concrete point observations. The caller must
// authenticate actual outputs and deterministic domain assumptions externally.
export function estimateObservations(spec,observations){
 const s=build(spec),total=mass(s,s.root);
 need(Array.isArray(observations)&&observations.length<=4096,'observation budget');
 const points=new Map();let good=0n,bad=0n;
 const residualSums=s.constraints.map(c=>({id:c.id,observed:String(0)}));
 for(const q of observations){
  need(record(q)&&record(q.input)&&record(q.output)&&Object.keys(q.input).length===s.axes.length&&Object.keys(q.output).length===s.outputs.size,'observation shape');
  const box=s.axes.map(a=>{const v=q.input[a.name];need(own(q.input,a.name)&&integer(v)&&BigInt(v)>=a.min&&BigInt(v)<=a.max,'observation input');return interval(BigInt(v));});
  const o=new Map([...s.outputs].map(k=>{const v=q.output[k];need(own(q.output,k)&&integer(v),'observation output');return [k,interval(BigInt(v))];}));
  const key=JSON.stringify(strings(box)),values=JSON.stringify([...s.outputs].map(k=>q.output[k]));
  if(points.has(key)){need(points.get(key)===values,'conflicting repeated observation');continue;}
  points.set(key,values);
  const r=residuals(s,inputMap(s,box),o);need(r.every(x=>x.lo===x.hi),'nonexact point residual');
  const weight=mass(s,box);
  if(r.some(x=>x.lo>0n))bad+=weight;else good+=weight;
  for(let j=0;j<r.length;j++)residualSums[j].observed=String(BigInt(residualSums[j].observed)+weight*r[j].lo);
 }
 const unknown=total-good-bad;need(unknown>=0n,'observation mass invariant');
 return {schemaVersion:1,kind:'POINT_OBSERVATION_BOUND',measure:s.weighted?'SEPARABLE_INTEGER_WEIGHT':'UNIFORM_COUNT',domainCardinality:String(cardinality(s.root)),distinctPoints:points.size,scope:'conditional on authentic deterministic observations; no extrapolation to unobserved points',total:String(total),conforming:String(good),incorrect:String(bad),unknown:String(unknown),failureMassLower:String(bad),failureMassUpper:String(bad+unknown),residualSums:residualSums.map(r=>({...r,upper:unknown===0n?r.observed:null}))};
}

// Model-guided concrete experiment proposals. A proposal is not an observation.
// Preserve supplied independent seeds by excluding them from the new proposals.
export function suggestAdaptiveProbes(spec,{maxCells=128,maxProbes=16,observedInputs=[],strategy='longest',maxEvaluations=49141,objective='failure',explorationReserve=Math.floor(maxProbes/4)}={}){
 need(integer(explorationReserve)&&explorationReserve>=0&&explorationReserve<=maxProbes,'exploration reserve');
 need(integer(maxProbes)&&maxProbes>=1&&maxProbes<=64,'probe budget');
 const s=build(spec);need(s.model,'model required');
 need(Array.isArray(observedInputs)&&observedInputs.length<=4096,'existing point bound');
 const key=input=>{
  need(record(input)&&Object.keys(input).length===s.axes.length,'existing input shape');
  return JSON.stringify(s.axes.map(a=>{const v=input[a.name];need(own(input,a.name)&&integer(v)&&BigInt(v)>=a.min&&BigInt(v)<=a.max,'existing input domain');return v;}));
 };
 const seen=new Set(observedInputs.map(key));
 const estimate=estimateModel(spec,{maxCells,strategy,maxEvaluations,objective});
 const rank={INCORRECT:0,UNKNOWN:1,CONFORMING:2};
 const cells=estimate.partition.map((c,i)=>({...c,index:i})).sort((a,b)=>rank[a.state]-rank[b.state]||(BigInt(a.mass)>BigInt(b.mass)?-1:BigInt(a.mass)<BigInt(b.mass)?1:a.index-b.index));
 const proposals=[];
 const guidedLimit=maxProbes-explorationReserve;
 guided: for(const position of ['mid','lo','hi']){
  for(const c of cells){
   if(proposals.length>=guidedLimit)break guided;
   const input=Object.fromEntries(s.axes.map((a,j)=>{const [l,h]=c.box[j].map(BigInt);return [a.name,Number(position==='mid'?l+(h-l)/2n:position==='lo'?l:h)];}));
   const k=key(input);if(seen.has(k))continue;seen.add(k);
   proposals.push({input,modelState:c.state,cellIndex:c.index,reason:position});
  }
 }
 // Deterministic model-independent traversal, alternating low/high digits by axis.
 // At most observed distinct points + guided points + budget candidates can be skipped.
 // No statistical representativeness or coverage of unseen points is implied.
 const sizes=s.axes.map(a=>a.max-a.min+1n),n=cardinality(s.root);
 for(let k=0n;k<n&&proposals.length<maxProbes;k++){
  let z=k;const entries=[];for(let j=s.axes.length-1;j>=0;j--){const digit=z%sizes[j];z/=sizes[j];const d=digit%2n===0n?digit/2n:sizes[j]-1n-digit/2n;entries.push([s.axes[j].name,Number(s.axes[j].min+d)]);}
  const input=Object.fromEntries(entries.reverse()),id=key(input);if(seen.has(id))continue;seen.add(id);
  proposals.push({input,modelState:'UNASSESSED',cellIndex:null,reason:'independent-exploration'});
 }
 return {kind:'MODEL_GUIDED_PROPOSALS',scope:'requires independent execution; not observations',proposals};
}
