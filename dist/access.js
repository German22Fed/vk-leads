import {getBridge} from './vk-start.js?v=11.57';
import {isManager} from './team-sync.js?v=11.64.2';
import {launchParams} from './team-recorder.js?v=11.59';
const api='https://grm-leads-access.germanfed22.chatgpt.site';
const launch=launchParams(location),owner=isManager(launch?.get('vk_user_id'));
const $=id=>document.getElementById(id);
const input=$('inviteCode'),button=$('gateSubmit'),note=$('gateNote');
let token='',lastOK=0,checking=false,loaded=false;
const desktop=location.protocol==='vkleads:';
const team=()=>desktop?Promise.resolve():import('./team-ui.js?v=11.67');
$('shareLabel').hidden=!launch||owner;
$('openPanel').hidden=desktop||!!launch&&!owner;
if(!launch){
 $('gateTitle').textContent='Вход руководителя';
 $('gateHint').textContent='На этом устройстве нужен отдельный код руководителя. Сотрудникам доступен вход в мини-приложении VK.';
 $('openMini').hidden=desktop;
 $('gateInfo').textContent='Код устройства можно создать в закрытой панели. Используйте личный компьютер.';
}else if(owner){
 $('gateTitle').textContent='Вход руководителя';
 $('gateHint').textContent='Проверяем запуск через ВКонтакте.';
 input.required=false;input.hidden=true;$('accessForm').querySelector('label').hidden=true;
 $('gateInfo').hidden=true;$('accessInfo').hidden=true;$('openPanel').hidden=true;
 button.textContent='Повторить вход';
}
let waiting=false,attemptTimer,storageProof='',started=0;
function waitingScreen(){
 waiting=true;
 if(!started)started=Date.now();
 if(!owner){
  input.hidden=true;input.required=false;
  $('accessForm').querySelector('label').hidden=true;
 }
 $('gateHint').textContent=owner?'Входим с вашей страницы VK. Код не требуется.':'Привязываем приглашение к вашей странице VK.';
 $('gateInfo').hidden=false;
 $('gateInfo').textContent='Первый вход может занять несколько минут. Проверка продолжится автоматически.';
 button.textContent='Проверить сейчас';
 note.textContent='Ожидаем подтверждения VK · '+Math.floor((Date.now()-started)/1000)+' с';
 if(note.style)note.style.color='#3933a0';
 if(!attemptTimer){
  const again=()=>{
   if(!waiting||document.hidden||token||button.disabled)return;
   if(Date.now()-started>15*60000){
    stopWaiting();note.textContent='VK пока не подтвердил страницу. Попробуйте ещё раз.';return;
   }
   void login(input.value.trim());
  };
  window.addEventListener('pageshow',again);
  document.addEventListener('visibilitychange',again);
  attemptTimer=setInterval(again,25000);
 }
}
function stopWaiting(){
 waiting=false;started=0;storageProof='';
 if(!owner){
  input.hidden=false;input.required=true;
  $('accessForm').querySelector('label').hidden=false;
  $('gateHint').textContent='Введите код приглашения руководителя.';
  $('gateInfo').textContent='Код действует 24 часа до первого входа.';
 }
 button.textContent=owner?'Повторить вход':'Войти';
}

async function requestAccount(create){
 const bridge=await getBridge();
 const send=async(method,params)=>{
  let timeout;
  try{return await Promise.race([bridge.send(method,params),new Promise((_,reject)=>{timeout=setTimeout(()=>reject(Error()),12000);})]);}
  finally{clearTimeout(timeout);}
 };
 const key=owner?'vl66_login':'vl67_staff';
 const res=await send('VKWebAppStorageGet',{keys:[key]});
 const current=res?.keys?.find(row=>row.key===key)?.value;
 const now=Date.now();
 if(typeof current==='string'&&/^\d{13}\.[0-9a-f]{64}$/.test(current)){
  const age=now-Number(current.slice(0,13));
  if(age>=0&&age<29*86400000)return current;
 }
 if(!create)return '';
 const value=now+'.'+Array.from(crypto.getRandomValues(new Uint8Array(32)),v=>v.toString(16).padStart(2,'0')).join('');
 const saved=await send('VKWebAppStorageSet',{key,value});
 if(!saved?.result)throw Error();
 return value;
}

