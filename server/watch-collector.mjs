import {readFile,writeFile,rename} from 'node:fs/promises';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {pathToFileURL} from 'node:url';
const exec=promisify(execFile);
const pause=ms=>new Promise(r=>setTimeout(r,ms));

// One bounded session, one writer. Publication does not depend on Pages builds.
export async function watchCollector({collect,publish,heartbeat,clock=Date.now,sleep=pause,minutes=50,cadenceMs=300000}){
  if(!Number.isFinite(minutes)||minutes<1||minutes>50)throw Error('Invalid monitoring duration');
  const started=clock(),deadline=started+minutes*60000;let passes=0;
  while(clock()<deadline){
    const passStart=clock();
    await collect();passes++;
    const next=clock()+Math.max(0,cadenceMs-(clock()-passStart));
    await heartbeat({mode:'watch',sessionStartedAt:started,sessionEndsAt:deadline,pass:passes,lastSuccessAt:clock(),targetIntervalSeconds:cadenceMs/1000,nextCheckAt:Math.min(next,deadline)});
    await publish();
    if(clock()>=deadline)break;
    await sleep(Math.min(Math.max(0,next-clock()),deadline-clock()));
  }
  return {passes,started,finished:clock()};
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
        const cycle=()=>exec(process.execPath,['server/run-continuous.mjs'],{timeout:15*60000,maxBuffer:1024*1024});
        try{await cycle();}catch(e){
          // Retry only an ordinary exit after a failed VK cycle. Never publish
          // its unsealed work tree, nor retry a timed out or interrupted child.
          if(e.code!==1||!e.stderr?.includes('Сбор не завершён'))throw e;
          console.warn('Interrupted VK cycle. Retrying once in 30 seconds.');
          await pause(30000);await cycle();
        }
        stage='snapshot preparation';
      },
      heartbeat:async health=>{const file='dist/community-feed.json';const feed=JSON.parse(await readFile(file,'utf8'));if(process.env.GITHUB_ACTIONS==='true'&&feed.protected!==1)throw Error('Missing sealed feed');feed.monitor=health;await writeFile(file+'.tmp',JSON.stringify(feed));await rename(file+'.tmp',file);},
      publish:async()=>{stage='GitHub publication';await saveCheckpoint();console.log('Verified feed and checkpoint published.');}
    });
    console.log(`Monitoring session finished: ${result.passes} passes.`);
  }catch{console.error(`Monitoring stopped during ${stage}. Last published checkpoint is preserved.`);process.exitCode=1;}
  finally{stop?.();}
}
