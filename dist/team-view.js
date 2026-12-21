import {localReport,actions} from './team-stats.js?v=11.58';
const fmt=(at,full=true)=>new Date(at).toLocaleString('ru-RU',{timeZone:'Europe/Moscow',day:'2-digit',month:'2-digit',...(full?{hour:'2-digit',minute:'2-digit'}:{})});
function table(headers,rows){
 return '<div class="tscroll"><table><thead><tr>'+headers.map(t=>'<th>'+t+'</th>').join('')+'</tr></thead><tbody>'+rows.map(r=>'<tr>'+r.map(v=>'<td>'+v+'</td>').join('')+'</tr>').join('')+'</tbody></table></div>';
}
export function renderReport(node,sources,days=1,selected=0,admin=false){
 const now=Date.now(), ids=[...new Set(sources.map(s=>s.person))];
 const devices=sources.filter(s=>!selected||s.person===selected);
 const events=devices.flatMap(d=>d.events.map(e=>({...e,person:d.person,name:admin?'VK '+d.person:'Вы',label:d.label+' · '+d.device.slice(0,6)}))).sort((a,b)=>a.at-b.at);
 const report=list=>localReport(list,days,now,'');
 const {totals:t,daily,history}=report(events);
 const cols=['Входы','Диалоги','Написали','Ответы','Интерес','Клиенты'];
 const nums=x=>[x.visits,x.drafts,x.sent,x.replied,x.interested,x.clients];
 const periods=[[1,'Сегодня'],[-1,'Вчера'],[7,'7 дней'],[30,'30 дней']];
 const buttons=periods.map(([v,label])=>'<button type="button" aria-pressed="'+(v===days)+'" data-days="'+v+'">'+label+'</button>').join('');
 const people=ids.filter(id=>!selected||id===selected).map(id=>{
   const rows=events.filter(e=>e.person===id);
   return ['<a href="https://vk.ru/id'+id+'" target="_blank" rel="noreferrer">VK '+id+'</a>',...nums(report(rows).totals),rows.length?fmt(rows.at(-1).at):'—'];
 });
 node.innerHTML='<div class="tbar">'+buttons+'</div>'+
 (admin?'<select aria-label="Сотрудник"><option value="0">Вся команда</option>'+ids.map(id=>'<option value="'+id+'" '+(selected===id?'selected':'')+'>VK '+id+'</option>').join('')+'</select>':'')+
 '<div class="tmetrics">'+nums(t).map((v,i)=>'<div><span>'+cols[i]+'</span><strong>'+v+'</strong></div>').join('')+'</div>'+
 '<p>Поисков '+t.searches+' · Сохранено '+t.saved+' · Скрыто '+t.hidden+'</p>'+
 '<p class="tnote">Ручные отметки «Написал» · '+t.manual+'<br>Подтверждения API по данным приложения · '+t.api+'<br>«Диалоги» учитывают нажатие на переход. В «Написали» каждое сообщество учитывается один раз за период. Доставка и прочтение не проверяются.</p>'+
 (admin?'<h3>Сотрудники</h3>'+table(['Профиль',...cols,'Активность за 30 дней'],people)+
 '<h3>Устройства</h3>'+table(['VK ID','Установка','Входы','Написали','Отчёт на'],devices.map(d=>{const x=report(d.events).totals;return [d.person,d.label+' · '+d.device.slice(0,6),x.visits,x.sent,fmt(d.at)]})): '')+
 (daily.length>1?'<h3>По дням · МСК</h3>'+table(['Дата',...cols],daily.reverse().map(d=>[fmt(d.day,false),...nums(d)])):'')+
 '<h3>Последние действия · МСК</h3>'+(history.length?table(['Время',...(admin?['Сотрудник','Устройство']:[]),'Действие','Сообщество'],history.map(e=>[fmt(e.at),...(admin?[e.name,e.label]:[]),actions[e.kind],e.gid?'<a href="https://vk.ru/club'+Number(e.gid)+'" target="_blank" rel="noreferrer">'+Number(e.gid)+'</a>':'—'])):'<p>За этот период действий нет.</p>')+
 '<p>Вход считается после 30 минут бездействия или с началом нового дня по Москве. Отображается до 60 последних действий. Установка соответствует хранилищу браузера или приложения на устройстве.</p>';
 const draw=(d,s)=>renderReport(node,sources,d,s,admin);
 for(const btn of node.querySelectorAll('[data-days]'))btn.onclick=()=>draw(Number(btn.dataset.days),selected);
 const pick=node.querySelector('select');if(pick)pick.onchange=()=>draw(days,Number(pick.value));
}