function device(){
 let d=localStorage.getItem('leads.device');
 if(!/^[a-f0-9]{64}$/.test(d)){
  d=Array.from(crypto.getRandomValues(new Uint8Array(32)),v=>v.toString(16).padStart(2,'0')).join('');
  localStorage.setItem('leads.device',d);
 }
 return d;
}
function lock(){
 token='';document.body.classList.add('locked');
 document.querySelectorAll('dialog[open]').forEach(d=>d.close());
 location.reload();
}
async function post(route,body,signal){
 const r=await fetch(api+route,{method:'POST',body:JSON.stringify(body),headers:{'content-type':'application/json'},cache:'no-store',credentials:'omit',referrerPolicy:'no-referrer',redirect:'error',signal});
 if(route!=='/login'&&(r.status===401||r.status===403))lock();
 return r;
}
async function recheck(){
 if(!token||checking||document.hidden)return;
 checking=true;
 try{
  const r=await post('/check',{token},AbortSignal.timeout(10000));
  if(!r.ok||!(await r.json()).ok)throw Error();
  lastOK=Date.now();
  if(token&&loaded)document.body.classList.remove('locked');
 }catch{if(Date.now()-lastOK>65000)lock();}
 finally{checking=false;}
}
async function login(code){
 button.disabled=true;if(!waiting)note.textContent='Проверяем доступ…';
 try{
  const data=launch?{launch:launch.toString(),code}:{local:true,device:device(),code};
  // A saved signing key takes precedence, including after returning from setup.
  const submit=async body=>{
   const r=await post('/login',body,AbortSignal.timeout(16000));
   return {r,result:await r.json()};
  };
  if(note.style)note.style.color='';
  let {r,result}=await submit(data);
  if(r.status===409&&launch&&!desktop){
   if(!storageProof){
    note.textContent=owner?'Открываем рабочее пространство…':'Проверяем приглашение…';
    try{storageProof=await requestAccount(owner||!!code);}
    catch{stopWaiting();note.textContent='Хранилище VK временно недоступно. Откройте приложение внутри VK и повторите вход.';return;}
   }
   if(!storageProof){note.textContent='';return;}
   const attempt=owner?{launch:data.launch,storageProof}:{...data,staffProof:storageProof};
   ({r,result}=await submit(attempt));
   if(r.status===409)({r,result}=await submit(data));
   if(r.status===425){waitingScreen();return;}
   if(!r.ok)stopWaiting();
  }
  if(!r.ok){
   note.textContent=r.status===401&&!code?'':result.error||'Вход отклонён.';return;
  }

  if(!/^[a-f0-9]{64}$/.test(result.token))throw Error();
  const managerId=result.managerId;
  if(launch&&(owner?(result.staff!==false||managerId!==launch.get('vk_user_id')):result.staff!==true)){
   note.textContent='Сервер не подтвердил роль для этой страницы. Заново откройте приложение в VK.';return;
  }
  storageProof='';started=0;waiting=false;if(attemptTimer)clearInterval(attemptTimer);
  token=result.token;lastOK=Date.now();input.value='';
  const invoke=async(route,body)=>{
   const response=await post(route,{...body,token},AbortSignal.timeout(16000));
   const out=await response.json();
   if(!response.ok)throw Object.assign(Error('request'),{notice:out.error});
   return out;
  };
  window.leadsAccess={managerId,membership:result.membership,
   board:managerId?body=>invoke('/team',body):null,
   activity:result.staff?body=>invoke('/activity',body):null,
   prefix:result.staff||launch?.get('vk_user_id')==='200001135035'?'staff.'+launch.get('vk_user_id')+'.':'',url:api+'/feed',cache:null,fallbackUrls:[],timeoutMs:24000,fetchImpl:(_,opts)=>post('/feed',{token},opts?.signal)};
  await team();
  if(result.staff&&code&&$('shareStats').checked)window.dispatchEvent(new Event('leads-enrolled'));
  await import('./app.js?v=11.67');
  loaded=true;document.body.classList.remove('locked');
  window.addEventListener('pagehide',()=>{document.body.classList.add('locked');document.querySelectorAll('dialog[open]').forEach(d=>d.close());});
  window.addEventListener('pageshow',recheck);
  document.addEventListener('visibilitychange',()=>{if(!document.hidden){if(Date.now()-lastOK>65000)document.body.classList.add('locked');void recheck();}});
  setInterval(recheck,30000);
 }catch{note.textContent=token?'Не удалось загрузить приложение. Обновите страницу.':'Нет связи с сервером входа. Попробуйте ещё раз.';if(token)button.onclick=()=>location.reload();}
 finally{button.disabled=false;}
}
$('accessForm').onsubmit=e=>{e.preventDefault();if(!button.disabled&&!loaded)void login(input.value.trim());};
void login('');