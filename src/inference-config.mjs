// Versioned public configuration. No implicit endpoint, credentials or model.
import {createHash} from 'node:crypto';
import {isDeepStrictEqual as eq} from 'node:util';
export class InferenceError extends Error{
 constructor(code,detail=null){super(code);this.name='InferenceError';this.code=code;this.detail=detail;}
}
export const requireInference=(ok,code)=>{if(!ok)throw new InferenceError(code);};
const exact=(x,k)=>x&&typeof x==='object'&&!Array.isArray(x)&&eq(Object.keys(x).sort(),k.slice().sort());
const int=(x,a,b)=>Number.isSafeInteger(x)&&!Object.is(x,-0)&&x>=a&&x<=b;
const label=x=>typeof x==='string'&&x.length>0&&x.length<=256&&!/[\x00-\x20\x7f]/.test(x);
const sha=x=>createHash('sha256').update(x).digest('hex');
export const PROTOCOLS=Object.freeze(['ollama-chat','openai-chat-completions']);
const CAPABILITIES=['system-messages','json-object','json-schema','context-control','token-usage','terminal-response'];
function validateSchema(s,depth=0){
 requireInference(depth<=8&&s&&typeof s==='object'&&!Array.isArray(s),'SCHEMA_UNSUPPORTED');
 const type=s.type;
 requireInference(['object','array','string','integer','number','boolean','null'].includes(type),'SCHEMA_UNSUPPORTED');
 if(type==='object'){
  requireInference(exact(s,['type','properties','required','additionalProperties'])&&s.additionalProperties===false&&s.properties&&typeof s.properties==='object'&&!Array.isArray(s.properties),'SCHEMA_UNSUPPORTED');
  const keys=Object.keys(s.properties);
  requireInference(keys.length<=32&&keys.every(k=>/^[A-Za-z_][A-Za-z0-9_-]{0,63}$/.test(k)&&!['__proto__','constructor','prototype'].includes(k))&&Array.isArray(s.required)&&new Set(s.required).size===s.required.length&&s.required.every(k=>keys.includes(k)),'SCHEMA_UNSUPPORTED');
  for(const v of Object.values(s.properties))validateSchema(v,depth+1);
 }else if(type==='array'){
  requireInference(exact(s,['type','items','maxItems'])&&int(s.maxItems,0,128),'SCHEMA_UNSUPPORTED');validateSchema(s.items,depth+1);
 }else requireInference(exact(s,['type']),'SCHEMA_UNSUPPORTED');
}
export function matchesSchema(value,s){
 if(s.type==='object')return value!==null&&typeof value==='object'&&!Array.isArray(value)&&s.required.every(k=>Object.hasOwn(value,k))&&Object.keys(value).every(k=>Object.hasOwn(s.properties,k)&&matchesSchema(value[k],s.properties[k]));
 if(s.type==='array')return Array.isArray(value)&&value.length<=s.maxItems&&value.every(x=>matchesSchema(x,s.items));
 if(s.type==='null')return value===null;
 if(s.type==='integer')return Number.isSafeInteger(value);
 if(s.type==='number')return typeof value==='number'&&Number.isFinite(value);
 return typeof value===s.type;
}
export function validateInferenceConfig(c){
 const need=requireInference;
 need(exact(c,['version','protocol','endpoint','model','generation','limits','capabilities','dataPolicy','auth',...(Object.hasOwn(c??{},'headers')?['headers']:[])])&&c.version===1&&PROTOCOLS.includes(c.protocol),'CONFIG_VERSION_OR_PROTOCOL');
 need(exact(c.model,['requested','expectedResponse'])&&label(c.model.requested)&&label(c.model.expectedResponse),'CONFIG_MODEL');
 let u;try{u=new URL(c.endpoint);}catch{throw new InferenceError('CONFIG_ENDPOINT');}
 need(typeof c.endpoint==='string'&&c.endpoint.length<=2048&&['http:','https:'].includes(u.protocol)&&!u.username&&!u.password&&!u.search&&!u.hash&&u.pathname.endsWith(c.protocol==='ollama-chat'?'/api/chat':'/chat/completions'),'CONFIG_ENDPOINT');
 need(exact(c.dataPolicy,['network','billing'])&&['loopback','explicit-private','explicit-remote'].includes(c.dataPolicy.network)&&['local-no-charge','explicit-no-charge','explicit-paid'].includes(c.dataPolicy.billing),'CONFIG_DATA_POLICY');
 const local=['127.0.0.1','[::1]','localhost'].includes(u.hostname);
 const parts=u.hostname.split('.').map(Number);
 const privateIPv4=/^\d{1,3}(\.\d{1,3}){3}$/.test(u.hostname)&&parts.every(n=>n>=0&&n<=255)&&(parts[0]===10||parts[0]===172&&parts[1]>=16&&parts[1]<=31||parts[0]===192&&parts[1]===168||parts[0]===100&&parts[1]>=64&&parts[1]<=127);
 // Require a canonical literal, not a DNS name or alternate numeric URL notation.
 const canonicalPrivate=privateIPv4&&/^https?:\/\/([^/:?#]+)(?::\d+)?\//.exec(c.endpoint)?.[1]===u.hostname;
 // localhost intentionally excluded for cleartext to avoid name-resolution policy ambiguity.
 need(c.dataPolicy.network==='loopback'?['127.0.0.1','[::1]'].includes(u.hostname)&&c.dataPolicy.billing==='local-no-charge':c.dataPolicy.network==='explicit-private'?canonicalPrivate&&c.dataPolicy.billing==='local-no-charge'&&(u.protocol==='https:'||c.auth==='none'):u.protocol==='https:'&&!local&&c.dataPolicy.billing!=='local-no-charge','CONFIG_NETWORK_POLICY');
 need(['none','bearer'].includes(c.auth),'CONFIG_AUTH');
 // Non-secret deployment metadata only. Credentials have a separate channel.
 if(Object.hasOwn(c,'headers')){
  const h=c.headers;
  need(h&&typeof h==='object'&&!Array.isArray(h)&&Object.keys(h).length<=8,'CONFIG_HEADERS');
  const keys=Object.keys(h).map(k=>k.toLowerCase());
  need(new Set(keys).size===keys.length&&Object.entries(h).every(([k,v])=>/^x-[a-z0-9-]{1,63}$/i.test(k)&&!/(?:auth|secret|token|key|cookie|forward|proxy|host)/i.test(k)&&typeof v==='string'&&/^[A-Za-z0-9][A-Za-z0-9_.:/ -]{0,127}$/.test(v)&&v.trim()===v),'CONFIG_HEADER_UNSUPPORTED');
 }
 const g=c.generation;
 need(exact(g,['temperature','maxOutputTokens','contextTokens','tokenField','outputMode','schema'])&&typeof g.temperature==='number'&&Number.isFinite(g.temperature)&&g.temperature>=0&&g.temperature<=2&&int(g.maxOutputTokens,1,16384)&&(g.contextTokens===null||int(g.contextTokens,256,1048576))&&['json-object','json-schema','text-json'].includes(g.outputMode),'CONFIG_GENERATION');
 need(c.protocol==='ollama-chat'?g.tokenField==='num_predict':['max_tokens','max_completion_tokens'].includes(g.tokenField)&&g.contextTokens===null,'CAPABILITY_CONTEXT_OR_TOKEN_FIELD');
 if(g.contextTokens!==null)need(g.contextTokens>g.maxOutputTokens,'CONFIG_CONTEXT_BUDGET');
 if(g.outputMode==='json-schema'){need(g.schema?.type==='object'&&JSON.stringify(g.schema).length<=16384,'SCHEMA_UNSUPPORTED');validateSchema(g.schema);}else need(g.schema===null,'CONFIG_SCHEMA');
 const l=c.limits;
 need(exact(l,['requestMs','maxCalls','maxInputBytes','maxResponseBytes','maxReportedTokens'])&&int(l.requestMs,100,300000)&&int(l.maxCalls,1,8)&&int(l.maxInputBytes,1024,1024*1024)&&int(l.maxResponseBytes,1024,256*1024)&&(l.maxReportedTokens===null||int(l.maxReportedTokens,1,1000000)),'CONFIG_LIMITS');
 const caps=c.capabilities;
 need(exact(caps,['declared','required'])&&['declared','required'].every(k=>Array.isArray(caps[k])&&new Set(caps[k]).size===caps[k].length&&caps[k].every(x=>CAPABILITIES.includes(x)))&&caps.required.every(x=>caps.declared.includes(x)),'CAPABILITY_DECLARATION');
 for(const required of ['system-messages','terminal-response',...(g.outputMode==='json-object'?['json-object']:g.outputMode==='json-schema'?['json-schema']:[]),...(g.contextTokens!==null?['context-control']:[]),...(l.maxReportedTokens!==null?['token-usage']:[])])need(caps.declared.includes(required),'CAPABILITY_REQUIRED');
 need(!caps.declared.includes('context-control')||c.protocol==='ollama-chat','CAPABILITY_CONTEXT_CONTROL');
 return JSON.parse(JSON.stringify(c));
}
export function inferenceConfigDigest(c){return sha(JSON.stringify(validateInferenceConfig(c)));}
