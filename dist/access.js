import {getBridge} from './vk-start.js?v=11.57';
import {isManager} from './team-sync.js?v=11.64.2';
import {launchParams} from './team-recorder.js?v=11.79';
const api='https://grm-leads-access.germanfed22.chatgpt.site';
const launch=launchParams(location),owner=isManager(launch?.get('vk_user_id'));
const $=id=>document.getElementById(id);
const input=$('inviteCode'),button=$('gateSubmit'),note=$('gateNote');
let token='',lastOK=0,checking=false,loaded=false;
const desktop=location.protocol==='vkleads:';
const team=()=>desktop?Promise.resolve():import('./team-ui.js?v=11.82');
const staff=!!launch&&!owner&&!desktop;
const pasteButton=$('pasteInvite'),pasteHint=$('pasteHint');
function codeFields(show){
 $('inviteFields').hidden=!show;
 input.hidden=!show;input.required=show;
 $('shareLabel').hidden=!show||!staff;
 $('accessInfo').hidden=!show;
 $('gateInfo').hidden=!show;
 if(!show)pasteHint.textContent='';
}
function askForCode(){
 codeFields(true);
 if(staff){
  $('gateHint').textContent='Введите код один раз. В дальнейшем вход с этой страницы VK будет автоматическим. Руководители увидят ваши имя, фамилию и VK ID.';
  $('gateInfo').textContent='Код действует 24 часа до первого входа.';
 }
 button.textContent='Войти';
}
// VK, Telegram and mobile keyboards can insert typographic separators.
function parseInvite(value){
 const text=String(value||'').slice(0,4096).normalize('NFKC').toUpperCase()
  .replace(/[\u00ad\u200b-\u200f\u202a-\u202e\u2060-\u2069\ufeff]/g,'')
  .replace(/[АВСЕ]/g,c=>({'А':'A','В':'B','С':'C','Е':'E'})[c]);
 const compact=text.replace(/[\s\u2010-\u2015\u2212-]/g,'');
 if(/^[A-F0-9]{20}$/.test(compact))return compact;
 const found=text.match(/(?:^|[^A-Z0-9])(?:[A-F0-9]{4}[\s\u2010-\u2015\u2212-]*){4}[A-F0-9]{4}(?![A-Z0-9])/g);
 if(found?.length!==1)return '';
 return found[0].replace(/[^A-F0-9]/g,'');
}
function insertInvite(text){
 const raw=parseInvite(text);
 if(!raw){pasteHint.textContent='Скопируйте один код целиком — 5 групп по 4 символа.';return false;}
 input.value=raw.match(/.{4}/g).join('-');
 pasteHint.textContent='Код вставлен. Нажмите «Войти».';
 note.textContent='';
 return true;
}
input.onpaste=e=>{
 const text=e.clipboardData?.getData('text/plain');
 if(text&&insertInvite(text))e.preventDefault();
};
input.oninput=e=>{
 if(e.isComposing)return;
 pasteHint.textContent='';
 if(e.inputType==='insertFromPaste'||input.value.length>24)insertInvite(input.value);
};
pasteButton.onclick=async()=>{
 if(input.hidden||pasteButton.disabled)return;
 const before=input.value;
 pasteButton.disabled=true;
 try{
  const value=await navigator.clipboard.readText();
  if(input.hidden||button.disabled||input.value!==before)return;
  if(value){insertInvite(value);return;}
 }catch{/* Embedded VK browsers may allow native Paste only. */}
 finally{pasteButton.disabled=false;}
 if(input.hidden||button.disabled)return;
 input.focus();input.select();
 pasteHint.textContent='Зажмите поле «Код доступа» и выберите «Вставить» в меню телефона. На компьютере нажмите Ctrl+V или ⌘V.';
};
codeFields(!launch);
if(staff){
 $('gateTitle').textContent='Вход в команду';
 $('gateHint').textContent='Входим с вашей страницы VK. Если вы уже в команде, код не потребуется.';
 button.textContent='Повторить вход';
}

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
  input.value='';codeFields(false);
 }
 $('gateHint').textContent=owner?'Входим с вашей страницы VK. Код не требуется.':enrolling?'Привязываем приглашение к вашей странице VK.':'Восстанавливаем доступ через VK. Рабочие отчёты передаются руководителям автоматически.';
 $('gateInfo').hidden=false;
 $('gateInfo').textContent='Проверка может занять несколько минут и продолжится автоматически.';
 button.textContent='Проверить сейчас';
 note.textContent='Ожидаем подтверждения VK · '+Math.floor((Date.now()-started)/1000)+' с';
 if(note.style)note.style.color='#3933a0';
 if(!attemptTimer){
  const again=()=>{
   if(!waiting||document.hidden||token||button.disabled)return;
   if(Date.now()-started>15*60000){
    stopWaiting();note.textContent='VK пока не подтвердил страницу. Попробуйте ещё раз.';return;
   }
   void login(input.hidden?'':input.value.trim());
  };
  window.addEventListener('pageshow',again);
  document.addEventListener('visibilitychange',again);
  attemptTimer=setInterval(again,25000);
 }
}
function stopWaiting(){
 waiting=false;started=0;storageProof='';enrolling=false;preferStorage=false;
 if(staff&&!input.hidden)askForCode();
 button.textContent=input.hidden?'Повторить вход':'Войти';
}

