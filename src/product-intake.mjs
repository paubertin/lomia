// Public documentary receipt: same V3 prompts and policy, generic inference evidence.
import {createHash} from 'node:crypto';
import {isDeepStrictEqual as eq} from 'node:util';
import {validateInferenceConfig,inferenceConfigDigest,PROTOCOLS} from './inference-config.mjs';
import {checkInferenceResponse,checkInferenceMetadata} from './inference-evidence.mjs';
import {prepareDocument,documentMessages,parseFindings,disposition} from './document-intake-core.mjs';
const sha=x=>createHash('sha256').update(x).digest('hex');
const need=(v,m)=>{if(!v)throw Error(m);};
const hash=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x);
const label=x=>typeof x==='string'&&x.length>0&&x.length<=256&&!/[\x00-\x20\x7f]/.test(x);
const exact=(x,k)=>x&&typeof x==='object'&&!Array.isArray(x)&&eq(Object.keys(x).sort(),k.slice().sort());
const bindingOf=c=>({protocol:c.protocol,requestedModel:c.model.requested,expectedResponse:c.model.expectedResponse,outputMode:c.generation.outputMode,configSha256:inferenceConfigDigest(c)});
function validBinding(b){return exact(b,['protocol','requestedModel','expectedResponse','outputMode','configSha256'])&&PROTOCOLS.includes(b.protocol)&&label(b.requestedModel)&&label(b.expectedResponse)&&['json-object','json-schema','text-json'].includes(b.outputMode)&&hash(b.configSha256);}
export async function assessProductDocument(kind,bytes,config,request,signal){
 const c=validateInferenceConfig(config),binding=bindingOf(c),doc=prepareDocument(kind,bytes),messages=documentMessages(doc,3);
 let metadata=null,findings=[],errorCode=null;
 try{
  const response=await request(messages,signal);checkInferenceResponse(binding,response);metadata=response.metadata;
  try{findings=parseFindings(response.raw,doc.input.lineCount,3);}catch{errorCode='INVALID_MODEL_RESPONSE';}
 }catch{metadata=null;errorCode='MODEL_REQUEST_FAILED';}
 const validated=errorCode===null;
 const receipt={version:4,kind:'DOCUMENT_INTAKE',promptVersion:3,input:doc.input,modelBinding:binding,model:{status:validated?'validated':'unavailable',errorCode,promptSha256:sha(JSON.stringify(messages)),metadata},findings,findingsAuthority:'model-reported, line references checked; interpretation not independently verified',...disposition(findings,validated,3),executionAuthenticated:false};
 const raw=JSON.stringify(receipt)+'\n';
 return {raw,digest:sha(raw),report:verifyProductIntake(raw,bytes,{expectedDigest:sha(raw)})};
}
export function verifyProductIntake(raw,bytes,{expectedDigest}={}){
 need(typeof raw==='string'&&Buffer.byteLength(raw)<=131072&&hash(expectedDigest)&&sha(raw)===expectedDigest,'document external digest');
 const r=JSON.parse(raw),doc=prepareDocument(r.input?.kind,bytes);
 need(JSON.stringify(r)+'\n'===raw&&r.version===4&&r.kind==='DOCUMENT_INTAKE'&&r.promptVersion===3&&eq(r.input,doc.input)&&validBinding(r.modelBinding),'document receipt binding');
 need(exact(r.model,['status','errorCode','promptSha256','metadata'])&&r.model.promptSha256===sha(JSON.stringify(documentMessages(doc,3))),'document prompt binding');
 const validated=r.model.status==='validated';
 if(r.model.metadata!==null)checkInferenceMetadata(r.modelBinding,r.model.metadata);
 need(validated?r.model.errorCode===null&&r.model.metadata!==null:r.model.status==='unavailable'&&r.findings.length===0&&(r.model.errorCode==='MODEL_REQUEST_FAILED'&&r.model.metadata===null||r.model.errorCode==='INVALID_MODEL_RESPONSE'&&r.model.metadata!==null),'document analysis status');
 const findings=parseFindings(JSON.stringify({findings:r.findings}),doc.input.lineCount,3);
 const expected={version:4,kind:'DOCUMENT_INTAKE',promptVersion:3,input:doc.input,modelBinding:r.modelBinding,model:r.model,findings,findingsAuthority:'model-reported, line references checked; interpretation not independently verified',...disposition(findings,validated,3),executionAuthenticated:false};
 need(eq(r,expected),'document policy replay mismatch');
 return {valid:true,modelStatus:r.model.status,intakeDisposition:r.intakeDisposition,functionalVerdict:r.functionalVerdict,findings:r.findings,nextActions:r.nextActions,effects:r.effects,digest:expectedDigest,scope:'internal consistency and input identity; response bytes not retained, semantic accuracy and physical inference not authenticated',integrationAuthorized:false,executionAuthenticated:false};
}
