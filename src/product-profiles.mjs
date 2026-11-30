// Investigation policy is independent of inference protocol and model identity.
import {validateInferenceConfig,inferenceConfigDigest,requireInference as need} from './inference-config.mjs';
import {validateDeliveryOptions} from './structured-delivery-core.mjs';
import {isDeepStrictEqual as eq} from 'node:util';
const exact=(x,k)=>x&&typeof x==='object'&&!Array.isArray(x)&&eq(Object.keys(x).sort(),k.slice().sort());
const int=(x,l,h)=>Number.isSafeInteger(x)&&!Object.is(x,-0)&&x>=l&&x<=h;
const hash=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x);
export const PROFILE_DEFAULTS=Object.freeze({
 QUICKSTART:Object.freeze({policyVersion:3,budget:4,batch:2,maxModelCalls:1,every:2,continueAfterWitness:true}),
 RECOMMENDED:Object.freeze({policyVersion:7,budget:8,batch:2,maxModelCalls:3,every:2,continueAfterWitness:true}),
 ADVANCED:Object.freeze({policyVersion:9,budget:16,batch:4,maxModelCalls:4,every:2,continueAfterWitness:true})
});
const overrides=['budget','batch','maxModelCalls','salt','sentinelEvery','alphaDenominator','continueAfterWitness','maxInventedModels','maxInvariants','maxNoValueCalls','exploreEvery','maxCandidates'];
export function validateProductConfig(c){
 need(exact(c,['version','inference','investigation','campaignTimeoutMs'])&&c.version===1&&int(c.campaignTimeoutMs,1000,1800000),'PRODUCT_CONFIG');
 const i=c.investigation;
 need(exact(i,['profile','overrides'])&&Object.hasOwn(PROFILE_DEFAULTS,i.profile)&&i.overrides&&typeof i.overrides==='object'&&!Array.isArray(i.overrides)&&Object.keys(i.overrides).every(k=>overrides.includes(k)),'INVESTIGATION_PROFILE');
 // Reject meaningless overrides rather than silently ignoring them.
 const policy=PROFILE_DEFAULTS[i.profile].policyVersion;
 need(policy!==3||!Object.keys(i.overrides).some(k=>['maxInventedModels','maxInvariants','maxNoValueCalls','exploreEvery','maxCandidates'].includes(k)),'PROFILE_OPTION_UNSUPPORTED');
 need(policy===9||!Object.hasOwn(i.overrides,'maxCandidates'),'PROFILE_OPTION_UNSUPPORTED');
 const inference=c.inference===null?null:validateInferenceConfig(c.inference);
 const o=i.overrides,p=PROFILE_DEFAULTS[i.profile];
 const validators={
  budget:v=>int(v,1,16),batch:v=>int(v,1,Math.min(4,o.budget??p.budget)),
  maxModelCalls:v=>inference===null?v===0&&!Object.is(v,-0):int(v,1,Math.min(4,inference.limits.maxCalls)),
  salt:v=>typeof v==='string'&&v.length<=100,
  sentinelEvery:v=>int(v,2,8),alphaDenominator:v=>int(v,4,policy===3?1000:500),
  continueAfterWitness:v=>typeof v==='boolean',
  maxInventedModels:v=>int(v,0,4),maxInvariants:v=>int(v,0,4),
  maxNoValueCalls:v=>int(v,1,8),exploreEvery:v=>int(v,2,8),maxCandidates:v=>int(v,4,8)
 };
 for(const k of Object.keys(o))need(validators[k](o[k]),'PROFILE_OVERRIDE_VALUE');
 // Domain-specific checks (case count, priorities, goal weights) remain at job compilation.
 return {...c,inference};
}
export function validateProductJob(j){
 const artifact=x=>exact(x,['file','sha256'])&&typeof x.file==='string'&&/^[A-Za-z0-9][A-Za-z0-9._-]{0,119}$/.test(x.file)&&hash(x.sha256);
 need(exact(j,['version','base','head','contract','intent','image','severity','priorities','adviser','goalWeights'])&&j.version===1&&[j.base,j.head,j.contract].every(artifact)&&(j.intent===null||artifact(j.intent))&&/^sha256:[a-f0-9]{64}$/.test(j.image)&&j.base.sha256!==j.head.sha256,'PRODUCT_JOB');
 const names=[j.base,j.head,j.contract,...(j.intent?[j.intent]:[])].map(x=>x.file);
 need(new Set(names).size===names.length&&!names.includes('request.json'),'PRODUCT_JOB_ARTIFACT_NAMES');
 return j;
}
export function compileProductDelivery(job,configuration,contract){
 const j=validateProductJob(job),c=validateProductConfig(configuration),p=PROFILE_DEFAULTS[c.investigation.profile],o=c.investigation.overrides;
 need(contract?.version===1&&Array.isArray(contract.cases)&&int(contract.cases.length,1,64),'PRODUCT_CONTRACT');
 const n=contract.cases.length,live=c.inference!==null;
 const budget=o.budget??Math.min(p.budget,n),batch=o.batch??Math.min(p.batch,budget),maxModelCalls=o.maxModelCalls??(live?Math.min(p.maxModelCalls,c.inference.limits.maxCalls):0);
 need(int(budget,1,Math.min(n,16))&&int(batch,1,Math.min(budget,4))&&int(maxModelCalls,0,4)&&(live?maxModelCalls>0&&maxModelCalls<=c.inference.limits.maxCalls:maxModelCalls===0),'PROFILE_BUDGET');
 const options={policyVersion:p.policyVersion,budget,batch,maxModelCalls,salt:o.salt??'declared-experiment-v1',priorities:j.priorities??contract.cases.map(x=>({caseId:x.id,impact:1,estimatedCost:1})),sentinels:{every:o.sentinelEvery??p.every,continueAfterWitness:o.continueAfterWitness??p.continueAfterWitness,alphaDenominator:o.alphaDenominator??20,targetWidth:null}};
 if(p.policyVersion>=7){
  options.adviser=j.adviser??{models:[{id:'all-zero-reference',predictions:Array(n).fill(0)},{id:'all-one-alternative',predictions:Array(n).fill(1)}],referenceId:'all-zero-reference',minCalibrationPairs:2,maxExcessErrors:0};
  options.goal={weights:j.goalWeights??Array(n).fill(1),maxInventedModels:o.maxInventedModels??(live?2:0),maxNoValueCalls:o.maxNoValueCalls??2};
  options.optimization={exploreEvery:o.exploreEvery??2};
  options.structure={maxInvariants:o.maxInvariants??(live?2:0)};
 }
 if(p.policyVersion===9)options.joint={maxCandidates:o.maxCandidates??8};
 const modelBinding=live?{protocol:c.inference.protocol,requestedModel:c.inference.model.requested,expectedResponse:c.inference.model.expectedResponse,outputMode:c.inference.generation.outputMode,configSha256:inferenceConfigDigest(c.inference)}:null;
 const request={version:4,base:j.base,head:j.head,contract:j.contract,intent:j.intent,image:j.image,options,mode:live?'inference':'deterministic',modelBinding,severity:j.severity};
 validateDeliveryOptions(request,{rich:true,priorities:true});
 return request;
}