async function requestAccount(create=true){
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
  if(age>=-120000&&age<29*86400000)return current;
 }
 if(!create)return '';
 // Only the server can authorize an existing member after VK verifies this new value.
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
 if(accessViaVK)closeVK();
 token='';document.body.classList.add('locked');
 document.querySelectorAll('dialog[open]').forEach(d=>d.close());
 location.reload();
}
// Both transports use the same gate, without browser cookies or persistent tokens.
// Never replay a team mutation or an explicit server denial.
let preferXHR=false;
function mobilePost(url,data,signal){
 return new Promise((resolve,reject)=>{
  const xhr=new XMLHttpRequest();
  const fail=()=>reject(TypeError('network'));
  const cancel=()=>{xhr.abort();reject(Error('aborted'));};
  xhr.open('POST',url,true);
  xhr.withCredentials=false;
  xhr.timeout=24000;
  xhr.responseType='arraybuffer';
  xhr.setRequestHeader('Content-Type','text/plain;charset=UTF-8');
  xhr.onload=()=>{
   if(!xhr.status||xhr.responseURL!==url){fail();return;}
   try{
    resolve(new Response(xhr.status===204?null:xhr.response,{status:xhr.status,
     headers:{'content-type':xhr.getResponseHeader('content-type')||'application/json'}}));
   }catch{fail();}
  };
  xhr.onerror=xhr.ontimeout=xhr.onabort=fail;
  xhr.onloadend=()=>signal?.removeEventListener('abort',cancel);
  if(signal?.aborted){cancel();return;}
  signal?.addEventListener('abort',cancel,{once:true});
  try{xhr.send(data);}catch{xhr.onloadend();fail();}
 });
}
async function post(route,body,signal){
 const media=desktop?'application/json':'text/plain;charset=UTF-8';
 const data=JSON.stringify(body),url=api+route;
 const normal=()=>fetch(url,{method:'POST',body:data,keepalive:route==='/activity',headers:{'content-type':media},credentials:'omit',referrerPolicy:'no-referrer',redirect:'error',signal});
 const alternate=()=>mobilePost(url,data,signal);
 const canSwitch=!!launch&&!desktop&&typeof XMLHttpRequest==='function'&&typeof Response==='function'&&
  (route==='/check'||route==='/feed'||route==='/activity'||(route==='/login'&&!body.code));
 const firstXHR=canSwitch&&preferXHR;
 let r;
 try{r=await (firstXHR?alternate:normal)();}
 catch(error){
  if(!canSwitch||signal?.aborted||error?.name==='AbortError')throw error;
  r=await (firstXHR?normal:alternate)();
  preferXHR=!firstXHR;
 }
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
   timer=setTimeout(()=>{reject(Object.assign(Error(),{timeout:true,notice:'Сервер входа не ответил вовремя.'}));ctrl.abort();},ms);
  })]);
 }finally{clearTimeout(timer);}
}
async function submit(body){
 for(let attempt=1;attempt<=3;attempt++){
  try{
   const out=await request('/login',body,12000);
   if(out.r.status<500)return out;
   if(attempt===3){
    if(launch&&!desktop&&!body.code&&!waiting){
     const alternate=await tryVK(body);
     if(alternate)return alternate;
     throw Object.assign(Error(),{unavailable:true,notice:'Сервис входа временно недоступен.'});
    }
    return out;
   }
  }catch(e){
   if(e?.timeout||e?.notice===undefined){
    const alternate=await tryVK(body);
    if(alternate)return alternate;
    preferXHR=!preferXHR;
    if(attempt===3||window.navigator?.onLine===false)throw Object.assign(Error(),{network:true});
   }
   if(attempt===3)throw e;
  }
  note.textContent='Восстанавливаем связь… Попытка '+(attempt+1)+' из 3';
  await new Promise(resolve=>setTimeout(resolve,attempt*850));
 }
}
let accessViaVK=null,expireTimer,renewTimer,rescueTried=false;
function closeVK(){
 accessViaVK?.close();accessViaVK=null;
 clearTimeout(expireTimer);clearTimeout(renewTimer);
 const banner=$('vkRoute');if(banner)banner.hidden=true;
}
function watchVK(session){
 if(session!==accessViaVK)return;
 clearTimeout(expireTimer);
 const expire=()=>{
  if(session!==accessViaVK)return;
  if(session.remaining()<=0)lock();
  else expireTimer=setTimeout(expire,session.remaining()+1);
 };
 expire();
 if(session!==accessViaVK)return;
 renewTimer=setTimeout(async()=>{
  if(session!==accessViaVK)return;
  try{
   await session.renew();
   if(session!==accessViaVK)return;
   lastOK=Date.now();watchVK(session);
  }catch{if(session===accessViaVK&&session.remaining()<=0)lock();}
 },Math.min(2200,Math.max(0,session.remaining()-15000)));
}
async function tryVK(body){
 if(!staff||body.code||token||waiting||enrolling||rescueTried||!input.hidden||window.navigator?.onLine===false)return;
 rescueTried=true;
 const id=launch.get('vk_user_id'),age=Date.now()-Number(launch.get('vk_ts'))*1000;
 if(!Number.isFinite(age)||age< -120000||age>43200000)return;
 try{
  const proof=body.staffProof||storageProof||await requestAccount(false);
  if(!proof)return;
  storageProof=proof;
  note.textContent='Проверяем доступ через VK. Оставьте приложение открытым до 30 секунд.';
  const {openVK}=await import('./vk-recovery.js?v=11.73');
  const session=await openVK(await getBridge(),id,proof);
  if(session.remaining()<=0){session.close();return;}
  return {r:{ok:true,status:200},result:{staff:true,membership:session.membership},session};
 }catch{return;}
}
async function reconnect(session){
 const payload={launch:launch.toString()};
 let response=await request('/login',payload,5000);
 if(response.r.status===409&&session===accessViaVK){
  const staffProof=await requestAccount(false);
  if(!staffProof)return;
  response=await request('/login',{...payload,staffProof},5000);
 }
 if(session!==accessViaVK)return;
 const {r,result}=response;
 if(r.status>=500||r.status===429||r.status===425)return;
 if(!r.ok||result.staff!==true||result.managerId!=null||result.membership!==session.membership)return lock();
 token=result.token;lastOK=Date.now();closeVK();window.dispatchEvent(new Event('leads-reconnected'));
 if(loaded)document.body.classList.remove('locked');
}
async function recheck(){
 if(accessViaVK){
  if(accessViaVK.remaining()<=0)return lock();
  if(loaded)document.body.classList.remove('locked');
  if(checking||document.hidden)return;
  checking=true;
  try{await reconnect(accessViaVK);}catch{}finally{checking=false;}
  return;
 }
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
// Retry only an interrupted automatic login. Never post an invitation on a timer.
let retryTimer,recovering=false,retries=0;
function recover(){
 if(!recovering||button.disabled||document.hidden||token||loaded||waiting||!input.hidden||window.navigator?.onLine===false)return;
 void login('');
}
function waitForNetwork(){
 recovering=true;
 if(window.navigator?.onLine!==false){
  retryTimer=setTimeout(recover,[12000,25000,60000][Math.min(2,retries++)]);
 }
}
if(launch&&!desktop){
 window.addEventListener('online',recover);
 window.addEventListener('pageshow',recover);
 document.addEventListener('visibilitychange',recover);
}
async function login(code){
 rescueTried=false;
 if(retryTimer!==undefined){clearTimeout(retryTimer);retryTimer=undefined;}
 recovering=false;
 button.disabled=true;if(!waiting)note.textContent='Проверяем доступ…';
 try{
  const provided=!!code;
  code=parseInvite(code);
  if(provided&&!code){
   note.textContent='Проверьте код. Нужно 5 групп по 4 символа, цифры и латинские буквы A–F.';return;
  }
  if(code)enrolling=true;
  const data=launch?{launch:launch.toString(),code}:{local:true,device:device(),code};
  if(note.style)note.style.color='';
  // Once the server requests VK Storage, avoid a second trip on each poll.
  let {r,result,session}=preferStorage?{r:{status:409}}:await submit(data);
  if(r.status===409&&launch&&!desktop){
   preferStorage=!owner;
   if(!storageProof){
    note.textContent=owner?'Открываем рабочее пространство…':'Проверяем приглашение…';
    try{storageProof=await requestAccount();}
    catch{stopWaiting();note.textContent='Хранилище VK временно недоступно. Откройте приложение внутри VK и повторите вход.';return;}
   }
   const attempt=owner?{launch:data.launch,storageProof}:{...data,staffProof:storageProof};
   ({r,result,session}=await submit(attempt));
   if(r.status===409){preferStorage=false;({r,result,session}=await submit(data));}
   if(r.status===425){waitingScreen();return;}
   if(!r.ok&&r.status<500){
    if(r.status===401&&!code){waiting=false;started=0;enrolling=false;}
    else stopWaiting();
   }
  }
  if(!r.ok){
   if(staff&&r.status===401&&!code){askForCode();note.textContent='';return;}
   if(staff&&code)askForCode();
   note.textContent=r.status===401&&!code?'':result.error||'Вход отклонён.';return;
  }

  if(!session&&!/^[a-f0-9]{64}$/.test(result.token))throw Error();
  const managerId=result.managerId;
  if(launch&&(owner?(result.staff!==false||managerId!==launch.get('vk_user_id')):result.staff!==true||managerId!=null)){
   note.textContent='Сервер не подтвердил роль для этой страницы. Заново откройте приложение в VK.';return;
  }
  storageProof='';started=0;waiting=false;if(attemptTimer)clearInterval(attemptTimer);
  token=result.token||'';lastOK=Date.now();input.value='';codeFields(false);
  if(session){
   accessViaVK=session;
   $('vkRoute').hidden=false;
   watchVK(session);
   if(!accessViaVK)return;
  }
  $('gateHint').textContent=result.staff?'Вход в команду. Рабочие отчёты передаются руководителям автоматически.':'Доступ подтверждён. Загружаем ленту…';
  const invoke=async(route,body)=>{
   if(!token)throw Error('offline');
   const {r:response,result:out}=await request(route,{...body,token},16000);
   if(!response.ok)throw Object.assign(Error('request'),{notice:out.error});
   return out;
  };
  window.leadsAccess={managerId,firstName:result.firstName,membership:result.membership,
   board:managerId?body=>invoke('/team',body):null,
   activity:result.staff?body=>invoke('/activity',{...body,review:true}):null,
   prefix:result.staff||launch?.get('vk_user_id')==='200001135035'?'staff.'+launch.get('vk_user_id')+'.':'',url:api+'/feed',cache:null,fallbackUrls:[],timeoutMs:24000,fetchImpl:(_,opts)=>accessViaVK?accessViaVK.feed():post('/feed',{token},opts?.signal)};
  await team();
  await window.leadsAccess.profileReady;
  if(result.staff&&enrolling)window.dispatchEvent?.(new Event('leads-enrolled'));
  await import('./app.js?v=11.83');
  if(!token&&(!accessViaVK||accessViaVK.remaining()<=0))return lock();
  loaded=true;document.body.classList.remove('locked');
  window.addEventListener('pagehide',()=>{document.body.classList.add('locked');document.querySelectorAll('dialog[open]').forEach(d=>d.close());});
  window.addEventListener('pageshow',recheck);
  window.addEventListener('online',recheck);
  document.addEventListener('visibilitychange',()=>{if(!document.hidden){if(Date.now()-lastOK>65000)document.body.classList.add('locked');void recheck();}});
  setInterval(recheck,30000);
 }catch(e){
  if(token||accessViaVK){note.textContent='Не удалось загрузить приложение. Обновите страницу.';button.onclick=()=>location.reload();return;}
  if(launch&&!desktop&&!code&&!waiting&&input.hidden&&(e?.network||e?.unavailable)){
   waitForNetwork();
   $('gateHint').textContent='Если вы уже входили с этой страницы VK, повторно вводить код не нужно.';
   note.textContent=(e.notice|| (window.navigator?.onLine===false?'Нет соединения с интернетом.':'Сервер входа недоступен. Попробуйте переключиться между Wi-Fi и мобильным интернетом.'))+
    ' После восстановления сети или возврата в VK вход повторится автоматически. Версия 11.83';
   return;
  }
  const reason=e?.notice||(e?.network?'Не удалось связаться с сервером входа.':'Не удалось завершить вход в VK.');
  note.textContent=reason+' Попробуйте другую сеть и нажмите «'+(waiting?'Проверить сейчас':input.hidden?'Повторить вход':'Войти')+'». Версия 11.83';
 }
 finally{button.disabled=false;}
}
$('accessForm').onsubmit=e=>{e.preventDefault();if(!button.disabled&&!loaded){retries=0;void login(input.hidden?'':input.value.trim());}};
void login('');