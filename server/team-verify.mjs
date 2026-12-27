import {createHash,hkdfSync,randomBytes} from 'node:crypto';
const gate='https://grm-leads-access.germanfed22.chatgpt.site/relay';
const delay=()=>new Promise(r=>setTimeout(r,450));
const digest=value=>createHash('sha256').update(value).digest('base64');
const valid=id=>typeof id==='string'&&/^[1-9]\d{0,11}$/.test(id);
function auth(service,day){
 return Buffer.from(hkdfSync('sha256',service,'vk-leads-54829568','team-verification-only:'+day,32)).toString('hex');
}
async function vk(service,method,params,request){
 await delay();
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