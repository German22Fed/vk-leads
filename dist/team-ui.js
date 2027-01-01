import {openTeam,staffReports,workEvent} from './crew.js?v=11.80';
import {recorder} from './team-recorder.js?v=11.78';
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
const startKey=staff?'crewStart.'+access.membership:'';
// Bind the cutover to this membership. Do not silently upload pre-cutover history.
const from=staff?(log.get(startKey)||log.get('syncFrom')||Date.now()):0;
let delivery='',kind='',panel;
const report=staffReports(log,from,access,(text,flag)=>{
 delivery=text;kind=flag;paint();
});
function paint(){
 if(!panel)return;
 panel.dataset.mode=kind||'pending';
 panel.querySelector('strong').textContent=delivery||'Передаём отчёт…';
 const target=dialog.querySelector('#deliveryState');
 if(target)target.textContent=delivery||'Передаём отчёт…';
}
if(staff){
 log.put(startKey,from);
 panel=document.createElement('section');
 panel.className='staff-report';panel.setAttribute('aria-label','Мои отчёты');
 panel.innerHTML='<strong role="status"></strong><button type="button" class="reportSettings">Мои отчёты</button>'+
  '<span class="report-notice">Рабочие отчёты обязательны. Руководители автоматически видят входы, поиски, переходы, результаты окна VK и отметки за 30 дней. Без текста переписки.</span>';
 document.getElementById('searchFeedback').before(panel);
 panel.querySelector('.reportSettings').onclick=personalSettings;
 paint();
 window.addEventListener('leads-reconnected',()=>report(0));
 log.put('last',Date.now());log.record('visit');report(0);
}
function onVisible(){if(!document.hidden){log.visit();sync.schedule();if(staff)report();}}
onVisible();status(sync.enabled()?'Синхронизация включена.':'Синхронизация выключена.');
document.addEventListener('visibilitychange',onVisible);
window.addEventListener('pageshow',onVisible);
window.addEventListener('online',()=>{sync.schedule(0);report(0);});
window.addEventListener('team-vk-ready',()=>sync.reconnect());
window.addEventListener('leads-clear',()=>{
 sync.stop();log.clear();
 if(staff){log.put(startKey,from);log.put('last',Date.now());report(0);}
 else status('Синхронизация выключена.');
});
window.addEventListener('leads-action',e=>{log.record(e.detail.kind,e.detail.gid);sync.schedule();
 if(staff&&workEvent(e.detail)){delivery='Передаём отчёт…';kind='pending';paint();}
 report(0);});
