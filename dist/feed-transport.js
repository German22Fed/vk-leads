// The same public checkpoint is available from the GitHub CDN, the
// repository contents API and a periodically published same-origin copy.
export const LIVE_FEED_URL='https://raw.githubusercontent.com/German22Fed/vk-leads/main/dist/community-feed.json';
export const CONTENTS_URL='https://api.github.com/repos/German22Fed/vk-leads/contents/dist/community-feed.json';
const HEAD_URL='https://api.github.com/repos/German22Fed/vk-leads/git/ref/heads/main';
const timeoutError=()=>Object.assign(Error('Лента не успела загрузиться.'),{name:'TimeoutError'});
export const timedOut=e=>e?.name==='TimeoutError'||e?.name==='AbortError';

async function readJson(fetchImpl,url,ms,signal,headers={}){
 const controller=new AbortController();
 const cancel=()=>controller.abort();
 if(signal?.aborted)throw timeoutError();
 signal?.addEventListener('abort',cancel,{once:true});
 let timer;
 const deadline=new Promise((_,reject)=>{
   timer=setTimeout(()=>{reject(timeoutError());controller.abort();},ms);
 });
 try{
   const read=async()=>{
     const res=await fetchImpl(url,{headers,cache:'no-store',signal:controller.signal});
     if(!res.ok)throw Error('Источник временно недоступен (HTTP '+res.status+').');
     if(/text\/html/i.test(res.headers?.get?.('content-type')||''))throw Error('Источник вернул веб-страницу вместо данных.');
     try{return await res.json();}
     catch(e){
       if(timedOut(e)||controller.signal.aborted)throw timeoutError();
       if(e instanceof TypeError)throw e;
       throw Error('Не удалось прочитать весь файл ленты.');
     }
   };
   return await Promise.race([read(),deadline]);
 }finally{clearTimeout(timer);signal?.removeEventListener('abort',cancel);}
}

export function liveFeedResolver({fetchImpl=fetch,clock=Date.now}={}){
 let checkedAt=-Infinity,resolved=LIVE_FEED_URL;
 return async()=>{
   if(clock()-checkedAt<180000)return resolved;
   checkedAt=clock();
   try{
     const data=await readJson(fetchImpl,HEAD_URL+'?refresh='+clock(),5000);
     const sha=data.object?.sha;
     if(data.ref!=='refs/heads/main'||!/^[a-f0-9]{40}$/.test(sha||''))throw Error('Invalid head');
     resolved=LIVE_FEED_URL.replace('/main/','/'+sha+'/');
   }catch{resolved=LIVE_FEED_URL;}
   return resolved;
 };
}

export async function fetchCheckpoint({url,now,fetchImpl,timeoutMs,signal,validate}){
 const endpoint=new URL(url);
 const api=endpoint.origin+endpoint.pathname===CONTENTS_URL;
 if(!/\/[a-f0-9]{40}\//.test(endpoint.pathname))endpoint.searchParams.set('refresh',String(now));
 const raw=await readJson(fetchImpl,endpoint,timeoutMs,signal,api?{Accept:'application/vnd.github.raw+json'}:{});
 validate(raw,now);
 return {...raw,feedSource:String(url)};
}

// Start with the short path. A slow or broken host cannot block a healthy one.
// Old Pages snapshots never win a race against a current repository checkpoint.
export async function hostedCheckpoint({resolveLive,pages,clock,fetchImpl,validate,previous,timeoutMs=32000,hedgeMs=2600}){
 const controller=new AbortController(),signal=controller.signal;
 const valid=[],errors=[],timers=[];
 const usable=raw=>raw.status==='ok'&&clock()-raw.updatedAt<=600000&&!(previous?.updatedAt>raw.updatedAt);
 const fetchOne=async url=>{
   try{
     if(signal.aborted)return;
     if(url!==LIVE_FEED_URL&&previous?.feedSource===url&&usable(previous))return previous;
     const raw=await fetchCheckpoint({url,now:clock(),fetchImpl,timeoutMs,signal,validate});
     valid.push(raw);
     if(usable(raw))return raw;
   }catch(e){if(!signal.aborted)errors.push(e);}
 };
 // Delayed backups also start immediately if their predecessor fails.
 const delayed=(task,delay,predecessor)=>Promise.race([predecessor,new Promise(resolve=>{
    timers.push(setTimeout(resolve,delay));
 })]).then(winner=>winner||task());
 let primaryUrl;
 const primary=Promise.resolve().then(resolveLive).then(url=>{primaryUrl=url;return fetchOne(url);}).catch(e=>{errors.push(e);});
 const mirror=delayed(async()=>{
   if(primaryUrl===LIVE_FEED_URL)return;
   return fetchOne(LIVE_FEED_URL);
 },hedgeMs,primary);
 const backup=delayed(()=>fetchOne(CONTENTS_URL),2*hedgeMs,mirror);
 const local=delayed(()=>pages.length?fetchOne(pages[0]):undefined,3*hedgeMs,backup);
 try{
   const useful=[primary,mirror,backup,local].map(p=>p.then(r=>{if(!r)throw Error('no current feed');return r;}));
   try{return await Promise.any(useful);}
   catch{
     if(valid.length)return valid.sort((a,b)=>(b.updatedAt||0)-(a.updatedAt||0))[0];
     throw errors.find(timedOut)||errors[0]||Error('Не удалось загрузить ленту.');
   }
 }finally{controller.abort();timers.forEach(clearTimeout);}
}

// Persist only the unmodified public feed, never credentials, messages or local statuses.
export const SNAPSHOT_DB='vk-leads-public-feed';
export async function cachedCheckpoint(write){
 let db,timer,expired=false;
 const run=new Promise((resolve,reject)=>{
  const req=indexedDB.open(SNAPSHOT_DB,1);
  req.onupgradeneeded=()=>req.result.createObjectStore('snapshots');
  req.onerror=req.onblocked=()=>reject(Error('storage'));
  req.onsuccess=()=>{
    db=req.result;
    if(expired){db.close();return;}
    try{
     const tx=db.transaction('snapshots',write?'readwrite':'readonly'),store=tx.objectStore('snapshots');
     const read=store.get('latest');
     read.onsuccess=()=>{if(write&&!(read.result?.updatedAt>write.updatedAt))store.put(write,'latest');};
     tx.oncomplete=()=>resolve(read.result);
     tx.onabort=tx.onerror=()=>reject(Error('storage'));
    }catch(e){reject(e);}
  };
 });
 try{return await Promise.race([run,new Promise(r=>{timer=setTimeout(r,write?3500:900);})]);}
 catch{return null;}
 finally{expired=true;clearTimeout(timer);db?.close();}
}
