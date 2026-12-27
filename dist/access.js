import {getBridge} from './vk-start.js?v=11.57';
import {isManager} from './team-sync.js?v=11.64.2';
import {launchParams} from './team-recorder.js?v=11.59';
const api='https://grm-leads-access.germanfed22.chatgpt.site';
const launch=launchParams(location),owner=isManager(launch?.get('vk_user_id'));
const $=id=>document.getElementById(id);
const input=$('inviteCode'),button=$('gateSubmit'),note=$('gateNote');
let token='',lastOK=0,checking=false,loaded=false;
const desktop=location.protocol==='vkleads:';
const team=()=>desktop?Promise.resolve():import('./team-ui.js?v=11.65');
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
let needsSetup=false,attemptTimer,storageProof='',started=0;
function setupScreen(message){
 const panel=$('openPanel');
 $('gateTitle').textContent='Вход руководителя';
 $('gateHint').textContent='VK ID '+launch.get('vk_user_id')+' · Код сотрудника не нужен. При подтверждении приложение сохранит случайную метку в хранилище VK. Сборщик сверит её с вашей страницей.';
 $('gateInfo').hidden=false;
 $('gateInfo').textContent='Первая проверка может занять несколько минут. Для мгновенного входа и приглашения сотрудников настройте подпись запуска в закрытой панели.';
 panel.hidden=false;panel.textContent='Настроить вход по подписи';
 button.textContent='Подтвердить VK ID';
 if(!needsSetup||message&&!started)note.textContent=message;
 if(!needsSetup){
  needsSetup=true;
  const again=()=>{
   if(!needsSetup||document.hidden||token||button.disabled)return;
   if(started&&Date.now()-started>15*60000){
    storageProof='';started=0;button.textContent='Повторить проверку';
    note.textContent='Сборщик не подтвердил вход за 15 минут. Проверьте ключи приложения 54829568 в настройках.';return;
   }
   void login('');
  };
  window.addEventListener('pageshow',again);
  document.addEventListener('visibilitychange',again);
  attemptTimer=setInterval(()=>{if(started)again();},25000);
 }
}
async function requestAccount(create){
 const bridge=await getBridge();
 const send=async(method,params)=>{
  let timeout;
  try{return await Promise.race([bridge.send(method,params),new Promise((_,reject)=>{timeout=setTimeout(()=>reject(Error()),12000);})]);}
  finally{clearTimeout(timeout);}
 };
 const key='vl66_login';
 const res=await send('VKWebAppStorageGet',{keys:[key]});
 const current=res?.keys?.find(row=>row.key===key)?.value;
 const now=Date.now();
 if(typeof current==='string'&&/^\d{13}\.[0-9a-f]{64}$/.test(current)){
  const age=now-Number(current.slice(0,13));
  if(age>=0&&age<11*3600000)return current;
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
async function login(code,confirmAccount=false){
 button.disabled=true;if(!needsSetup)note.textContent='Проверяем доступ…';
 try{
  const data=launch?{launch:launch.toString(),code}:{local:true,device:device(),code};
  // A saved signing key takes precedence, including after returning from setup.
  const submit=async body=>{
   const r=await post('/login',body,AbortSignal.timeout(16000));
   return {r,result:await r.json()};
  };
  if(note.style)note.style.color='';
  if(confirmAccount)note.textContent='Проверяем подпись запуска…';
  let {r,result}=await submit(data);
  if(r.status===409&&owner&&!desktop){
   if(!needsSetup&&!confirmAccount&&!storageProof){
    note.textContent='Проверяем ранее подтверждённый вход…';
    try{storageProof=await requestAccount(false);}
    catch{/* No saved VK session. Offer the interactive check. */}
    if(storageProof){started=Date.now();setupScreen('');}
   }
   if(confirmAccount&&!storageProof){
    note.textContent='Запрашиваем хранилище VK…';
    try{storageProof=await requestAccount(true);started=Date.now();}
    catch{note.textContent='Не удалось открыть хранилище VK. Повторите вход внутри VK или настройте подпись.';return;}
   }
   if(!storageProof){
    setupScreen(result.pendingKey?'Сохранённый ключ не подтвердил подпись запуска. Попробуйте вход через хранилище VK.':'');return;
   }
   ({r,result}=await submit({...data,storageProof}));
   if(r.status===425){
    if(note.style)note.style.color='#3933a0';
    button.textContent='Проверить сейчас';
    note.textContent=result.error+' Проверяем автоматически каждые 25 секунд. Прошло '+Math.floor((Date.now()-started)/1000)+' с.';
    return;
   }
   if(!r.ok){
    started=0;storageProof='';button.textContent='Повторить проверку';
    if(r.status===409)return await login('');
   }
  }
  if(!r.ok){
   if(r.status===409&&launch){note.textContent='Попросите руководителя подключить вход в закрытой панели.';return;}
   note.textContent=r.status===401?'':result.error||'Вход отклонён.';return;
  }
  if(!/^[a-f0-9]{64}$/.test(result.token))throw Error();
  const managerId=result.managerId;
  if(launch&&(owner?(result.staff!==false||managerId!==launch.get('vk_user_id')):result.staff!==true)){
   note.textContent='Сервер не подтвердил роль для этой страницы. Заново откройте приложение в VK.';return;
  }
  storageProof='';started=0;needsSetup=false;if(attemptTimer)clearInterval(attemptTimer);
  token=result.token;lastOK=Date.now();input.value='';
  window.leadsAccess={managerId,prefix:result.staff||launch?.get('vk_user_id')==='200001135035'?'staff.'+launch.get('vk_user_id')+'.':'',url:api+'/feed',cache:null,fallbackUrls:[],timeoutMs:24000,fetchImpl:(_,opts)=>post('/feed',{token},opts?.signal)};
  await team();
  if(result.staff&&code&&$('shareStats').checked)window.dispatchEvent(new Event('leads-enrolled'));
  await import('./app.js?v=11.64.1');
  loaded=true;document.body.classList.remove('locked');
  window.addEventListener('pagehide',()=>{document.body.classList.add('locked');document.querySelectorAll('dialog[open]').forEach(d=>d.close());});
  window.addEventListener('pageshow',recheck);
  document.addEventListener('visibilitychange',()=>{if(!document.hidden){if(Date.now()-lastOK>65000)document.body.classList.add('locked');void recheck();}});
  setInterval(recheck,30000);
 }catch{note.textContent=token?'Не удалось загрузить приложение. Обновите страницу.':'Нет связи с сервером входа. Попробуйте ещё раз.';if(token)button.onclick=()=>location.reload();}
 finally{button.disabled=false;}
}
$('accessForm').onsubmit=e=>{e.preventDefault();if(!button.disabled&&!loaded)void login(input.value.trim(),needsSetup&&owner);};
void login('');