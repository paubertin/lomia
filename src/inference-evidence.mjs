import {createHash} from 'node:crypto';
import {isDeepStrictEqual as eq} from 'node:util';
const sha=x=>createHash('sha256').update(x).digest('hex');
const need=(v,m)=>{if(!v)throw Error(m);};
const hash=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x);
const label=x=>typeof x==='string'&&x.length>0&&x.length<=256&&!/[\x00-\x20\x7f]/.test(x);
const exact=(x,k)=>x&&typeof x==='object'&&!Array.isArray(x)&&eq(Object.keys(x).sort(),k.slice().sort());
const count=x=>x===null||Number.isSafeInteger(x)&&x>=0;
export function checkInferenceMetadata(binding,m){
 need(binding&&exact(m,['schemaVersion','protocol','configSha256','requestedModel','effectiveModel','requestId','finishReason','terminalResponse','rawResponseSha256','normalizedResponseSha256','promptTokens','completionTokens','durationMs','outputMode','identityEvidence','physicalModelDigestAuthenticated','remoteStopAuthenticated','monetaryCost'])&&m.schemaVersion===1,'inference evidence shape');
 need(m.protocol===binding.protocol&&m.configSha256===binding.configSha256&&m.requestedModel===binding.requestedModel&&m.effectiveModel===binding.expectedResponse&&m.outputMode===binding.outputMode,'inference identity binding');
 need(m.finishReason==='stop'&&m.terminalResponse===true&&m.identityEvidence==='response-reported-model'&&m.physicalModelDigestAuthenticated===false&&m.remoteStopAuthenticated===false&&m.monetaryCost==='unknown'&&hash(m.rawResponseSha256)&&hash(m.normalizedResponseSha256)&&(m.requestId===null||label(m.requestId))&&count(m.promptTokens)&&count(m.completionTokens)&&Number.isSafeInteger(m.durationMs)&&m.durationMs>=0,'inference evidence scope');
}
export function checkInferenceResponse(binding,r){checkInferenceMetadata(binding,r?.metadata);need(typeof r.raw==='string'&&r.metadata.normalizedResponseSha256===sha(r.raw),'inference response digest');}
