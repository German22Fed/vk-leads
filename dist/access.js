import {getBridge} from './vk-start.js?v=11.57';
import {isManager} from './team-sync.js?v=11.64.2';
import {launchParams} from './team-recorder.js?v=11.59';
const api='https://grm-leads-access.germanfed22.chatgpt.site';
const launch=launchParams(location),owner=isManager(launch?.get('vk_user_id'));
const $=id=>document.getElementById(id);
const input=$('inviteCode'),button=$('gateSubmit'),note=$('gateNote');
let token='',lastOK=0,checking=false,loaded=false;
const desktop=location.protocol==='vkleads:';
const team=()=>desktop?Promise.resolve():import('./team-ui.js?v=11.69');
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
let preferStorage=false,enrolling=false;
let waiting=false,attemptTimer,storageProof='',started=0;
function waitingScreen(){
 waiting=true;
 if(!started)started=Date.now();
 if(!owner){
  input.value='';input.hidden=true;input.required=false;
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
 waiting=false;started=0;storageProof='';enrolling=false;preferStorage=false;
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
 const media=desktop?'application/json':'text/plain;charset=UTF-8';
 const r=await fetch(api+route,{method:'POST',body:JSON.stringify(body),headers:{'content-type':media},credentials:'omit',referrerPolicy:'no-referrer',redirect:'error',signal});
 if(route!=='/login'&&(r.status===401||r.status===403))lock();
 return r;
}
// Bound both the connection and response body on WebViews without AbortSignal.timeout.
async function request(route,body,ms){
 const ctrl=typeof AbortController==='function'?new AbortController():null;
 let timer;
 const task=async()=>{
  const response=await post(route,body,ctrl?.signal);
  let result;
  try{result=await response.json();}catch{}
  const status=response.ok&&route==='/login'&&!desktop?result?.loginStatus:response.status;
  if(!result||!Number.isInteger(status)||status<200||status>599||
    (route==='/login'&&status===200&&!/^[a-f0-9]{64}$/.test(result.token))){
   throw Object.assign(Error(),{notice:'Сервер вернул неожиданный ответ (HTTP '+response.status+'). Обновите приложение в VK.'});
  }
  return {r:{status,ok:status===200},result};
 };
 if(!ctrl)return task();
 try{
  return await Promise.race([task(),new Promise((_,reject)=>{
   timer=setTimeout(()=>{reject(Object.assign(Error(),{notice:'Сервер входа не ответил вовремя.'}));ctrl.abort();},ms);
  })]);
 }finally{clearTimeout(timer);}
}
async function submit(body){
 for(let attempt=1;attempt<=3;attempt++){
  try{
   const out=await request('/login',body,12000);
   if(out.r.status<500||attempt===3)return out;
  }catch(e){
   if(attempt===3)throw e;
  }
  note.textContent='Восстанавливаем связь… Попытка '+(attempt+1)+' из 3';
  await new Promise(resolve=>setTimeout(resolve,attempt*850));
 }
}
async function recheck(){
 if(!token||checking||document.hidden)return;
 checking=true;
 try{
  const {r,result}=await request('/check',{token},10000);
  if(!r.ok||!result.ok)throw Error();
  lastOK=Date.now();
  if(token&&loaded)document.body.classList.remove('locked');
 }catch{if(Date.now()-lastOK>65000)lock();}
 finally{checking=false;}
}
async function login(code){
 button.disabled=true;if(!waiting)note.textContent='Проверяем доступ…';
 try{
  code=code.normalize('NFKC').replace(/[\s\u200b-\u200f\u2010-\u2015\u2212\ufeff-]/g,'');
  if(code&&!/^[a-f0-9]{20}$/i.test(code)){
   note.textContent='Проверьте код. Нужно 5 групп по 4 символа, цифры и латинские буквы A–F.';return;
  }
  if(code)enrolling=true;
  const data=launch?{launch:launch.toString(),code}:{local:true,device:device(),code};
  if(note.style)note.style.color='';
  // Once the server requests VK Storage, avoid a second trip on each poll.
  let {r,result}=preferStorage?{r:{status:409}}:await submit(data);
  if(r.status===409&&launch&&!desktop){
   preferStorage=!owner;
   if(!storageProof){
    note.textContent=owner?'Открываем рабочее пространство…':'Проверяем приглашение…';
    try{storageProof=await requestAccount(owner||!!code);}
    catch{stopWaiting();note.textContent='Хранилище VK временно недоступно. Откройте приложение внутри VK и повторите вход.';return;}
   }
   if(!storageProof){note.textContent='';return;}
   const attempt=owner?{launch:data.launch,storageProof}:{...data,staffProof:storageProof};
   ({r,result}=await submit(attempt));
   if(r.status===409){preferStorage=false;({r,result}=await submit(data));}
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
   const {r:response,result:out}=await request(route,{...body,token},16000);
   if(!response.ok)throw Object.assign(Error('request'),{notice:out.error});
   return out;
  };
  window.leadsAccess={managerId,firstName:result.firstName,membership:result.membership,
   board:managerId?body=>invoke('/team',body):null,
   activity:result.staff?body=>invoke('/activity',body):null,
   prefix:result.staff||launch?.get('vk_user_id')==='200001135035'?'staff.'+launch.get('vk_user_id')+'.':'',url:api+'/feed',cache:null,fallbackUrls:[],timeoutMs:24000,fetchImpl:(_,opts)=>post('/feed',{token},opts?.signal)};
  await team();
  await window.leadsAccess.profileReady;
  if(result.staff&&enrolling&&$('shareStats').checked)window.dispatchEvent(new Event('leads-enrolled'));
  await import('./app.js?v=11.69');
  loaded=true;document.body.classList.remove('locked');
  window.addEventListener('pagehide',()=>{document.body.classList.add('locked');document.querySelectorAll('dialog[open]').forEach(d=>d.close());});
  window.addEventListener('pageshow',recheck);
  document.addEventListener('visibilitychange',()=>{if(!document.hidden){if(Date.now()-lastOK>65000)document.body.classList.add('locked');void recheck();}});
  setInterval(recheck,30000);
 }catch(e){
  if(token){note.textContent='Не удалось загрузить приложение. Обновите страницу.';button.onclick=()=>location.reload();return;}
  const reason=e?.notice||'Телефон не смог подключиться к серверу входа.';
  note.textContent=reason+' Попробуйте другую сеть и нажмите «'+(waiting?'Проверить сейчас':owner?'Повторить вход':'Войти')+'». Версия 11.69';
 }
 finally{button.disabled=false;}
}
$('accessForm').onsubmit=e=>{e.preventDefault();if(!button.disabled&&!loaded)void login(input.value.trim());};
void login('');