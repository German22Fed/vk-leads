const date=(at,full=true)=>new Date(at).toLocaleString('ru-RU',{timeZone:'Europe/Moscow',...(full?{day:'2-digit',month:'2-digit'}:{}),hour:'2-digit',minute:'2-digit'});
const node=(tag,cls,text)=>{
 const el=document.createElement(tag);el.className=cls;
 if(text!==undefined)el.textContent=text;
 return el;
};

export function openTeam(dialog,access,settings){
 if(!access?.board||!access.managerId)return;
 dialog.innerHTML=`<section class="crew">
 <div class="thead"><h2 id="teamTitle">Моя команда</h2><button aria-label="Закрыть" type="button">×</button></div>
 <div class="crew-meta">Руководитель · VK ID ${access.managerId}</div>
 <div class="tbar crew-period" aria-label="Период"><button data-days="1" aria-pressed="true">Сегодня</button><button data-days="7" aria-pressed="false">7 дней</button><button data-days="30" aria-pressed="false">30 дней</button></div>
 <div class="crew-counts"><div>Сотрудники<b>—</b></div><div>Кому написали<b>—</b></div><div>Ответили<b>—</b></div></div>
 <div class="crew-health" hidden></div><button class="tprimary crew-add" aria-expanded="false">＋ Добавить сотрудника</button>
 <form hidden><label>Имя или подпись приглашения<input maxlength="60" required autocomplete="off" placeholder="Например, Анна Смирнова"></label>
 <button type="submit" class="tprimary">Создать код</button></form>
 <div class="crew-code" hidden><b></b><input readonly aria-label="Код приглашения">
 <button class="tprimary" data-copy>Скопировать код</button> <button data-hide>Скрыть</button>
 <p>Передайте код лично. Он виден один раз и действует сутки. Сотрудник вставляет его один раз. В дальнейшем VK Leads узнает его страницу автоматически.</p></div>
 <div role="status" class="crew-note"></div>
 <div class="crew-guide">Автообновление каждые 20 секунд. Переход в чат учитывается отдельно. Для учёта отправки сотрудник нажимает «Да, отправлено» или «Уже написал».</div><div class="thead"><span class="crew-time">Загружаем…</span><button class="crew-refresh">Обновить</button></div>
 <div class="crew-list"></div><div class="crew-invites"></div>
 <details><summary>Как считаются результаты</summary><p>По московскому времени. Входом считается запуск приложения или возврат после 30 минут бездействия либо в новый день. Поиски учитываются по нажатиям кнопки поиска. «Кому написали» учитывает уникальные сообщества с отметкой «Написал» или успешной отправкой через API. «Ответили» учитывает отметки ответа, интереса и заказа. «Переходы к чату» показывает, для скольких сообществ сотрудник нажал кнопку перехода. Это отдельный показатель. Повторные переходы к одному сообществу за период считаются один раз. Тексты переписок не читаются.</p><p>Общий итог суммирует показатели сотрудников. При отключённых отчётах видны только ранее переданные результаты. Прочерк означает, что отчётов ещё нет.</p></details>
 </section>`;
 const $=s=>dialog.querySelector(s),root=$('.crew'),form=$('form'),add=$('.crew-add'),field=$('form input'),output=$('.crew-code'),code=$('.crew-code input'),note=$('.crew-note');
 let days=1,busy=false,confirming=null,shownId='',pendingAction=null;
 const active=()=>dialog.open&&root.isConnected;
 if(settings){
  const options=node('button','crew-options','Личные настройки отчётов');
  options.onclick=()=>{dialog.addEventListener('close',settings,{once:true});dialog.close();};
  root.append(options);
 }
 const periods=[...dialog.querySelectorAll('[data-days]')];
 const counts=[...dialog.querySelectorAll('.crew-counts b')];
 function hideCode(){shownId='';code.value='';output.hidden=true;}
 function toggle(show){form.hidden=!show;add.setAttribute('aria-expanded',String(show));add.textContent=show?'Отмена':'＋ Добавить сотрудника';if(show)field.focus();}
 add.onclick=()=>{if(form.hidden)hideCode();toggle(form.hidden);};
 $('.thead button').onclick=()=>dialog.close();
 $('[data-hide]').onclick=hideCode;
 $('[data-copy]').onclick=async()=>{
  const value=code.value;
  if(!value)return;
  let copied=false,timer;
  try{
   if(globalThis.window?.vkBridge?.send){
    const reply=await Promise.race([window.vkBridge.send('VKWebAppCopyText',{text:value}),new Promise(resolve=>{timer=setTimeout(resolve,2200);})]);
    copied=reply?.result===true;
   }
  }catch{}finally{clearTimeout(timer);}
  if(code.value!==value||!active())return;
  if(!copied)try{await navigator.clipboard.writeText(value);copied=true;}catch{}
  if(code.value!==value||!active())return;
  if(!copied){
   code.focus();code.select();code.setSelectionRange(0,value.length);
   try{copied=document.execCommand('copy')===true;}catch{}
  }
  note.textContent=copied?'Код скопирован.':'Код выделен. Выберите «Скопировать».';
 };
 function card(row){
  const item=node('article','crew-person'),head=node('div','crew-heading'),title=node('div','crew-name');
  const label=[row.firstName,row.lastName].filter(Boolean).join(' ')||row.name;
  title.append(node('b','',label));
  if(row.person){
   const profile=node('a','','VK ID '+row.person);
   profile.href='https://vk.ru/id'+row.person;profile.target='_blank';profile.rel='noopener noreferrer';
   title.append(profile);
  }else title.append(node('span','',row.waiting?'VK проверяет страницу':'Код до '+date(row.expires)+' МСК'));
  const remove=node('button','crew-revoke',row.person?'Отозвать доступ':'Отозвать код');
  remove.type='button';
  remove.onclick=()=>{
   if(pendingAction)return;
   if(confirming)confirming.cancel();
   const box=node('div','crew-confirm'),accept=node('button','crew-accept',row.person?'Да, отключить':'Да, отозвать код'),cancel=node('button','','Отмена');
   box.setAttribute('role','group');
   box.append(node('p','',row.person?'Отключить «'+label+'»? История сотрудника в команде будет удалена.':'Отозвать только приглашение «'+label+'»? Остальные коды продолжат работать.'),cancel,accept);
   remove.hidden=true;item.append(box);
   const reset=()=>{box.remove();remove.hidden=false;confirming=null;};
   confirming={cancel:reset,box};
   cancel.onclick=()=>{reset();remove.focus();};
   accept.onclick=()=>{
    if(accept.disabled)return;
    cancel.disabled=accept.disabled=true;accept.textContent='Отзываем…';
    const submit=()=>load('revoke',{id:row.id,pendingOnly:!row.person});
    if(busy)pendingAction=submit;else void submit();
   };
   cancel.focus({preventScroll:true});box.scrollIntoView?.({block:'nearest'});
  };
  head.append(title,remove);item.append(head);
  if(row.person){
   const stats=node('div','crew-results');
   for(const [text,n] of [['Написали',row.sent],['Ответили',row.replied]]){
    const part=node('span','',text+' ');part.append(node('b','',hasData(row)?n:'—'));stats.append(part);
   }
   const caption=!row.synced?'Пока нет отчётов':row.sharing?'Отчёты включены · связь '+date(row.synced)+' МСК':'Ожидаем вход в обновлённое приложение';
   const details=node('div','crew-breakdown');
   if(hasData(row)){
    if(row.visits!=null)details.append(node('span','','Входы · '+row.visits),node('span','','Поиски · '+row.searches));
    details.append(node('span','','Переходы к чату · '+(row.drafts??'—')),node('span','','Подтвердил VK · '+(row.api??'—')),node('span','','Отметил сотрудник · '+Math.max(0,row.sent-(row.api||0))));
    if(row.lastSent)details.append(node('span','','Последняя отправка · '+date(row.lastSent)+' МСК'));
   }
   item.append(stats,details);
   item.append(node('small',row.sharing?'':'crew-off',caption));
  }
  return item;
 }
 function hasData(row){
  return !!(row.synced&&(row.sharing||row.sent||row.replied||row.drafts));
 }
 function render(data){
  if(shownId&&!data.people.some(p=>p.id===shownId&&!p.person))hideCode();
  const employees=data.people.filter(x=>x.person),pending=data.people.filter(x=>!x.person);
  const sum=k=>employees.some(hasData)?employees.reduce((v,p)=>v+(p[k]||0),0):'—';
  const reporting=employees.filter(p=>p.sharing&&p.synced).length;
  const health=$('.crew-health');
  health.hidden=!employees.length;
  health.classList.toggle('partial',reporting<employees.length);
  health.textContent='Получены отчёты от '+reporting+' из '+employees.length+'. '+
    (reporting<employees.length?'Ожидаем вход остальных сотрудников в обновлённое приложение. Для прошлых отметок на устройстве есть кнопка «Мои отчёты» → «Передать историю».':'')+
    (employees.some(hasData)?' Переходы к чатам · '+sum('drafts'):'');
  [employees.length,sum('sent'),sum('replied')].forEach((value,i)=>counts[i].textContent=value);
  const list=$('.crew-list'),invites=$('.crew-invites');
  list.replaceChildren(...employees.map(card));invites.replaceChildren();
  if(!employees.length)list.append(node('p','tnote','Сотрудники появятся здесь после первого входа по коду.'));
  if(pending.length)invites.append(node('h3','','Приглашения · '+pending.length),...pending.map(card));
  $('.crew-time').textContent='Панель обновлена в '+date(data.at,false)+' МСК';
 }
 async function load(action='list',extra={},quiet=false){
  if(busy||!active())return;
  if(confirming&&action!=='revoke'){if(quiet)return;confirming.cancel();}
  busy=true;
  const buttons=[...periods,$('.crew-refresh'),$('form button'),add,...(action==='list'?[]:dialog.querySelectorAll('.crew-revoke'))];
  buttons.forEach(el=>el.disabled=true);
  if(!quiet)note.textContent=action==='create'?'Создаём код…':'';
  try{
   const data=await access.board({action,days,...extra});
   if(!active())return;
   if(action==='list'&&confirming)return;
   if(note.dataset.error){note.textContent='';delete note.dataset.error;}
   if(action==='create'){
    shownId=data.people.find(x=>!x.person&&x.name===extra.name)?.id||'';
    toggle(false);field.value='';code.value=data.code;output.hidden=false;
    $('.crew-code b').textContent='Код для «'+extra.name+'»';
   }else if(action==='revoke'){
    confirming=null;
    if(data.people.some(p=>p.id===extra.id))throw Error('revoke');
    if(shownId===extra.id)hideCode();
    note.textContent=extra.pendingOnly?'Код отозван.':'Доступ отозван.';
   }
   if(action==='create')note.textContent='';
   render(data);
  }catch(e){
   if(!active())return;
   if(action==='revoke'&&confirming){
    const box=confirming.box;
    box.replaceChildren(node('p','',e.notice||'Не удалось подтвердить отзыв. Обновите список.'));
    const refresh=node('button','','Обновить список');box.append(refresh);refresh.onclick=()=>{confirming.cancel();void load();};
   }
   note.dataset.error='1';note.textContent=e.notice||'Не удалось обновить команду. Нажмите «Обновить».';
   $('.crew-time').textContent='Нет свежих данных';
  }finally{busy=false;buttons.forEach(el=>el.disabled=false);const next=pendingAction;pendingAction=null;if(next&&active())void next();}
 }
 form.onsubmit=e=>{e.preventDefault();const name=field.value.trim();if(name)void load('create',{name});else field.focus();};
 for(const btn of periods)btn.onclick=()=>{
  days=Number(btn.dataset.days);periods.forEach(b=>b.setAttribute('aria-pressed',String(btn===b)));
  counts.forEach(el=>el.textContent='—');$('.crew-list').replaceChildren();void load();
 };
 $('.crew-refresh').onclick=()=>void load();
 dialog.showModal();dialog.scrollTop=0;void load();
 const refresh=()=>{if(!document.hidden&&active())void load('list',{},true);};
 const timer=setInterval(refresh,20000);
 document.addEventListener('visibilitychange',refresh);
 dialog.addEventListener('close',()=>{clearInterval(timer);document.removeEventListener('visibilitychange',refresh);hideCode();root.remove();},{once:true});
}

