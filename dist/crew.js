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
 <div class="crew-counts"><div>Сотрудники<b>—</b></div><div>Написали<b>—</b></div><div>Ответили<b>—</b></div></div>
 <button class="tprimary crew-add" aria-expanded="false">＋ Добавить сотрудника</button>
 <form hidden><label>Имя или подпись приглашения<input maxlength="60" required autocomplete="off" placeholder="Например, Анна Смирнова"></label>
 <button type="submit" class="tprimary">Создать код</button></form>
 <div class="crew-code" hidden><b></b><input readonly aria-label="Код приглашения">
 <button class="tprimary" data-copy>Скопировать код</button> <button data-hide>Скрыть</button>
 <p>Передайте код лично. Он виден один раз и действует сутки. Сотрудник вводит его в VK Leads со своей страницы и включает отчёты.</p></div>
 <div role="status" class="crew-note"></div>
 <div class="thead"><span class="crew-time">Загружаем…</span><button class="crew-refresh">Обновить</button></div>
 <div class="crew-list"></div><div class="crew-invites"></div>
 <details><summary>Как считаются результаты</summary><p>По московскому времени. «Написали» учитывает уникальные сообщества с отметкой «Написал» или успешной отправкой через API. «Ответили» учитывает отметки ответа, интереса и заказа. Открытие чата не считается отправкой. Тексты переписок не читаются.</p><p>Общий итог суммирует показатели сотрудников. При отключённых отчётах видны только ранее переданные результаты. Прочерк означает, что отчётов ещё нет.</p></details>
 </section>`;
 const $=s=>dialog.querySelector(s),root=$('.crew'),form=$('form'),add=$('.crew-add'),field=$('form input'),output=$('.crew-code'),code=$('.crew-code input'),note=$('.crew-note');
 let days=1,busy=false;
 const active=()=>dialog.open&&root.isConnected;
 if(settings){
  const options=node('button','crew-options','Личные настройки отчётов');
  options.onclick=()=>{dialog.addEventListener('close',settings,{once:true});dialog.close();};
  root.append(options);
 }
 const periods=[...dialog.querySelectorAll('[data-days]')];
 const counts=[...dialog.querySelectorAll('.crew-counts b')];
 function hideCode(){code.value='';output.hidden=true;}
 function toggle(show){form.hidden=!show;add.setAttribute('aria-expanded',String(show));add.textContent=show?'Отмена':'＋ Добавить сотрудника';if(show)field.focus();}
 add.onclick=()=>{if(form.hidden)hideCode();toggle(form.hidden);};
 $('.thead button').onclick=()=>dialog.close();
 $('[data-hide]').onclick=hideCode;
 $('[data-copy]').onclick=async()=>{
  try{await navigator.clipboard.writeText(code.value);note.textContent='Код скопирован.';}
  catch{code.focus();code.select();code.setSelectionRange(0,code.value.length);note.textContent='Код выделен. Выберите «Скопировать».';}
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
  const remove=node('button','crew-revoke','Отозвать');
  remove.onclick=()=>{if(!busy&&confirm('Отозвать доступ для «'+label+'»? История в команде будет удалена.'))void load('revoke',{id:row.id});};
  head.append(title,remove);item.append(head);
  if(row.person){
   const stats=node('div','crew-results');
   for(const [text,n] of [['Написали',row.sent],['Ответили',row.replied]]){
    const part=node('span','',text+' ');part.append(node('b','',row.synced?n:'—'));stats.append(part);
   }
   const caption=row.sharing?'Последний отчёт · '+date(row.synced)+' МСК':'Отчёты выключены';
   item.append(stats,node('small',row.sharing?'':'crew-off',caption));
  }
  return item;
 }
 function render(data){
  const employees=data.people.filter(x=>x.person),pending=data.people.filter(x=>!x.person);
  const sum=k=>employees.some(x=>x.synced)?employees.reduce((v,p)=>v+p[k],0):'—';
  [employees.length,sum('sent'),sum('replied')].forEach((value,i)=>counts[i].textContent=value);
  const list=$('.crew-list'),invites=$('.crew-invites');
  list.replaceChildren(...employees.map(card));invites.replaceChildren();
  if(!employees.length)list.append(node('p','tnote','Сотрудники появятся здесь после первого входа по коду.'));
  if(pending.length)invites.append(node('h3','','Приглашения · '+pending.length),...pending.map(card));
  $('.crew-time').textContent='Обновлено в '+date(data.at,false)+' МСК';
 }
 async function load(action='list',extra={},quiet=false){
  if(busy||!active())return;
  busy=true;
  const buttons=[...periods,$('.crew-refresh'),$('form button'),add];
  buttons.forEach(el=>el.disabled=true);
  if(!quiet)note.textContent=action==='create'?'Создаём код…':'';
  try{
   const data=await access.board({action,days,...extra});
   if(!active())return;
   if(action==='create'){
    toggle(false);field.value='';code.value=data.code;output.hidden=false;
    $('.crew-code b').textContent='Код для «'+extra.name+'»';
   }else if(action==='revoke'){hideCode();note.textContent='Доступ отозван.';}
   if(note.dataset.error){note.textContent='';delete note.dataset.error;}
   if(action==='create')note.textContent='';
   render(data);
  }catch(e){
   if(!active())return;
   note.dataset.error='1';note.textContent=e.notice||'Не удалось обновить команду. Нажмите «Обновить».';
   $('.crew-time').textContent='Нет свежих данных';
  }finally{busy=false;buttons.forEach(el=>el.disabled=false);}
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

// Send only work statuses after opt-in. Pending records survive a network failure.
export function staffReports(log,sync,access,notify){
 if(!access?.activity||!access.membership)return ()=>{};
 const cursor='crewCursor.'+access.membership;
 let timer,running=false,dirty=false;
 function schedule(ms=400){
  dirty=true;
  if(!running&&!timer)timer=setTimeout(()=>{timer=null;void flush();},ms);
 }
 async function flush(){
  running=true;dirty=false;
  try{
   const sharing=sync.enabled(),from=log.get('syncFrom');
   const events=sharing?log.events().filter(e=>e.at>=from&&['manual','api','replied','interested','client','reset'].includes(e.kind)):[];
   const last=log.get(cursor);
   const start=last&&last.from===from?events.findIndex(e=>e.eid===last.eid)+1:0;
   let pos=start;
   do{
    const batch=events.slice(pos,pos+100);
    await access.activity({sharing,events:batch});
    if(sync.enabled()!==sharing||log.get('syncFrom')!==from){dirty=true;break;}
    if(batch.length)log.put(cursor,{from,eid:batch.at(-1).eid});
    pos+=batch.length;
   }while(pos<events.length);
   if(sharing)notify('Отчёт передан руководителям.');
  }catch{notify('Отчёт пока не доставлен. Повторим автоматически.');running=false;schedule(12000);return;}
  running=false;if(dirty)schedule();
 }
 return schedule;
}