document.addEventListener('click',e=>{if(e.isTrusted&&e.target.closest('#searchBtn,#cloudRefresh,#runSearch')){log.record('search');sync.schedule();report(0);}},true);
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
function phoneControls(){
 if(!staff||typeof access?.phone!=='function')return;
 const section=document.createElement('section');
 section.innerHTML='<h3>Сверка обычных чатов</h3><p>Откройте <a href="https://german22fed.github.io/vk-leads/phone.html" target="_blank" rel="noopener noreferrer">помощника на телефоне</a> в Safari или Firefox. Установите скрипт и только затем создайте код. Он заменит предыдущее подключение. Нужен ваш аккаунт VK. По умолчанию доступны рабочие переходы за сутки.</p><label><input type="checkbox" class="withHistory" style="width:auto"> Включить вчерашние переходы для сверки за 48 часов</label><br><button type="button" class="pair">Код для телефона</button> <button type="button" class="unlink">Отключить</button><p role="status"></p><input hidden readonly aria-label="Одноразовый код телефона" style="width:100%;font-size:16px"><button type="button" hidden class="copy">Скопировать код</button>';
 const info=section.querySelector('p[role]'),field=section.querySelector('input[readonly]'),[pair,unlink,copy]=section.querySelectorAll('button');
 let timer;
 function clear(){clearTimeout(timer);field.value='';field.hidden=copy.hidden=true;}
 dialog.addEventListener('close',clear,{once:true});
 async function action(a){
  pair.disabled=unlink.disabled=true;clear();info.textContent='Подождите…';
  try{
   const r=await access.phone(a,a==='issue'&&section.querySelector('.withHistory').checked);
   if(!section.isConnected||!dialog.open)return;
   if(a==='unlink'){info.textContent='Помощник отключён.';return;}
   if(!/^[a-f0-9]{24}$/.test(r.code))throw Error();
   field.value=r.code;field.hidden=copy.hidden=false;
   info.textContent='Код действует 5 минут. Только для вашего телефона. Доступ к рабочим переходам на 12 часов.';
   timer=setTimeout(()=>{clear();info.textContent='Создайте новый код.'},300000);
  }catch{info.textContent='Не удалось связаться с сервером. Повторите вход в VK Leads.';}
  finally{pair.disabled=unlink.disabled=false;}
 }
 field.onclick=()=>field.select();
 copy.onclick=async()=>{try{await navigator.clipboard.writeText(field.value);info.textContent='Скопировано. Вставьте в помощнике в течение 5 минут.';}catch{field.focus();field.select();info.textContent='Удерживайте выделенный код и нажмите «Скопировать».';}};
 pair.onclick=()=>action('issue');unlink.onclick=()=>action('unlink');
 dialog.querySelector('#vkModeCheck').after(section);
}
function personalSettings(){
 if(staff){
  dialog.innerHTML='<div class="thead"><h2 id="teamTitle">Мои отчёты</h2><button aria-label="Закрыть" type="button">×</button></div>'+
   '<p role="status" id="deliveryState"></p><h3>Автоучёт на телефоне</h3><p role="status" id="vkModeInfo">Проверяем возможности VK…</p><button type="button" id="vkModeCheck">Проверить автоучёт</button><p>Отчёты включены автоматически для работы в команде. Два руководителя видят ваши имя, фамилию и VK ID, входы, поиски, переходы в чат, ID сообществ и отметки за 30 дней. Тексты переписки не передаются.</p>'+
   '<p>При успешном ответе окна VK результат записывается автоматически. Обычный чат можно сверить помощником. Также доступна ручная отметка. Она не прибавляется к автоматическим результатам. Если остались другие диалоги, выберите их из списка. Отправки учитываются за дату отметки. Ответ отметьте в разделе «В работе».</p>';
  dialog.querySelector('.thead button').onclick=()=>dialog.close();
  if(log.get(historyKey)!==from&&log.events().some(e=>workEvent(e)&&e.at<from)){
   const history=document.createElement('button');
   history.type='button';history.className='tprimary';history.textContent='Передать историю';
   const help=document.createElement('p');help.textContent='На устройстве есть более ранние переходы и статусы. Вы можете добавить их в отчёт за последние 30 дней.';
   history.onclick=()=>{log.put(historyKey,from);delivery='Передаём историю…';kind='pending';help.remove();history.remove();paint();report(0);};
   dialog.append(help,history);
  }
  phoneControls();paint();dialog.showModal();dialog.scrollTop=0;
  const check=()=>window.dispatchEvent(new Event('leads-check-messaging'));
  dialog.querySelector('#vkModeCheck').onclick=check;check();return;
 }
 log.visit();sync.schedule();
 dialog.innerHTML='<div class="thead"><h2 id="teamTitle">Настройки моих отчётов</h2><button aria-label="Закрыть" type="button">×</button></div><p>'+log.label+(manager?' · Руководитель · VK ID '+log.account:log.signed?' · VK '+log.account:' · Без входа через VK')+'</p>'+
 (log.signed?'<h3>Автоматическая синхронизация</h3><p>Руководители видят ваше имя, фамилию и VK ID. После включения отчётов им также доступны тип устройства, входы, поиски, ID сообществ, переходы и статусы. Количество обращений и ответов обновляется по вашим отметкам. Тексты и переписка не передаются. В панели доступна история за 30 дней. В VK остаются до 48 последних зашифрованных пакетов этой установки. Отключение остановит новые записи.</p><p class="tnote" id="syncState" role="status"></p><button id="enroll" class="tprimary"></button>':'<p>Запустите приложение внутри VK для подключения.</p>')+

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
