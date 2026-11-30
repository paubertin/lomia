// Shared production/qualification sandbox configuration.
export function sandboxArgs({name,dir,image}){
 if(!/^falsify-[a-zA-Z0-9-]+$/.test(name)||!/^sha256:[a-f0-9]{64}$/.test(image)||typeof dir!=='string'||!dir.startsWith('/')||dir.includes(','))throw Error('invalid pinned sandbox settings');
 return ['run','--pull=never','--rm','--name',name,'--network=none','--read-only','--cap-drop=ALL','--security-opt=no-new-privileges','--user=65534:65534','--memory=128m','--memory-swap=128m','--cpus=0.5','--pids-limit=32','--mount','type=bind,src='+dir+',dst=/job,readonly','--entrypoint','node',image,'--experimental-vm-modules','/job/worker.mjs'];
}
