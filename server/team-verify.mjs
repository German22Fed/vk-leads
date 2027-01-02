import {createHash,hkdfSync,randomBytes} from 'node:crypto';
const gate='https://grm-leads-access.germanfed22.chatgpt.site/relay';
const delay=()=>new Promise(r=>setTimeout(r,450));
const digest=value=>createHash('sha256').update(value).digest('base64');
const valid=id=>typeof id==='string'&&/^[1-9]\d{0,11}$/.test(id);
function auth(service,day){
 return Buffer.from(hkdfSync('sha256',service,'vk-leads-54829568','team-verification-only:'+day,32)).toString('hex');
}
// Only retry reads for transient failures. VK storage writes and the
// time-sensitive challenge loop must not be replayed or held up here.
export async function identityRead(service,method,params,request,attempts=3){
 if(!['storage.get','users.get'].includes(method))throw Error('Expected read');
 for(let i=0;i<attempts;i++){
  if(i)await new Promise(r=>setTimeout(r,i*1000));
  let res,data;
  try{
   res=await request('https://api.vk.com/method/'+method,{method:'POST',redirect:'error',signal:AbortSignal.timeout(6000),
    body:new URLSearchParams({v:'5.199',access_token:service,...params})});
   data=await res.json();
  }catch{continue;}
  const code=Number(data?.error?.error_code)||-1;
  if(res.ok&&!data?.error&&Array.isArray(data?.response))return data.response;
  if(i+1===attempts||!(code===6||code===10||code===-1&&(res.status===429||res.status>=500)))
   throw Object.assign(Error('VK unavailable'),{code});
 }
 throw Error('VK unavailable');
}
async function vk(service,method,params,request,attempts){
 await delay();
 if(method!=='storage.set')return identityRead(service,method,params,request,attempts);
 const res=await request('https://api.vk.com/method/'+method,{method:'POST',redirect:'error',signal:AbortSignal.timeout(6000),
  body:new URLSearchParams({v:'5.199',access_token:service,...params})});
 const data=await res.json();
 if(!res.ok||data.error)throw Error('VK unavailable');
 return data.response;
}
// Only the two designated managers are provisioned in advance. No employee token is issued here.
export async function provision(service,user_id,request,now){
 if(!['577137197','200001135035'].includes(user_id))throw Error();
 const key='vl66_login',value=now+'.'+randomBytes(32).toString('hex');
 await vk(service,'storage.set',{key,value,user_id},request);
 const rows=await vk(service,'storage.get',{keys:key,user_id},request);
 return rows.find(x=>x.key===key)?.value;
}
// The gate checks a daily, purpose-specific credential against the trusted
// main branch. Neither the service key nor the roster is published.
export async function verifyTeam(service,now,request=fetch){
 const day=Math.floor(now/86400000);
 const proof=auth(service,day);
 const relay=async body=>{
  const r=await request(gate,{method:'POST',headers:{authorization:'Bearer '+proof,'content-type':'application/json'},
   body:JSON.stringify(body),redirect:'error',signal:AbortSignal.timeout(13500)});
  if(!r.ok)throw Error('Relay unavailable');
  return r.json();
 };
 try{
  const {pending,people}=await relay({action:'pending'});
  const ids=[...new Set([...pending,...people].filter(valid))].slice(0,30);
  const rows=[];
  if(ids.length){
   const names=await vk(service,'users.get',{user_ids:ids.join(',')},request);
   for(const p of names){
    const id=String(p.id);
    if(!ids.includes(id)||p.deactivated)continue;
    const row={id,first:p.first_name,last:p.last_name};
    if(pending.includes(id)){
     try{
      const data=await vk(service,'storage.get',{user_id:id,keys:'vl67_staff'},request);
      const value=data.find(x=>x.key==='vl67_staff')?.value;
      if(/^\d{13}\.[0-9a-f]{64}$/.test(value))row.stamp=digest('staff:'+id+':'+value);
     }catch{continue;}
    }
    rows.push(row);
   }
  }
  await relay({action:'verified',rows});
 }catch{/* First pass publishes the proof. A failed relay never blocks new leads. */}
 return {day,checks:[digest(proof),digest(auth(service,day+1))]};
}

// In memory only. The VK client asks via a per-account nonce when HTTPS to
// the gate fails. We never write a login token, employee list or reply to Git.
export async function exchangeVK(service,seen,request=fetch,clock=Date.now){
 const relay=async body=>{
  const proof=auth(service,Math.floor(clock()/86400000));
  const r=await request(gate,{method:'POST',headers:{authorization:'Bearer '+proof,'content-type':'application/json'},
   body:JSON.stringify(body),redirect:'error',signal:AbortSignal.timeout(9000)});
  if(!r.ok)throw Error('gate');
  return r.json();
 };
 const {people}=await relay({action:'vkMembers'});
 const ids=[...new Set(people.filter(valid))].slice(0,30);
 for(const id of seen.keys())if(!ids.includes(id))seen.delete(id);
 let sent=0,failed=0;
 for(const id of ids){
  try{
   const rows=await vk(service,'storage.get',{user_id:id,keys:'vl73_request,vl67_staff'},request,1);
   const get=k=>rows.find(r=>r.key===k)?.value;
   const challenge=get('vl73_request'),marker=get('vl67_staff');
   if(!/^\d{13}\.[a-f0-9]{32}$/.test(challenge)||seen.get(id)===challenge||!/^\d{13}\.[a-f0-9]{64}$/.test(marker))continue;
   const age=clock()-Number(challenge.slice(0,13)),old=clock()-Number(marker.slice(0,13));
   if(age>28000||age< -120000||old>30*86400000||old< -120000)continue;
   const {value}=await relay({action:'vkReply',id,challenge,stamp:digest('staff:'+id+':'+marker)});
   if(typeof value!=='string'||value.length>900||!/^[-A-Za-z0-9+/=]+\.[A-Za-z0-9+/=]+$/.test(value))throw Error();
   const ok=await vk(service,'storage.set',{user_id:id,key:'vl73_reply',value},request);
   if(ok!==1)throw Error();
   sent++;seen.set(id,challenge);
  }catch{failed++;}
 }
 return {sent,failed};
}
export function runVKExchange(service){
 let timer,stopped=false,started=false,nextCheck=0;
 const seen=new Map();
 async function run(){
  let pause=6500;
  try{
   const {sent,failed}=await exchangeVK(service,seen);
   if(!started||sent||failed)console.log(failed?'VK sign-in relay: incomplete':sent?'VK sign-in relay: reply delivered':'VK sign-in relay: available');
   started=true;
   // Pending activations should not have to wait for a complete ID scan.
   if(Date.now()>=nextCheck){
    nextCheck=Date.now()+60000;
    void verifyTeam(service,Date.now()).catch(()=>{});
   }
  }catch{
   if(started)console.log('VK sign-in relay unavailable');
   started=false;pause=15000;
  }
  if(!stopped)timer=setTimeout(run,pause);
 }
 void run();
 return ()=>{stopped=true;clearTimeout(timer);};
}
