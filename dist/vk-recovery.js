// A fresh, account-specific VK response is required for every lease.
// The public file contains only the normal encrypted checkpoint.
const raw='https://raw.githubusercontent.com/German22Fed/vk-leads/main/dist/community-feed.json';
const api='https://api.github.com/repos/German22Fed/vk-leads/contents/dist/community-feed.json';
const ttl=30000;
function bytes(s){
 const b=atob(s),a=new Uint8Array(b.length);
 for(let i=0;i<b.length;i++)a[i]=b.charCodeAt(i);
 return a;
}
const encode=s=>new TextEncoder().encode(s);
async function reader(id,proof,challenge){
 const stamp=await crypto.subtle.digest('SHA-256',encode('staff:'+id+':'+proof));
 const base=await crypto.subtle.importKey('raw',stamp,'HKDF',false,['deriveKey']);
 return crypto.subtle.deriveKey({name:'HKDF',hash:'SHA-256',salt:encode(challenge),info:encode('vk-leads/54829568/vk-reply/1')},base,{name:'AES-GCM',length:256},false,['decrypt']);
}
export async function readReply(id,proof,challenge,value){
 if(typeof value!=='string'||value.length>900||!/^\d{13}\.[a-f0-9]{32}$/.test(challenge))throw Error('format');
 const [iv,cipher]=value.split('.');
 const clear=await crypto.subtle.decrypt({name:'AES-GCM',iv:bytes(iv)},await reader(id,proof,challenge),bytes(cipher));
 const g=JSON.parse(new TextDecoder().decode(clear));
 if(g.challenge!==challenge||!Number.isSafeInteger(g.cycle)||!/^\w{24}$/.test(g.membership)||!/^[-A-Za-z0-9+/]{16}$/.test(g.iv)||bytes(g.key).length!==32)throw Error('reply');
 return g;
}
export async function loadFeed(g,request=fetch){
 for(const url of [raw,api]){
  const ctrl=new AbortController(),timer=setTimeout(()=>ctrl.abort(),7500);
  try{
   const r=await request(url+'?cycle='+g.cycle,{credentials:'omit',referrerPolicy:'no-referrer',redirect:'error',signal:ctrl.signal,
    headers:url===api?{accept:'application/vnd.github.raw+json'}:{}});
   if(!r.ok)continue;
   const box=await r.json();
   if(box.protected!==1||box.iv!==g.iv||typeof box.cipher!=='string'||box.cipher.length>32000000)continue;
   const key=await crypto.subtle.importKey('raw',bytes(g.key),'AES-GCM',false,['decrypt']);
   return await crypto.subtle.decrypt({name:'AES-GCM',iv:bytes(g.iv)},key,bytes(box.cipher));
  }catch{}finally{clearTimeout(timer);}
 }
 throw Error('feed');
}
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
export async function openVK(bridge,id,proof){
 if(!/^\d{13}\.[0-9a-f]{64}$/.test(proof)||!/^\d{1,12}$/.test(id))throw Error('profile');
 const send=async(method,params)=>{
  let timer;
  try{return await Promise.race([bridge.send(method,params),new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error('storage')),4200);})]);}
  finally{clearTimeout(timer);}
 };
 let current,closed=false;
 async function renew(){
  const start=Date.now(),tick=performance.now();
  const challenge=start+'.'+Array.from(crypto.getRandomValues(new Uint8Array(16)),b=>b.toString(16).padStart(2,'0')).join('');
  if(!(await send('VKWebAppStorageSet',{key:'vl73_request',value:challenge}))?.result)throw Error('storage');
  const remaining=()=>ttl-Math.max(Date.now()-start,performance.now()-tick);
  let value;
  while(!closed&&remaining()>3000){
   await sleep(1800);
   if(closed)break;
   const r=await send('VKWebAppStorageGet',{keys:['vl73_reply']});
   const next=r?.keys?.find(row=>row.key==='vl73_reply')?.value;
   if(!next||next===value)continue;
   value=next;
   let grant;
   try{grant=await readReply(id,proof,challenge,value);}catch{continue;}
   if(current&&grant.membership!==current.membership)throw Error('changed');
   const data=current?.iv===grant.iv?current.data:await loadFeed(grant);
   if(closed||remaining()<=0)break;
   current={membership:grant.membership,iv:grant.iv,data,remaining};
   return;
  }
  throw Error('expired');
 }
 await renew();
 return {membership:current.membership,remaining:()=>current.remaining(),renew,close(){closed=true;},
  async feed(){if(closed||current.remaining()<=0)throw Error('expired');return new Response(current.data,{headers:{'content-type':'application/json','cache-control':'no-store'}});}
 };
}
