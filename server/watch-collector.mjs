import {readFile,writeFile,rename} from 'node:fs/promises';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {pathToFileURL} from 'node:url';
const exec=promisify(execFile);
const pause=ms=>new Promise(r=>setTimeout(r,ms));

// One bounded session, one writer. Publication does not depend on Pages builds.
export async function watchCollector({collect,publish,heartbeat,clock=Date.now,sleep=pause,minutes=50,cadenceMs=300000}){
  if(!Number.isFinite(minutes)||minutes<1||minutes>50)throw Error('Invalid monitoring duration');
  const started=clock(),deadline=started+minutes*60000;let passes=0,failures=0;
  while(clock()<deadline){
    const passStart=clock();
    try{await collect();}
    catch(error){
      if(error?.retryCycle!==true)throw error;
      // The verification relay stays alive even if the group API is down.
      // Failed scans never advance either the ID frontier or lastSuccessAt.
      const backoff=[30000,90000,180000,300000][Math.min(failures++,3)];
      await sleep(Math.max(0,Math.min(backoff,deadline-clock())));
      continue;
    }
    failures=0;passes++;
    const next=clock()+Math.max(0,cadenceMs-(clock()-passStart));
    await heartbeat({mode:'watch',sessionStartedAt:started,sessionEndsAt:deadline,pass:passes,lastSuccessAt:clock(),targetIntervalSeconds:cadenceMs/1000,nextCheckAt:Math.min(next,deadline)});
    await publish();
    if(clock()>=deadline)break;
    await sleep(Math.min(Math.max(0,next-clock()),deadline-clock()));
  }
  return {passes,started,finished:clock(),failures};
}

// A failed VK read must not leave the decrypted working state available
// to the publisher. Use only the previous sealed pair for access refreshes.
export async function refreshAccess({feed,state,service,now,verify}){
  if(feed.protected!==1||state.protected!==1||!feed.wrapped||!feed.cipher||!state.cipher)throw Error('Missing sealed pair');
  if(feed.login?.at>now-12*60000&&feed.login.at<=now+120000)return null;
  const login=await verify(service);
  if(!login?.team||!login.checks.some(c=>c.digest))return null;
  const {login:old,...rest}=feed;return {login,...rest};
}

export async function saveCheckpoint({run=exec,sleep=pause}={}){
  await run('git',['add','dist/community-feed.json']);
  await run('git',['add','-f','collector-data/state.json']);
  let changed=false;
  try{await run('git',['diff','--cached','--quiet']);}catch(e){if(e.code===1)changed=true;else throw Error('Cannot inspect collector changes');}
  if(!changed)return;
  await run('git',['commit','-m','Refresh live collector checkpoint']);
  // A transient GitHub outage can interrupt either fetch or push. Keep this
  // verified pass, fetch the current head on retry, and never force a write.
  const backoff=[15000,45000,90000];
  for(let attempt=0;;attempt++){
    try { await run('git',['fetch','origin','main'],{timeout:60000}); }
    catch {
      if(attempt===backoff.length)throw Error('Checkpoint fetch failed');
      await sleep(backoff[attempt]);
      continue;
    }
    // A real content conflict must stop here before another push.
    await run('git',['rebase','origin/main']);
    try{await run('git',['push','origin','HEAD:main'],{timeout:60000});return;}
    catch{
      if(attempt===backoff.length)throw Error('Checkpoint publication failed');
      await sleep(backoff[attempt]);
    }
  }
}

if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  let stage='initialization',stop;
  try{
    if(process.env.GITHUB_ACTIONS==='true'&&process.env.VK_SERVICE_TOKEN){
      const {runVKExchange}=await import('./team-verify.mjs');
      const {normalizeAccessToken}=await import('./vk.mjs');
      stop=runVKExchange(normalizeAccessToken(process.env.VK_SERVICE_TOKEN));
    }
    await exec('git',['config','user.name','VK Leads Collector']);
    await exec('git',['config','user.email','41898282+github-actions[bot]@users.noreply.github.com']);
    const result=await watchCollector({minutes:Number(process.env.MONITOR_MINUTES||50),
      collect:async()=>{
        stage='VK collection';
        const hosted=process.env.GITHUB_ACTIONS==='true'&&!!process.env.VK_SERVICE_TOKEN;
        if(hosted){
          const file='dist/community-feed.json';
          const box=JSON.parse(await readFile(file,'utf8'));
          if(box.protected===1&&(!box.login?.at||Date.now()-box.login.at>=12*60000)){
            const {refreshVerification}=await import('./run-continuous.mjs');
            const state=JSON.parse(await readFile('collector-data/state.json','utf8'));
            const next=await refreshAccess({feed:box,state,now:Date.now(),service:process.env.VK_SERVICE_TOKEN,verify:refreshVerification});
            if(next){
              stage='access publication';
              await writeFile(file+'.tmp',JSON.stringify(next));await rename(file+'.tmp',file);
              await saveCheckpoint();console.log('VK access refreshed independently. Feed time unchanged.');
            }
          }
        }
        stage='VK collection';
        try{
          const {stdout}=await exec(process.execPath,['server/run-continuous.mjs'],{timeout:15*60000,maxBuffer:1024*1024});
          const metrics=stdout.match(/^Verified: checked=(\d+) cards=(\d+)$/m);
          if(metrics)console.log('Verified: checked='+metrics[1]+' cards='+metrics[2]);
        }catch(e){
          if(!hosted||(!e.killed&&(e.code!==1||!e.stderr?.includes('Сбор не завершён'))))throw e;
          const kind=e.killed?'timeout':e.stderr?.match(/VK read: (network|response|code \d{1,4})\b/)?.[1]||'validation';
          console.warn('::warning::VK collection interrupted ('+kind+'). Keeping previous sealed checkpoint.');
          if(['code 5','code 15','code 27','code 28','code 100'].includes(kind))throw e;
          throw Object.assign(Error('Incomplete VK cycle'),{retryCycle:true});
        }
        stage='snapshot preparation';
      },
      heartbeat:async health=>{const file='dist/community-feed.json';const feed=JSON.parse(await readFile(file,'utf8'));if(process.env.GITHUB_ACTIONS==='true'&&feed.protected!==1)throw Error('Missing sealed feed');feed.monitor=health;await writeFile(file+'.tmp',JSON.stringify(feed));await rename(file+'.tmp',file);},
      publish:async()=>{stage='GitHub publication';await saveCheckpoint();console.log('Verified feed and checkpoint published.');}
    });
    console.log(`Monitoring session finished: ${result.passes} passes.`);
    if(!result.passes)console.warn('::warning::No successful VK scan. Next monitoring session will retry.');
  }catch{console.error(`Monitoring stopped during ${stage}. Last published checkpoint is preserved.`);process.exitCode=1;}
  finally{stop?.();}
}
