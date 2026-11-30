// Public HTTP protocol adapters. This layer never chooses experiments or grants effects.
import {createHash} from 'node:crypto';
import {InferenceError,requireInference as need,validateInferenceConfig,inferenceConfigDigest,matchesSchema} from './inference-config.mjs';
const sha=x=>createHash('sha256').update(x).digest('hex');
const count=x=>Number.isSafeInteger(x)&&x>=0?x:null;
const identifier=x=>typeof x==='string'&&x.length>0&&x.length<=256&&!/[\x00-\x20\x7f]/.test(x)?x:null;
const hasTools=m=>m?.tool_calls!=null&&(!Array.isArray(m.tool_calls)||m.tool_calls.length>0)||m?.function_call!=null;
function errorCode(signal,deadline){return signal?.aborted?'CANCELLED':deadline?.aborted?'TIMEOUT':'TRANSPORT_FAILURE';}
async function readJson(r,max){
 need(r.body&&typeof r.body.getReader==='function','RESPONSE_BODY_MISSING');
 const reader=r.body.getReader(),chunks=[];let size=0;
 try{
  for(;;){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;need(size<=max,'RESPONSE_TOO_LARGE');chunks.push(value);}
 }finally{await reader.cancel().catch(()=>{});}
 const bytes=Buffer.concat(chunks);
 let text,obj;try{text=new TextDecoder('utf-8',{fatal:true}).decode(bytes);obj=JSON.parse(text);}catch{throw new InferenceError('RESPONSE_JSON_INVALID');}
 return {obj,digest:sha(bytes),responseBytes:bytes.length};
}
function requestBody(c,messages){
 const g=c.generation;
 if(c.protocol==='ollama-chat')return {model:c.model.requested,messages,stream:false,options:{temperature:g.temperature,num_predict:g.maxOutputTokens,...(g.contextTokens===null?{}:{num_ctx:g.contextTokens})},...(g.outputMode==='text-json'?{}:{format:g.outputMode==='json-object'?'json':g.schema})};
 return {model:c.model.requested,messages,stream:false,temperature:g.temperature,[g.tokenField]:g.maxOutputTokens,...(g.outputMode==='text-json'?{}:{response_format:g.outputMode==='json-object'?{type:'json_object'}:{type:'json_schema',json_schema:{name:'structured_proposal',strict:true,schema:g.schema}}})};
}
function normalizeResponse(c,b){
 need(b&&typeof b==='object'&&b.model===c.model.expectedResponse,'MODEL_IDENTITY_MISMATCH');
 let m,usage,finish,id=null;
 if(c.protocol==='ollama-chat'){
  need(b.done===true,'NONTERMINAL_RESPONSE');m=b.message;finish=b.done_reason;
  usage={promptTokens:count(b.prompt_eval_count),completionTokens:count(b.eval_count)};
 }else{
  need(Array.isArray(b.choices)&&b.choices.length===1,'CHOICE_COUNT_MISMATCH');
  m=b.choices[0]?.message;finish=b.choices[0]?.finish_reason;id=identifier(b.id);
  usage={promptTokens:count(b.usage?.prompt_tokens),completionTokens:count(b.usage?.completion_tokens)};
 }
 need(finish==='stop','NON_STOP_COMPLETION');
 need(m?.role==='assistant'&&!hasTools(m)&&!m.refusal&&typeof m.content==='string','UNEXPECTED_RESPONSE_ROLE_OR_TOOL');
 const raw=m.content;
 need(Buffer.byteLength(raw)>0&&Buffer.byteLength(raw)<=16384,'PROPOSAL_SIZE');
 let value;try{value=JSON.parse(raw);}catch{throw new InferenceError('PROPOSAL_JSON_INVALID');}
 need(value!==null&&typeof value==='object'&&!Array.isArray(value),'PROPOSAL_NOT_OBJECT');
 if(c.generation.outputMode==='json-schema')need(matchesSchema(value,c.generation.schema),'PROPOSAL_SCHEMA_MISMATCH');
 if(c.capabilities.required.includes('token-usage')||c.limits.maxReportedTokens!==null)need(usage.promptTokens!==null&&usage.completionTokens!==null,'TOKEN_USAGE_REQUIRED');
 if(usage.completionTokens!==null)need(usage.completionTokens<=c.generation.maxOutputTokens,'REPORTED_OUTPUT_LIMIT_EXCEEDED');
 return {raw,usage,id};
}
// Caller-injected fetcher is a trusted transport port, not a model capability.
// It receives only the explicit configured endpoint. No fallback or retry.
// Separate opt-in telemetry, not part of the stable inference receipt schema.
// Provider-reported counts are not independently tokenized or authenticated.
export function inferenceResponseTelemetry(c,b,responseBytes){
 const choice=c.protocol==='ollama-chat'?null:b?.choices?.[0],m=c.protocol==='ollama-chat'?b?.message:choice?.message;
 const usage=b?.usage,details=usage?.completion_tokens_details;
 const total=c.protocol==='ollama-chat'?count(b?.eval_count):count(usage?.completion_tokens);
 const reportedReasoning=count(details?.reasoning_tokens),reportedThinking=count(b?.thinking_eval_count);
 // Do not infer a split from text length or total when no explicit field exists.
 const reason=reportedReasoning??reportedThinking;
 const finish=c.protocol==='ollama-chat'?b?.done_reason:choice?.finish_reason;
 return {responseBytes,finishReason:['stop','length','content_filter','tool_calls','function_call'].includes(finish)?finish:null,promptTokens:c.protocol==='ollama-chat'?count(b?.prompt_eval_count):count(usage?.prompt_tokens),completionTokens:total,reasoningTokensReported:reason,reasoningTokenField:reportedReasoning!==null?'usage.completion_tokens_details.reasoning_tokens':reportedThinking!==null?'thinking_eval_count':null,reasoningCountConsistent:reason===null||total===null?null:reason<=total,finalContentBytes:typeof m?.content==='string'?Buffer.byteLength(m.content):null,reasoningContentBytes:typeof (m?.reasoning_content??m?.thinking)==='string'?Buffer.byteLength(m.reasoning_content??m.thinking):null,scope:'response-reported telemetry; byte counts are not token counts; no reasoning text retained by this observer'};
}
export function createInferenceClient(config,{credential=null,fetcher=fetch,onEvent=()=>{},onTelemetry}={}){
 const c=validateInferenceConfig(config),configSha256=inferenceConfigDigest(c);
 need(c.auth==='none'?credential===null:typeof credential==='string'&&credential.length>=8&&credential.length<=4096&&!/[\r\n\x00]/.test(credential),'CREDENTIAL_REQUIRED_OR_UNEXPECTED');
 // Prevent known credential appearing in any message, configured identity or emitted proposal.
 const secret=x=>{
  if(credential===null)return false;
  // Traverse decoded strings, not only the serialized representation.
  const stack=[x];while(stack.length){const v=stack.pop();
   if(typeof v==='string'){if(v.includes(credential))return true;}
   else if(v&&typeof v==='object')for(const [k,z] of Object.entries(v)){if(k.includes(credential))return true;stack.push(z);}
  }return false;
 };
 const jsonSecret=s=>{try{return secret(JSON.parse(s));}catch{return false;}};
 need(!secret(c),'CREDENTIAL_IN_CONFIGURATION');
 let calls=0,reportedTokens=0,unknownUsageCalls=0,active=false,stopped=false;
 const emit=async event=>{need(!secret(event),'SECRET_IN_EVENT');await onEvent(event);};
 const propose=async(messages,signal)=>{
  need(!active&&!stopped,'INFERENCE_UNAVAILABLE_OR_CONCURRENT');
  need(calls<c.limits.maxCalls,'CALL_BUDGET_EXHAUSTED');
  if(c.limits.maxReportedTokens!==null)need(reportedTokens<c.limits.maxReportedTokens,'REPORTED_TOKEN_BUDGET_EXHAUSTED');
  need(Array.isArray(messages)&&messages.length>=1&&messages.length<=64&&messages.every(m=>m&&Object.keys(m).sort().join(',')==='content,role'&&['system','user','assistant'].includes(m.role)&&typeof m.content==='string'),'MESSAGE_FORMAT_UNSUPPORTED');
  need(Buffer.byteLength(JSON.stringify(messages))<=c.limits.maxInputBytes&&!secret(messages)&&!messages.some(m=>jsonSecret(m.content)),'INPUT_LIMIT_OR_CREDENTIAL');
  if(signal?.aborted)throw new InferenceError('CANCELLED');
  active=true;const call=++calls,started=performance.now(),deadline=AbortSignal.timeout(c.limits.requestMs);
  const combined=AbortSignal.any([...(signal?[signal]:[]),deadline]);let status=null;
  try{
   const body=requestBody(c,messages),bodyText=JSON.stringify(body);
   await emit({event:'dispatch-intent',call,configSha256,requestSha256:sha(bodyText)});
   if(combined.aborted)throw new InferenceError(errorCode(signal,deadline));
   const r=await fetcher(c.endpoint,{method:'POST',redirect:'error',headers:{...c.headers,'content-type':'application/json',...(credential===null?{}:{authorization:'Bearer '+credential})},body:bodyText,signal:combined});
   status=r.status;
   if(!r.ok){if(r.body)await r.body.cancel().catch(()=>{});throw new InferenceError('HTTP_FAILURE',{status});}
   const {obj,digest,responseBytes}=await readJson(r,c.limits.maxResponseBytes);
   if(onTelemetry){const telemetry={event:'response-telemetry',call,requestSha256:sha(bodyText),rawResponseSha256:digest,messagesBytes:Buffer.byteLength(JSON.stringify(messages)),wireBytes:Buffer.byteLength(bodyText),durationMs:Math.round(performance.now()-started),...inferenceResponseTelemetry(c,obj,responseBytes)};need(!secret(telemetry),'SECRET_IN_EVENT');await onTelemetry(telemetry);}
   if(combined.aborted)throw new InferenceError(errorCode(signal,deadline));
   const {raw,usage,id}=normalizeResponse(c,obj);
   need(!secret(raw)&&!jsonSecret(raw)&&!secret(obj.model)&&!secret(id),'SECRET_IN_RESPONSE');
   if(usage.promptTokens===null||usage.completionTokens===null)unknownUsageCalls++;
   else reportedTokens+=usage.promptTokens+usage.completionTokens;
   const metadata={schemaVersion:1,protocol:c.protocol,configSha256,requestedModel:c.model.requested,effectiveModel:c.model.expectedResponse,requestId:id,finishReason:'stop',terminalResponse:true,rawResponseSha256:digest,normalizedResponseSha256:sha(raw),...usage,durationMs:Math.round(performance.now()-started),outputMode:c.generation.outputMode,identityEvidence:'response-reported-model',physicalModelDigestAuthenticated:false,remoteStopAuthenticated:false,monetaryCost:'unknown'};
   await emit({event:'response-admitted',call,metadata});
   if(combined.aborted)throw new InferenceError(errorCode(signal,deadline));
   return {raw,metadata};
  }catch(e){
   stopped=true;const err=e instanceof InferenceError?e:new InferenceError(errorCode(signal,deadline));
   await emit({event:'call-failed',call,configSha256,code:err.code,httpStatus:Number.isInteger(status)?status:null,terminalReconciliationRequired:true});
   throw err;
  }finally{active=false;}
 };
 return {propose,configSha256,capabilities:{declared:c.capabilities.declared.slice(),required:c.capabilities.required.slice(),scope:'configuration declaration; individual responses checked, provider semantics and physical identity not authenticated'},usage:()=>({calls,reportedTokens,unknownUsageCalls,stopped})};
}
