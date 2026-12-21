import {DAY,dayStart,actions,requiresGroup,deviceLabel} from './team-stats.js?v=11.58';
const publicKey={"key_ops":["encrypt"],"ext":true,"alg":"RSA-OAEP-256","kty":"RSA","n":"-kKBwA9U9oOw5jUComdsDtFKSgKxu7SqxUnHgmIbbondPEe2rFzCpHh9KZ4WMXySY-XZvJPOdnP_GCeVDBdP4wgkJ5fZBxVUGhTHm8LQoZnGDo2vVY1_OUj46DOnEp7AaIG6ZcyygsLOi9vtTyw8YGGHgBHz30-HkuX5vVFxnXY1Um6EcwmCZQNWKI6HiWUFUGdAgF7g7ExgO4aYNq2IYkEaBOmSC39npG1xxkGOejkGq-NhjpT8sBw0YqUS8ywT8nwECtFu2Asf8V7IV43G8Wcas-HG0KN4-74gCIBOYhNEockdD5tUPhKhRZgQ7kE1NrVpgzPxo7WMWk4RWYQeTcxOIDKWtINuT7ZtRcvXTNXScGU7SWLxg-P1_rezEYVf-ezcHyfxGTv7JRApEsailTWJaVpxI8NmhAOisWaWyPwiRK_9Of1pO8AHjH5z4p3ys4F2KhUq4Hka7BXeaThQ6h8-TaYALc2-L_7f3fidu6GNMQ6LpA5l8jN0XXrIg-jZ","e":"AQAB"};
export function launchParams(place){
 for(const source of [place.search,String(place.hash||'').replace(/^#\??/,'')]){
  const p=new URLSearchParams(source),clean=new URLSearchParams();
  if(p.get('vk_app_id')!=='54829568'||!/^\d{1,12}$/.test(p.get('vk_user_id'))||!p.has('sign')||!p.has('vk_ts'))continue;
  for(const [k,v] of p)if(k==='sign'||/^vk_[a-z0-9_]+$/.test(k))clean.append(k,v);
  return clean;
 }
 return null;
}
function b64(bytes){
 let s='';const u=new Uint8Array(bytes);
 for(let i=0;i<u.length;i+=8192)s+=String.fromCharCode(...u.subarray(i,i+8192));
 return btoa(s);
}
export async function sealReport(payload,jwk=publicKey){
 const {subtle}=crypto;
 const recipient=await subtle.importKey('jwk',jwk,{name:'RSA-OAEP',hash:'SHA-256'},false,['encrypt']);
 const key=await subtle.generateKey({name:'AES-GCM',length:256},true,['encrypt']);
 const iv=crypto.getRandomValues(new Uint8Array(12));
 const cipher=await subtle.encrypt({name:'AES-GCM',iv},key,new TextEncoder().encode(JSON.stringify(payload)));
 const wrapped=await subtle.encrypt({name:'RSA-OAEP'},recipient,await subtle.exportKey('raw',key));
 return {version:1,wrapped:b64(wrapped),iv:b64(iv),cipher:b64(cipher)};
}
const randomId=()=>Array.from(crypto.getRandomValues(new Uint8Array(16)),b=>b.toString(16).padStart(2,'0')).join('');
export function recorder(win,clock=Date.now){
 const launch=launchParams(win.location),account=launch?.get('vk_user_id')||'local';
 const label=deviceLabel(win.navigator.userAgent,launch?.get('vk_platform'),win.navigator.maxTouchPoints);
 const prefix='leads.analytics.1.'+account+'.';
 const memory=new Map();
 let durable=true;
 function get(key){
   if(memory.has(key))return memory.get(key);
   try{return JSON.parse(win.localStorage.getItem(prefix+key))}catch{durable=false;return null;}
 }
 function put(key,val){
   try{win.localStorage.setItem(prefix+key,JSON.stringify(val));memory.delete(key);}
   catch{durable=false;memory.set(key,val);}
 }
 let device=get('device')||randomId();put('device',device);
 function prune(all=false){
   try{
    const store=win.localStorage;
    for(let i=store.length-1;i>=0;i--){
     const key=store.key(i);
     if(key?.startsWith(prefix)&&(all||Number(key.slice(prefix.length))<dayStart(clock())-29*DAY))store.removeItem(key);
    }
   }catch{durable=false;}
   if(all)memory.clear();
 }
 function record(kind,gid=0){
  if(!Object.hasOwn(actions,kind)||!Number.isSafeInteger(gid)||gid<0||requiresGroup(kind)!==(gid>0))return;
  if(kind!=="visit")visit();
  const at=clock(),day=dayStart(at),list=get(day);
  const event={kind,gid,at,eid:randomId()};
  put(day,Array.isArray(list)?[...list,event]:[event]);
 }
 function visit(){
   const now=clock(),last=get('last');
   if(!last||now-last>=1800000||dayStart(now)!==dayStart(last))record('visit');
   put('last',now);
 }
 function events(){
   const rows=[];
   for(let i=29;i>=0;i--){
    const arr=get(dayStart(clock())-i*DAY);
    if(Array.isArray(arr))for(const e of arr)if(e&&Object.hasOwn(actions,e.kind)&&Number.isSafeInteger(e.at)&&/^[a-f0-9]{32}$/.test(e.eid))rows.push({at:e.at,kind:e.kind,gid:e.gid,eid:e.eid});
   }
   return rows;
 }
 async function exportFile(){
   if(!launch||clock()-Number(launch.get('vk_ts'))*1000>12*3600000)throw Error('Для свежей подписи закройте и заново откройте Mini App в VK.');
   const rows=events();
   if(rows.length>15000)throw Error('Более 15 000 действий за месяц. Обратитесь к руководителю.');
   const encrypted=await sealReport({device,label,launch:launch.toString(),events:rows,at:clock()});
   return new File([JSON.stringify(encrypted)],'vk-leads-'+new Date(clock()+10800000).toISOString().slice(0,10)+'-'+device.slice(0,6)+'.vkl',{type:'application/octet-stream'});
 }
 prune();
 async function packet(rows){
   const at=clock();
   if(!launch||!Number(launch.get('vk_ts'))||at-Number(launch.get('vk_ts'))*1000>DAY/2)throw Error('expired');
   const compact=rows.map(({eid,at,gid,kind})=>[eid,at,gid,kind]);
   const value=JSON.stringify(await sealReport({device,label,launch:launch.toString(),events:compact,at}));
   if(value.length>3850)throw Error('large');
   return value;
 }
 return {record,visit,events,label,exportFile,packet,get device(){return device},get,put,clear:()=>{prune(true);device=randomId();put("device",device);},account,signed:!!launch,get durable(){return durable;}};
}
