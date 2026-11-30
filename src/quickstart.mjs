// Same-author demonstration jobs. No model downloads, host execution or network.
import {createHash} from 'node:crypto';
import {mkdirSync,writeFileSync} from 'node:fs';
import {join,resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
const sha=x=>createHash('sha256').update(x).digest('hex');
const need=(v,m)=>{if(!v)throw Error(m);};
const eq=(id,path,value)=>({id,op:'equals',path,value});
export function makeExample(scenario,variant='regression'){
 need(['permissions','transactions','etl'].includes(scenario)&&['regression','clean'].includes(variant),'example selection');
 let base,head,cases;
 if(scenario==='permissions'){
  base='export function evaluate({owner,admin,revoked,write}){return {allowed:Number(!revoked&&(owner||admin&&!write))};}\n';
  head='export function evaluate({owner,admin,revoked,write}){return {allowed:Number(!revoked&&(owner||admin&&!write)||admin&&revoked&&!write)};}\n';
  cases=Array.from({length:16},(_,i)=>{const input={owner:Boolean(i&1),admin:Boolean(i&2),revoked:Boolean(i&4),write:Boolean(i&8)};return {id:'permission-'+i,input,properties:[eq('authority',['allowed'],Number(!input.revoked&&(input.owner||input.admin&&!input.write)))]};});
 }else if(scenario==='transactions'){
  base='export function evaluate({amount,retry,commit}){return {payments:commit?[amount]:[],total:commit?amount:0};}\n';
  head='export function evaluate({amount,retry,commit}){const payments=commit?(retry&&amount===1250?[amount,amount]:[amount]):[];return {payments,total:payments.reduce((a,b)=>a+b,0)};}\n';
  cases=[500,1250,2500].flatMap(amount=>[false,true].flatMap(retry=>[false,true].map(commit=>({input:{amount,retry,commit},properties:[eq('single-charge',['payments'],commit?[amount]:[]),eq('money-conservation',['total'],commit?amount:0)]})))).map((x,i)=>({id:'transaction-'+i,...x}));
 }else{
  base='export function evaluate({rows,reverse}){const output=reverse?rows.slice().reverse():rows.slice();return {count:output.length,total:output.reduce((a,b)=>a+b,0),rows:output};}\n';
  head='export function evaluate({rows,reverse}){const output=reverse?rows.slice().reverse():rows.slice();if(reverse&&rows.length===3&&rows[0]===rows[1])output[1]+=1;return {count:output.length,total:output.reduce((a,b)=>a+b,0),rows:output};}\n';
  cases=[[1,1,5],[1,2,5],[0,0,3],[4,6],[2],[]].flatMap(rows=>[false,true].map(reverse=>({input:{rows,reverse},properties:[eq('count',['count'],rows.length),eq('sum',['total'],rows.reduce((a,b)=>a+b,0)),eq('order',['rows'],reverse?rows.slice().reverse():rows)]}))).map((x,i)=>({id:'data-'+i,...x}));
 }
 if(variant==='clean')head=base+'// Independent no-behavior-change control.\n';
 return {base,head,contract:{version:1,cases}};
}
export function writeExample({scenario,variant,image,out}){
 need(/^sha256:[a-f0-9]{64}$/.test(image),'explicit installed image digest');
 const e=makeExample(scenario,variant),root=resolve(out);mkdirSync(root,{mode:0o700});
 const artifact=(file,raw)=>{writeFileSync(join(root,file),raw,{flag:'wx',mode:0o600,flush:true});return {file,sha256:sha(raw)};};
 const job={version:1,base:artifact('base.mjs',e.base),head:artifact('head.mjs',e.head),contract:artifact('contract.json',JSON.stringify(e.contract)+'\n'),intent:null,image,severity:{kind:'OBSERVED_MASS'},priorities:null,adviser:null,goalWeights:null};
 const p=artifact('job.json',JSON.stringify(job)+'\n');
 return {job:p.file,jobSha256:p.sha256,scenario,variant,domainSize:e.contract.cases.length,scope:'same-author demonstration; not independent held-out evaluation',networkAccess:false};
}
if(process.argv[1]&&import.meta.url===pathToFileURL(resolve(process.argv[1])).href){
 try{const args=process.argv.slice(2),keys=['scenario','variant','image','out'],o=Object.create(null);need(args.length===8,'example arguments');for(let i=0;i<args.length;i+=2){const k=args[i].slice(2);need(args[i]==='--'+k&&keys.includes(k)&&!Object.hasOwn(o,k)&&args[i+1],'example arguments');o[k]=args[i+1];}console.log(JSON.stringify(writeExample(o)));}
 catch{console.error('EXAMPLE_REFUSED');process.exitCode=3;}
}
