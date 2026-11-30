// Offline preparation only; never invokes model, Docker or network.
import {readFileSync,writeFileSync,mkdirSync} from 'node:fs';
import {resolve,join} from 'node:path';
import {createHash} from 'node:crypto';
import {transactionFixture,HYBRID_OVERRIDES} from './hybrid-transaction-fixture.mjs';
import {checkProductJob} from '../src/lomia.mjs';
import {compileProductDelivery,validateProductConfig} from '../src/product-profiles.mjs';
const sha=x=>createHash('sha256').update(x).digest('hex'),json=x=>JSON.stringify(x)+'\n',need=(v,m)=>{if(!v)throw Error(m);};
const [out,image,configPath,configPin,variant='regression',...extra]=process.argv.slice(2);
need(out&&/^sha256:[a-f0-9]{64}$/.test(image)&&/^[a-f0-9]{64}$/.test(configPin)&&['regression','clean'].includes(variant)&&!extra.length,'arguments: OUT IMAGE APPROVED_CONFIG CONFIG_SHA VARIANT');
const b=readFileSync(configPath);need(sha(b)===configPin&&b.length<=65536,'config pin');
const c=validateProductConfig(JSON.parse(b));need(c.inference&&c.inference.auth==='none'&&c.inference.dataPolicy.billing==='local-no-charge'&&c.inference.dataPolicy.network!=='explicit-remote'&&c.inference.limits.maxCalls===2,'exact local config required');
need(c.investigation.profile==='RECOMMENDED'&&Object.entries(HYBRID_OVERRIDES).every(([k,v])=>c.investigation.overrides[k]===v),'prospective multiround policy');
const root=resolve(out),e=transactionFixture(variant);
mkdirSync(root,{mode:0o700});const write=(name,raw)=>{writeFileSync(join(root,name),raw,{flag:'wx',mode:0o600,flush:true});return {file:name,sha256:sha(raw)};};
const j={version:1,base:write('base.mjs',e.base),head:write('head.mjs',e.head),contract:write('contract.json',json(e.contract)),intent:null,image,severity:e.severity,priorities:null,adviser:null,goalWeights:null};
const job=write('job.json',json(j)),config=write('config.json',b),preflight=checkProductJob({job:join(root,job.file),jobSha:job.sha256,config:join(root,config.file),configSha:config.sha256});
write('preflight.json',json(preflight));write('policy.json',json(compileProductDelivery(j,c,e.contract).options));
console.log(json({job,config,preflight,scope:'offline preparation; no physical authority or execution'}));
