// Structured JSON observation controller. The outer envelope carries a serialized data tree. The VM realm is defense in depth, NOT a security boundary.
// The outer restricted Docker container and its resource limits remain mandatory.
import {readFileSync} from 'node:fs';
import {createContext,SourceTextModule} from 'node:vm';

async function observe(){
 const source=readFileSync(new URL('./implementation.mjs',import.meta.url),'utf8');
 const inputs=JSON.parse(readFileSync(new URL('./inputs.json',import.meta.url),'utf8'));
 if(!Array.isArray(inputs)||inputs.length<1||inputs.length>64)throw Error('invalid worker inputs');
 const context=createContext(Object.create(null),{codeGeneration:{strings:false,wasm:false}});
 // The trusted prelude runs before the candidate. No host function or object is injected.
 // Inputs are reconstructed inside the realm from an inert serialized literal.
 const prelude=new SourceTextModule(`
  const parse=JSON.parse, encode=JSON.stringify, safe=Number.isSafeInteger, identical=Object.is;
  const own=Reflect.ownKeys, descriptor=Object.getOwnPropertyDescriptor, proto=Object.getPrototypeOf, array=Array.isArray;
  const objectProto=Object.prototype, arrayProto=Array.prototype;
  // Capture intrinsics before the candidate runs. Serialize data descriptors, never invoke toJSON or getters.
  function snapshot(root){
   let nodes=0;
   function walk(v,depth){
    if(++nodes>12000||depth>24)throw 0;
    if(v===null||typeof v==='boolean'||safe(v)&&!identical(v,-0))return encode(v);
    if(typeof v==='string'){if(v.length>8192)throw 0;return encode(v);}
    if(v===null||typeof v!=='object')throw 0;
    const k=own(v),p=proto(v);let text;
    if(array(v)){
     const length=descriptor(v,'length')?.value;
     if(p!==arrayProto||!safe(length)||length<0||length>2048||k.length!==length+1)throw 0;
     text='[';
     for(let i=0;i<length;i++){const d=descriptor(v,''+i);if(!d||!d.enumerable||!('value' in d))throw 0;text+=(i?',':'')+walk(d.value,depth+1);if(text.length>50000)throw 0;}
     return text+']';
    }
    if(p!==objectProto&&p!==null||k.length>128)throw 0;
    text='{';
    for(let i=0;i<k.length;i++){const key=k[i];if(typeof key!=='string'||key.length>256)throw 0;const d=descriptor(v,key);if(!d||!d.enumerable||!('value' in d))throw 0;text+=(i?',':'')+encode(key)+':'+walk(d.value,depth+1);if(text.length>50000)throw 0;}
    return text+'}';
   }
   return walk(root,0);
  }
  const inputs=parse(${JSON.stringify(JSON.stringify(inputs))});
  for(const x of [Object.prototype,Array.prototype,Promise.prototype,Promise,Error.prototype])Object.freeze(x);
  Object.defineProperty(Error,'prepareStackTrace',{value:undefined,writable:false,configurable:false});
  Object.freeze(Error);
  Object.defineProperty(globalThis,'console',{value:undefined,writable:false,configurable:false});
  export async function observe(evaluate){
   let text='[';
   for(let i=0;i<inputs.length;i++){
    if(i)text+=',';
    let row;
    try{
     const value=await evaluate(inputs[i]);
     row='{"ok":true,"value":'+encode(snapshot(value))+'}';
    }catch{row='{"ok":false}';}
    if(text.length+row.length+1>60*1024)throw 'observation budget exceeded';
    text+=row;
   }
   return text+']';
  }
 `,{context,identifier:'falsify:prelude'});
 const denyStatic=()=>{throw Error('candidate static imports are disabled');};
 await prelude.link(denyStatic);await prelude.evaluate({timeout:12000});
 // Reject dynamic imports with a primitive, not an Error object from the host realm.
 const candidate=new SourceTextModule(source,{context,identifier:'falsify:candidate',
  importModuleDynamically:async()=>{throw 'candidate dynamic imports are disabled';}});
 await candidate.link(denyStatic);
 // Candidate modules cannot import the bridge or its private prelude.
 // All invocation, await and encoding occurs in the realm; only a primitive string leaves it.
 const bridge=new SourceTextModule(`import {observe} from 'falsify:prelude'; import {evaluate} from 'falsify:candidate';
  if(typeof evaluate!=='function')throw 'missing evaluate export';
  export const outcome=await observe(evaluate);
 `,{context,identifier:'falsify:bridge'});
 await bridge.link(specifier=>{
  if(specifier==='falsify:prelude')return prelude;
  if(specifier==='falsify:candidate')return candidate;
  throw Error('invalid bridge dependency');
 });
 await bridge.evaluate({timeout:12000});
 const outcome=bridge.namespace.outcome;
 if(typeof outcome!=='string'||Buffer.byteLength(outcome)>60*1024)throw Error('invalid observation size');
 process.stdout.write(outcome+'\n');
}
try{await observe();}catch{
 // Do not stringify or inspect exceptions/objects originating in the candidate realm.
 process.stderr.write('Falsify isolated worker failed\n');process.exitCode=1;
}
