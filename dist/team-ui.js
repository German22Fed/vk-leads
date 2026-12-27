import {recorder} from './team-recorder.js?v=11.59';
import {syncEngine,isManager} from './team-sync.js?v=11.64.2';
import {getBridge,launchReady} from './vk-start.js?v=11.57';
const dialog=document.getElementById('teamDialog');
const log=recorder(window);
const manager=isManager(log.account)&&window.leadsAccess?.managerId===log.account;
let state='';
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
 document.getElementById('teamOpen').textContent=sync.enabled()?'Команда · ВК':'Команда';
}
const sync=syncEngine(log,storeVK,status);
window.addEventListener('leads-enrolled',()=>{if(log.signed&&!sync.enabled())sync.toggle(true);},{once:true});
function onVisible(){if(!document.hidden){log.visit();sync.schedule();}}
onVisible();status(sync.enabled()?'Синхронизация включена.':'Синхронизация выключена.');
document.addEventListener('visibilitychange',onVisible);
window.addEventListener('pageshow',onVisible);
window.addEventListener('online',()=>sync.schedule(0));
window.addEventListener('team-vk-ready',()=>sync.reconnect());
window.addEventListener('leads-clear',()=>{sync.stop();log.clear();status('Синхронизация выключена.');});
window.addEventListener('leads-action',e=>{log.record(e.detail.kind,e.detail.gid);sync.schedule();});
document.addEventListener('click',e=>{if(e.isTrusted&&e.target.closest('#searchBtn,#cloudRefresh,#runSearch')){log.record('search');sync.schedule();}},true);
document.getElementById('teamOpen').onclick=()=>{
 log.visit();sync.schedule();
 dialog.innerHTML='<div class="thead"><h2 id="teamTitle">Команда</h2><button aria-label="Закрыть" type="button">×</button></div><p>'+log.label+(manager?' · Руководитель · VK ID '+log.account:log.signed?' · VK '+log.account:' · Без входа через VK')+'</p>'+
 (log.signed?'<h3>Автоматическая синхронизация</h3><p>После включения руководитель GRM Studio увидит ваш VK ID, тип устройства, время входов, поиски, ID сообществ, переходы и статусы. Тексты и переписка не передаются. В панели доступна история за 30 дней. В VK остаются до 48 последних зашифрованных пакетов этой установки. Отключение остановит новые записи.</p><p class="tnote" id="syncState" role="status"></p><button id="enroll" class="tprimary"></button>':'<p>Запустите приложение внутри VK для подключения.</p>')+
 (manager?'<p><a target="_blank" rel="noreferrer" href="https://grm-team-stats.germanfed22.chatgpt.site/">Закрытая панель руководителя</a></p>':'')+
 (log.signed?'<details style="margin-top:20px"><summary>Резервная выгрузка</summary><p>Зашифрованный файл содержит журнал за 30 дней и параметры запуска VK. Передавайте только руководителю.</p><button class="tprimary" id="makeReport">Подготовить отчёт</button><div id="teamFile" role="status"></div></details>':'');
 dialog.querySelector('.thead button').onclick=()=>dialog.close();
 const enroll=dialog.querySelector('#enroll');
 if(enroll){
  const show=()=>{enroll.textContent=sync.enabled()?'Отключить синхронизацию':'Включить синхронизацию';status(state);};
  enroll.onclick=()=>{sync.toggle(!sync.enabled());show();};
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