export function workEvent(e){
 return Number.isSafeInteger(e.gid)&&e.gid>0&&e.gid<1e12&&['manual','api','draft','replied','interested','client','reset'].includes(e.kind);
}
// Required work reporting is independent of the optional encrypted VK backup.
export function staffReports(log,from,access,notify){
 if(!access?.activity||!access.membership||!Number.isSafeInteger(from)||from<=0)return ()=>{};
 const cursor='crewCursor.'+access.membership;
 const historyKey='crewHistory.'+access.membership;
 let timer,running=false,dirty=false;
 function schedule(ms=400){
  dirty=true;
  if(ms===0&&timer){clearTimeout(timer);timer=null;}
  if(!running&&!timer)timer=setTimeout(()=>{timer=null;void flush();},ms);
 }
 async function flush(){
  running=true;dirty=false;
  try{
   const history=log.get(historyKey)===from;
   const events=log.events().filter(e=>workEvent(e)?(history||e.at>=from):
    e.at>=from&&e.gid===0&&(e.kind==='visit'||e.kind==='search'));
   const last=log.get(cursor);
   const start=last&&last.from===from&&!!last.history===history?events.findIndex(e=>e.eid===last.eid)+1:0;
   let pos=start;
   do{
    const batch=events.slice(pos,pos+100);
    await access.activity({sharing:true,events:batch});
    if(history!==(log.get(historyKey)===from)){dirty=true;break;}
    if(batch.length)log.put(cursor,{from,history,eid:batch.at(-1).eid});
    pos+=batch.length;
   }while(pos<events.length);
   if(!dirty)notify('Отчёт принят · '+date(Date.now(),false)+' МСК','ok');
  }catch{
   running=false;
   notify('Отчёт в очереди. Повторим автоматически.','pending');
   schedule(dirty?0:12000);return;
  }
  running=false;if(dirty)schedule();
 }
 return schedule;
}
