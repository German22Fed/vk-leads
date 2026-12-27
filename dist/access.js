import {isManager} from './team-sync.js?v=11.64.2';
import {launchParams} from './team-recorder.js?v=11.59';
const api='https://grm-leads-access.germanfed22.chatgpt.site';
const launch=launchParams(location),owner=isManager(launch?.get('vk_user_id'));
const $=id=>document.getElementById(id);
const input=$('inviteCode'),button=$('gateSubmit'),note=$('gateNote');
let token='',lastOK=0,checking=false,loaded=false;
const desktop=location.protocol==='vkleads:';
const team=()=>desktop?Promise.resolve():import('./team-ui.js?v=11.64.2');
$('shareLabel').hidden=!launch||owner;
$('openPanel').hidden=desktop||!!launch&&!owner;
if(!launch){
 $('gateTitle').textContent='Вход руководителя';
 $('gateHint').textContent='На этом устройстве нужен отдельный код руководителя. Сотрудникам доступен вход в мини-приложении VK.';
 $('openMini').hidden=desktop;
 $('gateInfo').textContent='Код устройства можно создать в закрытой панели. Используйте личный компьютер.';
}else if(owner){
 $('ownerSetup').hidden=false;
 $('ownerSetup').onclick=async()=>{await team();$('teamOpen').click();};
 $('gateHint').textContent='Вход руководителя через VK. Если это первый запуск, подтвердите VK ID и подключите вход в закрытой панели.';
 input.required=false;input.hidden=true;$('accessForm').querySelector('label').hidden=true;
 $('gateInfo').textContent='Нажмите «Подтвердить VK ID руководителя» и включите синхронизацию или скачайте файл .vkl. В закрытой панели откройте статистику и нажмите «Подключить вход через VK». Затем повторите вход здесь.';
 button.textContent='Повторить вход';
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
 button.disabled=true;note.textContent='Проверяем доступ…';
 try{
  const data=launch?{launch:launch.toString(),code}:{local:true,device:device(),code};
  const r=await post('/login',data,AbortSignal.timeout(16000));
  const result=await r.json();
  if(!r.ok){note.textContent=r.status===401?'':result.error||'Вход отклонён.';return;}
  if(!/^[a-f0-9]{64}$/.test(result.token))throw Error();
  token=result.token;lastOK=Date.now();input.value='';
  window.leadsAccess={prefix:result.staff||launch?.get('vk_user_id')==='200001135035'?'staff.'+launch.get('vk_user_id')+'.':'',url:api+'/feed',cache:null,fallbackUrls:[],timeoutMs:24000,fetchImpl:(_,opts)=>post('/feed',{token},opts?.signal)};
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
$('accessForm').onsubmit=e=>{e.preventDefault();if(!button.disabled&&!loaded)void login(input.value.trim());};
void login('');