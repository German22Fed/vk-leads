import {openTeam,staffReports} from './crew.js?v=11.70';
import {recorder} from './team-recorder.js?v=11.59';
import {syncEngine,isManager} from './team-sync.js?v=11.64.2';
import {getBridge,launchReady} from './vk-start.js?v=11.57';
const dialog=document.getElementById('teamDialog');
const log=recorder(window);
const manager=log.signed&&isManager(log.account)&&window.leadsAccess?.managerId===log.account&&typeof window.leadsAccess.board==='function';
let state='';
// Resolve the current VK account only. The name on an invitation can be an internal label.
if(log.signed&&window.leadsAccess){
 const access=window.leadsAccess;
 access.sender={name:access.firstName||'',sex:0,manager};
 const loadProfile=async()=>{
  try{
   const bridge=await getBridge();
   const user=await bridge.send('VKWebAppGetUserInfo');
   if(String(user?.id)!==log.account||typeof user.first_name!=='string'||!user.first_name.trim())return;
   access.sender={name:user.first_name.trim(),sex:Number(user.sex)||0,manager};
   window.dispatchEvent(new Event('leads-profile'));
  }catch{/* Keep the verified first name or neutral wording. */}
 };
 access.profileReady=Promise.race([loadProfile(),new Promise(resolve=>setTimeout(resolve,1600))]);
}
async function storeVK(key,value){
 let task;
 window.dispatchEvent(new CustomEvent('team-store',{detail:{key,value,done:p=>{task=p;}}}));
 if(task)return task;
 const ready=await launchReady;
 if(ready.status!=='ready')throw Error('offline');
 const bridge=await getBridge();
 let timer;
 try{
  const result=await Promise.race([bridge.send('VKWebAppStorageSet',{key,value}),new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error('timeout')),10000);})]);
  if(!result?.result)throw Error('storage');
 }finally{clearTimeout(timer);}
}
function status(text){
 state=text;
 const row=dialog.querySelector('#syncState');
 if(row)row.textContent=state;
}
const sync=syncEngine(log,storeVK,status);
const report=staffReports(log,sync,window.leadsAccess,status);
window.addEventListener('leads-enrolled',()=>{if(log.signed&&!sync.enabled())sync.toggle(true);report(0);},{once:true});
function onVisible(){if(!document.hidden){log.visit();sync.schedule();report();}}
onVisible();status(sync.enabled()?'Синхронизация включена.':'Синхронизация выключена.');
document.addEventListener('visibilitychange',onVisible);
window.addEventListener('pageshow',onVisible);
window.addEventListener('online',()=>{sync.schedule(0);report(0);});
window.addEventListener('team-vk-ready',()=>sync.reconnect());
window.addEventListener('leads-clear',()=>{sync.stop();log.clear();report(0);status('Синхронизация выключена.');});
window.addEventListener('leads-action',e=>{log.record(e.detail.kind,e.detail.gid);sync.schedule();report(0);});
document.addEventListener('click',e=>{if(e.isTrusted&&e.target.closest('#searchBtn,#cloudRefresh,#runSearch')){log.record('search');sync.schedule();}},true);
if(manager){
 const teamButton=document.createElement('button');
 teamButton.id='teamOpen';
 teamButton.type='button';
 teamButton.textContent='Моя команда';
 teamButton.setAttribute('aria-haspopup','dialog');
 teamButton.onclick=()=>openTeam(dialog,window.leadsAccess,personalSettings);
 document.querySelector('.headerRight .user').before(teamButton);
}else if(log.signed&&typeof window.leadsAccess?.activity==='function'){
 const reports=document.getElementById('personalReports');
 reports.onclick=personalSettings;
 reports.hidden=false;
}
function personalSettings(){
 log.visit();sync.schedule();
 dialog.innerHTML='<div class="thead"><h2 id="teamTitle">Настройки моих отчётов</h2><button aria-label="Закрыть" type="button">×</button></div><p>'+log.label+(manager?' · Руководитель · VK ID '+log.account:log.signed?' · VK '+log.account:' · Без входа через VK')+'</p>'+
 (log.signed?'<h3>Автоматическая синхронизация</h3><p>Руководители видят ваше имя, фамилию и VK ID. После включения отчётов им также доступны тип устройства, входы, поиски, ID сообществ, переходы и статусы. Количество обращений и ответов обновляется по вашим отметкам. Тексты и переписка не передаются. В панели доступна история за 30 дней. В VK остаются до 48 последних зашифрованных пакетов этой установки. Отключение остановит новые записи.</p><p class="tnote" id="syncState" role="status"></p><button id="enroll" class="tprimary"></button>':'<p>Запустите приложение внутри VK для подключения.</p>')+

 (log.signed?'<details style="margin-top:20px"><summary>Резервная выгрузка</summary><p>Зашифрованный файл содержит журнал за 30 дней и параметры запуска VK. Передавайте только руководителю.</p><button class="tprimary" id="makeReport">Подготовить отчёт</button><div id="teamFile" role="status"></div></details>':'');
 dialog.querySelector('.thead button').onclick=()=>dialog.close();
 const enroll=dialog.querySelector('#enroll');
 if(enroll){
  const show=()=>{enroll.textContent=sync.enabled()?'Отключить синхронизацию':'Включить синхронизацию';status(state);};
  enroll.onclick=()=>{sync.toggle(!sync.enabled());report(0);show();};
  show();
 }
 dialog.showModal();dialog.scrollTop=0;
 const make=dialog.querySelector('#makeReport');
 if(!make)return;
 const box=dialog.querySelector('#teamFile');
 make.onclick=async()=>{
  make.disabled=true;box.textContent='Шифруем файл…';
  try{
   const file=await log.exportFile();if(!make.isConnected||!dialog.open)return;
   const url=URL.createObjectURL(file),a=document.createElement('a');
   a.download=file.name;a.href=url;a.textContent='Скачать .vkl';a.className='tprimary';box.replaceChildren(a);make.hidden=true;
   dialog.addEventListener('close',()=>URL.revokeObjectURL(url),{once:true});
   const data={files:[file]};
   if(navigator.canShare?.(data)){
    const send=document.createElement('button');send.textContent='Поделиться файлом';
    send.onclick=async()=>{try{await navigator.share(data);}catch(e){if(e.name!=='AbortError')send.textContent='Используйте скачивание';}};
    box.append(' ',send);
   }
  }catch(e){box.textContent=/^(Для свежей|Более 15)/.test(e.message)?e.message:'Не удалось зашифровать файл. Обновите VK и повторите.';make.disabled=false;}
 };
};
