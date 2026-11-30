// Public version-4 source receipt. Inference is a bounded, non-authoritative port.
import {createHash} from 'node:crypto';
import {isDeepStrictEqual as eq} from 'node:util';
import {createDeliveryProtocol,validateDeliveryOptions} from './structured-delivery-core.mjs';
import {PROTOCOLS} from './inference-config.mjs';
import {checkInferenceResponse} from './inference-evidence.mjs';
export {checkInferenceResponse} from './inference-evidence.mjs';
const sha=x=>createHash('sha256').update(x).digest('hex');
const need=(v,m)=>{if(!v)throw Error(m);};
const hash=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x);
const label=x=>typeof x==='string'&&x.length>0&&x.length<=256&&!/[\x00-\x20\x7f]/.test(x);
const exact=(x,k)=>x&&typeof x==='object'&&!Array.isArray(x)&&eq(Object.keys(x).sort(),k.slice().sort());
const count=x=>x===null||Number.isSafeInteger(x)&&x>=0;
export const DELIVERY_FILES=Object.freeze([
 'product-delivery.mjs','structured-delivery-core.mjs','structured-worker.mjs','structured-agent.mjs','structured-campaign.mjs','structured-evidence.mjs','structured-intent.mjs','staging.mjs','sandbox.mjs','worker-protocol.mjs','structured-severity.mjs','quantitative-permission-frontier.mjs','quantitative-evidence.mjs','quantitative.mjs','structured-sentinel.mjs','structured-adviser.mjs','structured-pareto.mjs','structured-goal-optimal.mjs','structured-invariant.mjs','i80-arms.mjs','structured-joint-design.mjs','inference-config.mjs','inference-http.mjs','inference-evidence.mjs','product-profiles.mjs'
]);
function validateRequest(r){
 need(exact(r,['version','base','head','contract','intent','image','options','mode','modelBinding','severity'])&&r.version===4&&/^sha256:[a-f0-9]{64}$/.test(r.image)&&['inference','deterministic'].includes(r.mode),'product delivery request');
 validateDeliveryOptions(r,{rich:true,priorities:true});
 const b=r.modelBinding;
 need(r.mode==='deterministic'?b===null:exact(b,['protocol','requestedModel','expectedResponse','outputMode','configSha256'])&&PROTOCOLS.includes(b.protocol)&&label(b.requestedModel)&&label(b.expectedResponse)&&['json-object','json-schema','text-json'].includes(b.outputMode)&&hash(b.configSha256),'product inference binding');
}
const protocol=createDeliveryProtocol({versions:[4],rich:()=>true,validateRequest,checkModelResponse:(r,p)=>checkInferenceResponse(r.modelBinding,p),requestKey:(r,p)=>p.metadata.requestId,filesFor:()=>DELIVERY_FILES});
export const {loadStructuredDelivery:loadProductDelivery,runStructuredDelivery:runProductDelivery,verifyStructuredDelivery:verifyProductDelivery}=protocol;
