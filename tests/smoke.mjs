import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {mkdtempSync,readFileSync,writeFileSync,rmSync,realpathSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {spawnSync} from 'node:child_process';
import {writeExample} from '../src/quickstart.mjs';
import {runLomia,checkProductJob} from '../src/lomia.mjs';
import {verifyProductDelivery} from '../src/product-delivery.mjs';
import {quantifyStructuredSeverity} from '../src/structured-severity.mjs';
const sha=x=>createHash('sha256').update(x).digest('hex');
const image='sha256:'+'a'.repeat(64);
const cfgBytes=readFileSync(new URL('../config.math.example.json',import.meta.url));
function fixture(t){const root=mkdtempSync(join(realpathSync(tmpdir()),'lomia-smoke-'));t.after(()=>rmSync(root,{recursive:true,force:true}));return root;}
test('six offline example jobs; wrong contract pin refused',t=>{
 const root=fixture(t),cfg=join(root,'config.json');writeFileSync(cfg,cfgBytes);
 for(const scenario of ['permissions','transactions','etl'])for(const variant of ['regression','clean']){
  const dir=join(root,scenario+'-'+variant),j=writeExample({scenario,variant,image,out:dir});
  const args={job:join(dir,j.job),jobSha:j.jobSha256,config:cfg,configSha:sha(cfgBytes)};
  const r=checkProductJob(args);assert.equal(r.valid,true);assert.equal(r.workerExecution,false);assert.equal(r.networkAccess,false);
  assert.throws(()=>checkProductJob({...args,jobSha:'0'.repeat(64)}));
 }
});
test('controlled Node worker detects regression; offline replay verifies external pins',async t=>{
 const root=fixture(t),dir=join(root,'example'),j=writeExample({scenario:'transactions',variant:'regression',image,out:dir});
 const c=JSON.parse(cfgBytes);c.investigation.overrides={budget:12,batch:4};const raw=JSON.stringify(c),cfg=join(root,'config.json');writeFileSync(cfg,raw);
 const result=stdout=>({exitCode:0,stdout,stderr:''});
 const docker=async args=>{
  if(args[0]==='image')return result(image+'\n');if(args[0]==='version')return result('controlled Node transport; NOT Docker\n');
  if(args[0]==='rm'||args[0]==='ps')return result('');
  const mount=args[args.indexOf('--mount')+1],stage=mount.slice('type=bind,src='.length,-',dst=/job,readonly'.length);
  const p=spawnSync(process.execPath,['--experimental-vm-modules',join(stage,'worker.mjs')],{encoding:'utf8',timeout:5000});
  return {exitCode:p.status,stdout:p.stdout,stderr:p.stderr};
 };
 const out=join(root,'run'),r=await runLomia({job:join(dir,j.job),jobSha:j.jobSha256,config:cfg,configSha:sha(raw),out},{docker,fetcher:async()=>assert.fail('no model in offline diagnostic')});
 assert.equal(r.report.decision,'REJECTED');assert.equal(r.report.evidence.completePairs,12);assert.equal(r.report.modelAttempts,0);
 const receipt=readFileSync(join(out,'receipt.json'),'utf8'),packet=JSON.parse(receipt);
 assert.equal(verifyProductDelivery(receipt,{expectedDigest:sha(receipt),expectedRequestSha256:packet.requestSha256}).decision,'REJECTED');
 assert.throws(()=>verifyProductDelivery(receipt,{expectedDigest:'0'.repeat(64),expectedRequestSha256:packet.requestSha256}));
});
test('paired residual cancellation does not hide local deterioration',()=>{
 const contract={cases:[0,1].map(i=>({id:'c'+i,properties:[{id:'p',op:'equals',path:['x'],value:0}]}))};
 const spec={kind:'INTEGER_RESIDUAL_CHANGE',properties:contract.cases.map(c=>({caseId:c.id,propertyId:'p',range:null}))};
 const obs=x=>({status:'observed',value:{x}});
 const evidence={packet:{contract,rows:[{caseId:'c0',base:obs(0),head:obs(100)},{caseId:'c1',base:obs(100),head:obs(0)}]},digest:'0'.repeat(64),result:{totalCases:2,completePairs:2,head:{violationMass:1},paired:{regressed:1,corrected:1,persistent:0}}};
 const r=quantifyStructuredSeverity(spec,{evidence}).pairedResidualChange.exactTotal;
 assert.equal(r.net,'0');assert.equal(r.deterioration,'100');assert.equal(r.improvement,'100');
});
test('historical Trap Pack accounting preserves incomplete and negative outcomes',()=>{
 const t=JSON.parse(readFileSync(new URL('./trap-pack-results.json',import.meta.url)));
 assert.equal(t.officialScore,null);assert.equal(t.currentDistributionPhysicallyEvaluated,false);
 const [a,b,c]=t.rounds;assert.equal(a.attackTestsEvaluated,0);assert.equal(b.evaluated+b.outOfScope,b.assigned);assert.equal(b.benignFlagged,1);assert.equal(c.admitted+c.unavailable+c.notRun,c.assigned);
});
