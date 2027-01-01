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
 <div class="tbar crew-period" aria-label="Период"><button data-days="1" aria-pressed="true">Сегодня</button><button data-days="-1" aria-pressed="false">Вчера</button><button data-days="7" aria-pressed="false">7 дней</button><button data-days="30" aria-pressed="false">30 дней</button></div>
 <div class="crew-counts"><div>Сотрудники<b>—</b></div><div>Автоучёт<b>—</b></div><div>Ответили<b>—</b></div></div>
 <div class="crew-health" hidden></div><button class="tprimary crew-add" aria-expanded="false">＋ Добавить сотрудника</button>
 <form hidden><label>Имя или подпись приглашения<input maxlength="60" required autocomplete="off" placeholder="Например, Анна Смирнова"></label>
 <button type="submit" class="tprimary">Создать код</button></form>
 <div class="crew-code" hidden><b></b><input readonly aria-label="Код приглашения">
 <button class="tprimary" data-copy>Скопировать код</button> <button data-hide>Скрыть</button>
 <p>Передайте код лично. Он виден один раз и действует сутки. Сотрудник вставляет его один раз. В дальнейшем VK Leads узнает его страницу автоматически.</p></div>
 <div role="status" class="crew-note"></div>
 <div class="crew-guide">Автоучёт объединяет API, окно VK и сверки на телефоне без повторов. Ручные отметки и переходы по ссылке сюда не входят. Обновление каждые 20 секунд.</div><div class="thead"><span class="crew-time">Загружаем…</span><button class="crew-refresh">Обновить</button></div>
 <div class="crew-list"></div><div class="crew-invites"></div>
 <details><summary>Как считаются результаты</summary><p>По московскому времени. Вход — запуск, возврат через 30 минут или в новый день. Переход — нажатие кнопки чата, даже если VK не открыл диалог. Повторы видны в числе нажатий. Без отметки — после перехода не зафиксирована отправка, отказ от отправки или сброс.</p><p>«Автоучёт» — уникальные сообщества за период по дате события. API возвращает номер сообщения, окно VK — только результат действия. Если есть оба события, приоритет у API. Результаты поступают из приложения сотрудника. Они не подтверждают доставку и не сверяются сервером с перепиской. Ответы включают отметки об ответе, интересе и заказе. Сброс снимает ручные отметки. Итог по команде суммирует показатели сотрудников.</p><p>Сверка на телефоне означает, что помощник распознал исходящее в рабочем чате. Это данные с устройства, без подтверждения сервера VK. Счётчики источников могут пересекаться. Действия вне VK Leads и ещё не полученные отчёты здесь не видны. Прочерк означает отсутствие данных.</p></details>
 </section>`;
 const $=s=>dialog.querySelector(s),root=$('.crew'),form=$('form'),add=$('.crew-add'),field=$('form input'),output=$('.crew-code'),code=$('.crew-code input'),note=$('.crew-note');
 let days=1,busy=false,confirming=null,shownId='',pendingAction=null;
 const opened=new Set();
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
 async function recipients(row){
  if(busy||!active())return;
  const period=days;
  const page=node('section','crew-auto-list');
  const back=node('button','crew-options','← К команде');
  const title=node('h3','','Автоучёт · '+([row.firstName,row.lastName].filter(Boolean).join(' ')||row.name));
  const help=node('p','tnote','Уникальные сообщества за период «'+periods.find(p=>Number(p.dataset.days)===period).textContent+'». Время по Москве. Успешный ответ VK не гарантирует доставку.');
  const list=node('div',''),more=node('button','tprimary','Показать ещё');
  const msg=node('p','tnote','');msg.setAttribute('role','status');
  page.append(back,title,help,list,msg,more);root.hidden=true;dialog.append(page);dialog.scrollTop=0;
  let before;
  const seen=new Set();
  back.onclick=()=>{page.remove();root.hidden=false;void load();};
  async function next(){
   more.disabled=true;msg.textContent='Загружаем…';
   try{
    const data=await access.board({action:'list',days:period,recipients:row.id,before});
    if(!page.isConnected||!active())return;
    if(!Array.isArray(data.recipients))throw Error();
    for(const entry of data.recipients){
     if(!Number.isSafeInteger(entry.gid)||entry.gid<=0||seen.has(entry.gid))continue;
     seen.add(entry.gid);
     const line=node('div','crew-destination');
     const link=node('a','','club'+entry.gid);
     link.href='https://vk.ru/club'+entry.gid;link.rel='noopener noreferrer';link.target='_blank';
     line.append(link,node('span','',entry.apiAt?'API':entry.boxAt||!entry.mobileAt?'Окно VK':'Телефон'),node('time','',date(entry.apiAt||entry.boxAt||entry.at)));
     list.append(line);
    }
    before=data.next;more.hidden=!before;msg.textContent='Показано сообществ · '+seen.size;
   }catch{msg.textContent='Не удалось загрузить список. Повторите запрос.';more.textContent='Повторить';}
   finally{more.disabled=false;}
  }
  more.onclick=next;await next();
 }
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
   for(const [text,n] of [['Автоучёт',row.reconciled??row.automatic??row.api??0],['Ответили',row.replied]]){
    const part=node('span','',text+' ');part.append(node('b','',hasData(row)?n:'—'));stats.append(part);
   }
   const stale=row.synced&&row.sharing&&row.lag>15*60000;
   const caption=!row.synced?'Пока нет отчётов':row.sharing?'Последняя связь '+date(row.synced)+' МСК':'Ожидаем вход в обновлённое приложение';
   const details=node('div','crew-breakdown');
   if(hasData(row)){
    if(row.visits!=null)details.append(node('span','','Входы · '+row.visits),node('span','','Поиски · '+row.searches));
    details.append(node('span','','Сообществ с переходом · '+(row.drafts??'—')),node('span','','Через API · '+(row.api??'—')),node('span','','Окно VK · '+Math.max(0,(row.automatic||0)-(row.api||0))),node('span','','Только вручную · '+Math.max(0,row.sent-(row.reconciled??row.automatic??row.api??0))));
    if(row.mobile!=null)details.append(node('span','','Сверено на телефоне · '+row.mobile));
    if(row.clicks!=null)details.append(node('span','','Всего нажатий · '+row.clicks),node('span','','Отметили «Нет» · '+row.unsent));
    if(row.lastAction)details.append(node('span','','Действие · '+date(row.lastAction)+' МСК'));
    if(row.lastSent)details.append(node('span','','Последняя отметка отправки · '+date(row.lastSent)+' МСК'));
   }
   item.append(stats,details);
   if((row.reconciled??row.automatic)>0){
    const show=node('button','crew-receipts','Кому написали · '+(row.reconciled??row.automatic));
    show.type='button';
    show.onclick=()=>void recipients(row);
    item.append(show);
   }
   if(row.pending)item.append(node('div','review-gap','Без отметки об отправке · '+row.pending));
   if(row.recent?.length){
    const labels={mobile:'Сверка на телефоне',draft:'Запрос чата',manual:'Отправка · вручную',box:'Окно VK · успех',api:'Отправка · API',unsent:'Не отправлено',visit:'Вход',search:'Поиск',reset:'Сброс отметки',replied:'Ответ',interested:'Интерес',client:'Заказ'};
    const journal=node('details','crew-journal');
    journal.open=opened.has(row.id);
    journal.ontoggle=()=>{if(journal.isConnected){if(journal.open)opened.add(row.id);else opened.delete(row.id);}};
    journal.append(node('summary','','Последние действия · '+row.recent.length));
    for(const entry of row.recent){
     const line=node('div','');line.append(node('time','',date(entry.at)),node('span','',labels[entry.kind]||'Действие'));
     if(Number.isSafeInteger(entry.gid)&&entry.gid>0){
      const link=node('a','','club'+entry.gid);link.href='https://vk.ru/club'+entry.gid;link.target='_blank';link.rel='noopener noreferrer';line.append(link);
     }
     journal.append(line);
    }
    item.append(journal);
   }
   item.append(node('small',row.sharing&&!stale?'':'crew-off',caption+(stale?' · Более 15 минут без новых отчётов. Данные могут быть неполными.':'')));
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
    (employees.some(hasData)?' Сообществ с переходом · '+sum('drafts')+' · Без отметки · '+sum('pending')+'. Открытие чата не подтверждает отправку.':'');
  [employees.length,sum(employees.some(p=>p.reconciled!=null)?'reconciled':'automatic'),sum('replied')].forEach((value,i)=>counts[i].textContent=value);
  const list=$('.crew-list'),invites=$('.crew-invites');
  list.replaceChildren(...employees.map(row=>card({...row,lag:data.at-row.synced})));invites.replaceChildren();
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
   const data=await access.board({action,days,audit:true,...extra});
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
 const refresh=()=>{if(!root.hidden&&!document.hidden&&active())void load('list',{},true);};
 const timer=setInterval(refresh,20000);
 document.addEventListener('visibilitychange',refresh);
 dialog.addEventListener('close',()=>{clearInterval(timer);document.removeEventListener('visibilitychange',refresh);hideCode();dialog.querySelector('.crew-auto-list')?.remove();root.remove();},{once:true});
}

export function workEvent(e){
 return Number.isSafeInteger(e.gid)&&e.gid>0&&e.gid<1e12&&['manual','api','box','draft','unsent','replied','interested','client','reset'].includes(e.kind);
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
  if(!running&&ms===0){void flush();return;}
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
   let pos=start,receipt,skipped=0;
   do{
    const batch=events.slice(pos,pos+100);
    receipt=await access.activity({sharing:true,events:batch});
    if(Number.isInteger(receipt?.received)&&receipt.received<batch.length)skipped+=batch.length-receipt.received;
    if(history!==(log.get(historyKey)===from)){dirty=true;break;}
    if(batch.length)log.put(cursor,{from,history,eid:batch.at(-1).eid});
    pos+=batch.length;
   }while(pos<events.length);
   if(!dirty){
    if(skipped){notify('Не учтено действий: '+skipped+'. Проверьте дату устройства. История доступна за 30 дней с момента подключения к команде.','pending');}
    else if(Array.isArray(receipt?.pending)){
     access.pending=receipt.pending;
     access.onPending?.(receipt.pending);
    }
    if(!skipped)notify('Отчёт принят · '+date(receipt?.at||Date.now(),false)+' МСК','ok');
   }
  }catch{
   running=false;
   notify('Отчёт в очереди. Повторим автоматически.','pending');
   schedule(dirty?0:12000);return;
  }
  running=false;if(dirty)schedule(0);
 }
 return schedule;
}
