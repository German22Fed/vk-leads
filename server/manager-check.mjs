import {provision} from './team-verify.mjs';
import {createHash,randomBytes} from 'node:crypto';

// VK app storage is scoped to the logged-in user. Query only our login key.
// The repository gets rotating commitments, never storage values or VK credentials.
export async function managerCheck(service,request=fetch,now=Date.now(),prepare=false){
 const checks=[];
 for(const user_id of ['577137197','200001135035']){
  if(checks.length)await new Promise(r=>setTimeout(r,450));
  try{
   const res=await request('https://api.vk.com/method/storage.get',{method:'POST',
    redirect:'error',signal:AbortSignal.timeout(6000),
    body:new URLSearchParams({v:'5.199',user_id,keys:'vl66_login',access_token:service})});
   const data=await res.json();
   if(!res.ok||!Array.isArray(data.response)){
    checks.push({error:Number(data.error?.error_code)||-1});continue;
   }
   let key=data.response.find(x=>x.key==='vl66_login')?.value;
   if(prepare&&(!key||Number(key.slice(0,13))<now-28*86400000)){
    try{key=await provision(service,user_id,request,now)||key;}catch{/* Bridge creates a missing marker on first open. */}
   }
   const value=/^\d{13}\.[0-9a-f]{64}$/.test(key)?key:randomBytes(32).toString('hex');
   checks.push({digest:createHash('sha256').update('vl66:'+now+':'+user_id+':'+value).digest('base64')});
  }catch{checks.push({error:-1});}
 }
 return {at:now,checks};
}