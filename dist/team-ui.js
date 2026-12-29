import {openTeam,staffReports,workEvent} from './crew.js?v=11.75';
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
const access=window.leadsAccess;
const staff=!!(log.signed&&access?.activity&&access.membership&&!manager);
const historyKey=staff?'crewHistory.'+access.membership:'';
let delivery='',kind='',panel;
const report=staffReports(log,sync,access,(text,flag)=>{
 delivery=text;kind=flag;paint();
});
function paint(){
 if(!panel)return;
 const on=sync.enabled();
 panel.dataset.mode=on?(kind||'pending'):'off';
 panel.querySelector('strong').textContent=on?(delivery||'Передаём отчёт…'):'Отчёты выключены';
 panel.querySelector('p').hidden=on;
 panel.querySelector('.reportEnable').hidden=on;
 panel.querySelector('label').hidden=on||!log.events().some(workEvent);
 panel.querySelector('.reportSettings').textContent=on?'Мои отчёты':'Настройки';
 const target=dialog.querySelector('#deliveryState');
 if(target)target.textContent=on?delivery:'Отчёты выключены.';
}
function changeReports(on,history=false){
 sync.toggle(on);
 if(staff){
  log.put(historyKey,on&&history?log.get('syncFrom'):null);
  panel.querySelector('input').checked=false;
  delivery='';kind='';paint();
 }
 report(0);
}
if(staff){
 panel=document.createElement('section');
 panel.className='staff-report';panel.setAttribute('aria-label','Мои отчёты');
 panel.innerHTML='<strong role="status"></strong><p>Чтобы руководители видели вашу работу, включите отчёты на этом устройстве. За 30 дней видны VK ID, тип устройства, входы, поиски, ID сообществ, переходы и отметки. Без текстов переписки.</p>'+
  '<label hidden><input type="checkbox"> Также передать сохранённые на этом устройстве переходы и статусы за последние 30 дней</label>'+
  '<button class="reportEnable" type="button">Включить отчёты</button><button type="button" class="reportSettings">Настройки</button>';
 document.getElementById('searchFeedback').before(panel);
 panel.querySelector('.reportEnable').onclick=()=>changeReports(true,panel.querySelector('input').checked);
 panel.querySelector('.reportSettings').onclick=personalSettings;
 paint();
 window.addEventListener('leads-reconnected',()=>report(0));
}
window.addEventListener('leads-enrolled',()=>{if(log.signed&&!sync.enabled())changeReports(true);else report(0);},{once:true});
function onVisible(){if(!document.hidden){log.visit();sync.schedule();if(sync.enabled()||log.get('syncFrom')===0)report();}}
onVisible();status(sync.enabled()?'Синхронизация включена.':'Синхронизация выключена.');
document.addEventListener('visibilitychange',onVisible);
window.addEventListener('pageshow',onVisible);
window.addEventListener('online',()=>{sync.schedule(0);if(sync.enabled()||log.get('syncFrom')===0)report(0);});
window.addEventListener('team-vk-ready',()=>sync.reconnect());
window.addEventListener('leads-clear',()=>{sync.stop();log.clear();paint();report(0);status('Синхронизация выключена.');});
window.addEventListener('leads-action',e=>{log.record(e.detail.kind,e.detail.gid);sync.schedule();
 if(sync.enabled())report(0);
 else if(panel&&workEvent(e.detail))panel.querySelector('label').hidden=false;});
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
  const refresh=()=>{
   show();
   if(!staff)return;
   paint();
   const old=log.events().some(e=>workEvent(e)&&(!sync.enabled()||e.at<log.get('syncFrom')));
   history.hidden=!old||!sync.enabled()||log.get(historyKey)===log.get('syncFrom');
  };
  const history=document.createElement('button');
  if(staff){
   const info=document.createElement('p');info.id='deliveryState';info.setAttribute('role','status');
   const help=document.createElement('p');help.textContent='После отправки в чате вернитесь и нажмите «Да, отправлено» или «Уже написал». Ответ отметьте в разделе «В работе».';
   history.type='button';history.className='tprimary';history.textContent='Передать переходы и статусы за последние 30 дней с этого устройства';
   history.onclick=()=>{
    if(!sync.enabled())return;
    log.put(historyKey,log.get('syncFrom'));delivery='Передаём историю…';kind='pending';report(0);refresh();
   };
   enroll.after(info,history,help);
  }
  enroll.onclick=()=>{changeReports(!sync.enabled());refresh();};
  refresh();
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
