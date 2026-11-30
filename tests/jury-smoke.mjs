import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,existsSync} from 'node:fs';
import {validateProductConfig} from '../src/product-profiles.mjs';
const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
test('all public configurations are explicit, valid and credential-free examples',()=>{
 for(const n of ['math','ollama','compatible']){
  const c=JSON.parse(read('config.'+n+'.example.json'));validateProductConfig(c);
  if(n==='math')assert.equal(c.inference,null);
  else{assert.equal(c.inference.auth,'none');assert.equal(c.inference.dataPolicy.billing,'local-no-charge');assert.match(c.inference.model.requested,/^REPLACE_/);}
 }
});
test('runbook, scope, track and evidence are available without private infrastructure',()=>{
 for(const n of ['README.md','AGENT.md','SAFETY.md','RUNBOOK.md','ENVIRONMENT.md','EVIDENCE.md','LICENSE','.agentware.toml','traces/README.md'])assert.ok(read(n).length>0);
 assert.match(read('.agentware.toml'),/track = "Developer Workflow"/);assert.match(read('LICENSE'),/Version 2\.0, January 2004/);
 assert.match(read('RUNBOOK.md'),/Offline replay/);assert.match(read('RUNBOOK.md'),/Live CPU/);assert.match(read('RUNBOOK.md'),/Live GPU/);
 assert.equal(existsSync(new URL('../docs',import.meta.url)),false);
});
