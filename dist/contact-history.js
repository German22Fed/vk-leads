import {nicheOf} from './analytics.js?v=11.63';
import {nicheFor} from './personal-fit.js?v=11.62';
import {launchParams} from './team-recorder.js?v=11.59';
import {DAY,dayStart} from './team-stats.js?v=11.58';
const contacts=['sent','replied','interested','client','declined'];
const labels={sent:'Написали',replied:'Ответили',interested:'Есть интерес',client:'Клиент',declined:'Отказ',hidden:'Не подходит'};
const sources={manual:'Отметка об отправке',box:'Окно VK · успешный результат',api:'Отправка через VK API',desktop:'Выявлено помощником',result:'По статусу ответа',archive:'Из сохранённой карточки'};
const valid=id=>Number.isSafeInteger(id)&&id>0;
const text=s=>String(s||'').trim().slice(0,200);
export function note(book,id,kind,at,g={},via=''){
 if(!valid(id)||g.demo)return;
 if(kind==='reset'||kind==='new'||kind==='opened'){delete book[id];return;}
 const old=book[id];
 const status=kind==='api'||kind==='box'||kind==='manual'?'sent':kind;
 if(!contacts.includes(status)&&!(old&&status==='hidden'))return;
 const source=via||(kind==='api'||kind==='box'||kind==='manual'?kind:'result');
 book[id]={id,name:text(g.name)||old?.name||'',status,at:old?.at||at||0,source:old?.source||source};
}
export function recover(events,rows,progress,local){
 const book={},cards=new Map(rows.filter(g=>!g.demo).map(g=>[g.id,g]));
 for(const e of events.filter(e=>valid(e?.gid)&&valid(e.at)).sort((a,b)=>a.at-b.at)){
  if(['manual','api','box','replied','interested','client','reset','opened','hidden'].includes(e.kind))
   note(book,e.gid,e.kind,e.at,cards.get(e.gid));
 }
 // Never assign another VK user's unscoped archive to a launch account.
 if(local)for(const [key,p] of Object.entries(progress)){
  const id=Number(key),g=cards.get(id);
  if(p?.demo||!contacts.includes(p?.status))continue;
  const proof=g?.desktopProof;
  note(book,id,p.declined?'declined':p.status,proof?.at||p.contactAt||0,g,proof?'desktop':'archive');
 }
 return book;
}
export function selectHistory(book,query='',days=0,stage='',now=Date.now()){
 const from=days?dayStart(now)-(days-1)*DAY:0;
 const q=query.toLowerCase().trim().replace(/^((https?:\/\/)?(m\.)?vk\.(ru|com)\/)?(?:club|public)(?=\d)/,'');
 return Object.values(book).filter(x=>valid(x?.id)&&Object.hasOwn(labels,x.status)&&
   (!stage||x.status===stage||stage==='answers'&&['replied','interested','client','declined'].includes(x.status)||stage==='engaged'&&['interested','client'].includes(x.status))&&(!days||x.at>=from&&x.at<=now)&&
   (!q||text(x.name).toLowerCase().includes(q)||String(x.id).includes(q)))
   .sort((a,b)=>b.at-a.at||b.id-a.id);
}
const fmt=new Intl.DateTimeFormat('ru-RU',{timeZone:'Europe/Moscow',year:'numeric',month:'short',day:'numeric',hour:'2-digit',minute:'2-digit'});
export function createHistory(win,read,write,getRows,progress,esc,change){
 const scope=launchParams(win.location)?.get('vk_user_id')||'local';
 const key='leads.contacts.1.'+scope;
 const root=win.document.getElementById('historyView');
 const el=id=>root.querySelector('#'+id);
 let book=read(key,null),page=1,lastHTML="";
 if(!book||typeof book!=='object'||Array.isArray(book)){
  const events=[];
  const today=dayStart(Date.now());
  for(let i=0;i<30;i++){
   const list=read('leads.analytics.1.'+scope+'.'+(today-i*DAY),[]);
   if(Array.isArray(list))for(const e of list)events.push(e);
  }
  book=recover(events,getRows(),progress,scope==='local');
  if(Object.keys(book).length)write(key,book);
 }
 let niche='';
 const tag=el('historyNiche');
 tag.onclick=()=>{niche='';page=1;draw();};
 function openReport(days,stage,filter){
  niche=filter;page=1;
  el('historyDays').value=days;el('historyStage').value=stage;el('historyQuery').value='';
  win.document.querySelector('[data-view="history"]').click();
  win.scrollTo({top:0,behavior:'instant'});
 }
 function record(g,source){
  if(g.demo||!valid(g.id))return;
  const firstNiche=book[g.id]?.niche||nicheFor(g);
  const via=source==='box'?'box':source==='desktop'?'desktop':source==='api'?'api':g.status==='sent'?'manual':'result';
  note(book,g.id,g.declined?'declined':g.status,g.statusUpdatedAt,g,via);
  if(book[g.id])book[g.id].niche=firstNiche;
  write(key,book);
 }
 const options=selected=>Object.entries(labels).map(([v,label])=>'<option value="'+v+'" '+(v===selected?'selected':'')+'>'+label+'</option>').join('');
 el('historyStage').insertAdjacentHTML('beforeend',options(''));
 const size=25;
 function draw(){
  const rows=selectHistory(book,el('historyQuery').value,Number(el('historyDays').value),el('historyStage').value).filter(x=>!niche||nicheOf(x)===niche);
  tag.hidden=!niche;tag.textContent=niche+' ×';
  const pages=Math.max(1,Math.ceil(rows.length/size));
  page=Math.min(pages,Math.max(page,1));
  const ids=new Set(getRows().filter(g=>!g.demo).map(g=>g.id));
  const answers=rows.filter(x=>['replied','interested','client','declined'].includes(x.status)).length;
  el('historyTotals').textContent='Получателей · '+rows.length+'     Ответили · '+answers+'     Клиентов · '+rows.filter(x=>x.status==='client').length;
  const html=rows.slice((page-1)*size,page*size).map(x=>{
   const name=esc(text(x.name)||'Сообщество '+x.id);
   const date=valid(x.at)&&x.at<8640000000000000?fmt.format(x.at)+' МСК':'Дата неизвестна';
   const status=ids.has(x.id)?'<select data-stage="'+x.id+'" aria-label="Статус · '+name+'">'+options(x.status)+'<option value="new">Сбросить отметку</option></select>':'<b>'+labels[x.status]+'</b>';
   return '<article><div><strong>'+name+'</strong><small>club'+x.id+' · '+date+'</small><small>'+esc(sources[x.source]||sources.archive)+'</small></div>'+status+
    '<a class="secondary" data-lead-id="'+x.id+'" href="https://vk.ru/im?sel=-'+x.id+'" target="_blank" rel="noopener noreferrer">Диалог VK ↗</a></article>';
  }).join('')||'<p class="historyEmpty">'+(Object.keys(book).length?'Нет совпадений. Измените период или условия поиска.':'Здесь появятся получатели после отправки через VK API, отметки «Уже написал» или подтверждения в помощнике.')+'</p>';
  if(lastHTML!==html){
   el('historyRows').innerHTML=html;lastHTML=html;
  }
  el('historyPrev').disabled=page===1;el('historyNext').disabled=page===pages;
  el('historyPage').textContent=page+' / '+pages;
  el('historyPager').hidden=pages===1;
 }
 el('historyQuery').oninput=el('historyDays').onchange=el('historyStage').onchange=()=>{page=1;draw();};
 el('historyPrev').onclick=()=>{page--;draw();};
 el('historyNext').onclick=()=>{page++;draw();};
 el('historyRows').onchange=e=>{
  const id=Number(e.target.dataset.stage),g=getRows().find(g=>g.id===id);
  if(!g||!book[id])return;
  const v=e.target.value;
  if(v==='new'&&!win.confirm('Убрать получателя из истории и сбросить статус?')){e.target.value=book[id].status;return;}
  change(g,v);
 };
 win.addEventListener('storage',e=>{if(e.key===key||e.key===null){book=read(key,{})||{};if(!root.hidden)draw();}});
 win.addEventListener('leads-clear',()=>{book={};try{win.localStorage.removeItem(key);}catch{}});
 return {record,draw,scope,openReport,entries:()=>selectHistory(book)};
}
