import {writeFileSync,chmodSync,lstatSync} from 'node:fs';
import {join} from 'node:path';

// Called only with the freshly allocated, orchestrator-owned private job directory.
// File creation modes are filtered by umask; explicitly set the final read-only
// modes before exposing these three job artifacts to the non-root container.
export function stageJob(dir,{source,worker,inputs}){
 const d=lstatSync(dir);
 if(!d.isDirectory()||d.isSymbolicLink())throw Error('invalid job directory');
 const files={'implementation.mjs':source,'worker.mjs':worker,'inputs.json':JSON.stringify(inputs)};
 const modes={};
 for(const [name,content] of Object.entries(files)){
  const path=join(dir,name);
  writeFileSync(path,content,{flag:'wx',mode:0o600});
  chmodSync(path,0o444);
  const s=lstatSync(path);
  if(!s.isFile()||(s.mode&0o777)!==0o444)throw Error('invalid staged file mode');
  modes[name]=(s.mode&0o777).toString(8);
 }
 chmodSync(dir,0o755);
 if((lstatSync(dir).mode&0o777)!==0o755)throw Error('invalid job directory mode');
 return {directory:'755',files:modes};
}
