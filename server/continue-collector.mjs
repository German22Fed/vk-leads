import {pathToFileURL} from 'node:url';

// Queue one successor after success; concurrency serializes scheduled recovery.
// Cancelling a run skips this step. Disabling the workflow stops the chain.
export async function continueCollector({repository,token,fetcher=fetch}){
  if(!/^[\w.-]+\/[\w.-]+$/.test(repository||'')||!token)throw Error('Missing continuation context');
  const response=await fetcher(`https://api.github.com/repos/${repository}/actions/workflows/vk-collector.yml/dispatches`,{
    method:'POST',headers:{Accept:'application/vnd.github+json',Authorization:`Bearer ${token}`,'Content-Type':'application/json'},
    body:JSON.stringify({ref:'main'}),signal:AbortSignal.timeout(20000)
  });
  if(!response.ok)throw Error(`Cannot queue collector successor (HTTP ${response.status})`);
}
// Publish an independent same-origin fallback after a successful monitoring
// session. Never block the next collector on Pages availability.
export async function publishPagesBackup({repository,token,fetcher=fetch}){
 if(!/^[\w.-]+\/[\w.-]+$/.test(repository||'')||!token)return false;
 try{
  const result=await fetcher('https://api.github.com/repos/'+repository+'/actions/workflows/vk-leads-pages.yml/dispatches',{
   method:'POST',headers:{Accept:'application/vnd.github+json',Authorization:'Bearer '+token,'Content-Type':'application/json'},
   body:JSON.stringify({ref:'main'}),signal:AbortSignal.timeout(15000)
  });
  return result.ok;
 }catch{return false;}
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  await continueCollector({repository:process.env.GITHUB_REPOSITORY,token:process.env.GITHUB_TOKEN});
  console.log('One successor monitoring session queued.');
  const queued=await publishPagesBackup({repository:process.env.GITHUB_REPOSITORY,token:process.env.GITHUB_TOKEN});
  console.log(queued?'Pages fallback refresh queued.':'Pages fallback unavailable. Primary feed is independent.');
}
