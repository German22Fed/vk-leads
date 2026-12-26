import {DAY,dayStart} from './team-stats.js?v=11.58';
import {recorder} from './team-recorder.js?v=11.59';
import {nicheFor} from './personal-fit.js?v=11.62';

const tally=()=>({total:0,answers:0,interest:0,clients:0,declined:0,pending:0,hidden:0});
function add(t,x){
 t.total++;
 if(x.status==='sent')t.pending++;
 else if(x.status==='hidden')t.hidden++;
 else t.answers++;
 if(x.status==='interested'||x.status==='client')t.interest++;
 if(x.status==='client')t.clients++;
 if(x.status==='declined')t.declined++;
}
const percent=new Intl.NumberFormat('ru-RU',{style:'percent',maximumFractionDigits:1});
export const pct=(n,total)=>total?percent.format(n/total):'—';
export function nicheOf(x){
 return x.niche||(x.name?nicheFor({name:x.name}):'Другие');
}
// The cohort day is the first contact mark. A later outcome stays with that cohort.
export function report(rows,days,now=Date.now()){
 const totals=tally(),niches=new Map(),daily=new Map(),seen=new Set();
 const today=dayStart(now),start=days?today-(days-1)*DAY:0;
 if(days)for(let d=start;d<=today;d+=DAY)daily.set(d,tally());
 let unknown=0;
 for(const x of rows){
  if(!Number.isSafeInteger(x?.id)||x.id<1||seen.has(x.id)||x.demo||
    !['sent','replied','interested','client','declined','hidden'].includes(x.status))continue;
  const dated=Number.isSafeInteger(x.at)&&x.at>0;
  if((dated&&x.at>now)||(days&&(!dated||x.at<start)))continue;
  seen.add(x.id);add(totals,x);
  const name=nicheOf(x);
  if(!niches.has(name))niches.set(name,{name,...tally()});
  add(niches.get(name),x);
  if(!dated){unknown++;continue;}
  const at=dayStart(x.at);
  if(!daily.has(at))daily.set(at,tally());
  add(daily.get(at),x);
 }
 const byNiche=[...niches.values()].sort((a,b)=>b.clients-a.clients||b.interest-a.interest||
   (b.answers-b.declined)-(a.answers-a.declined)||b.total-a.total||a.name.localeCompare(b.name,'ru'));
 return {totals,byNiche,daily:[...daily.entries()].sort((a,b)=>b[0]-a[0]),unknown};
}
export function activity(events,days,now){
 const first=dayStart(now)-(days-1)*DAY;
 const counts={visit:0,search:0,draft:0};
 for(const e of events)if(e&&Number.isSafeInteger(e.at)&&e.at>=first&&e.at<=now&&Object.hasOwn(counts,e.kind))counts[e.kind]++;
 return counts;
}
const fmt=new Intl.DateTimeFormat('ru-RU',{timeZone:'Europe/Moscow',day:'numeric',month:'short',year:'2-digit'});
const metrics=[
 ['total','Написали',''],['answers','Ответили','answers'],['interest','Проявили интерес','engaged'],
 ['clients','Стали клиентами','client'],['declined','Отказали','declined'],['pending','Без ответа','sent']
];
function table(rows,label,esc){
 return '<div class="reportScroll"><table><thead><tr><th>'+label+'</th><th>Написали</th><th>Ответили</th><th>Интерес</th><th>Отказы</th><th>Клиенты</th><th>В клиенты</th></tr></thead><tbody>'+
 rows.map(([name,t,idx])=>'<tr><th scope="row">'+(idx==null?esc(name):'<button type="button" class="reportNiche" data-niche="'+idx+'">'+esc(name)+' ↗</button>')+'</th><td>'+t.total+'</td><td>'+t.answers+'</td><td>'+t.interest+'</td><td>'+t.declined+'</td><td>'+t.clients+'</td><td>'+pct(t.clients,t.total)+'</td></tr>').join('')+'</tbody></table></div>';
}
export function createAnalytics(win,history,read,esc){
 const root=win.document.getElementById('analyticsView');
 const period=root.querySelector('#reportDays'),body=root.querySelector('#reportBody');
 let niches=[],last='';
 // The helper has no team UI. Its usage counters stay in its local profile.
 if(win.localLeads){
  const local=recorder(win);
  const visit=()=>{if(!win.document.hidden)local.visit();};
  visit();win.document.addEventListener('visibilitychange',visit);
  win.addEventListener('leads-clear',()=>local.clear());
  win.addEventListener('leads-action',e=>{if(e.detail.kind==='draft')local.record('draft',e.detail.gid);});
  win.document.addEventListener('click',e=>{if(e.isTrusted&&e.target.closest('#searchBtn,#cloudRefresh,#runSearch'))local.record('search');},true);
 }
 function draw(){
  const now=Date.now(),days=Number(period.value);
  const rows=history.entries(),data=report(rows,days,now),t=data.totals;
  niches=data.byNiche;
  const events=[];
  if(days)for(let i=0;i<days;i++){
   const batch=read('leads.analytics.1.'+history.scope+'.'+(dayStart(now)-i*DAY),[]);
   if(Array.isArray(batch))for(const e of batch)events.push(e);
  }
  const a=activity(events,days,now);
  const cards=metrics.map(([key,label,stage])=>'<button type="button" data-report-stage="'+stage+'" '+(!t[key]?'disabled':'')+'><span>'+label+'</span><strong>'+t[key]+'</strong><small>'+(key==='total'?'всего':pct(t[key],t.total))+'</small></button>').join('');
  let html='<div class="reportMetrics">'+cards+'</div>';
  if(days)html+='<p class="reportUsage">Визиты <b>'+a.visit+'</b> · Поиски <b>'+a.search+'</b> · Запросы диалога <b>'+a.draft+'</b></p>';
  if(!t.total)html+='<div class="reportEmpty"><h2>Нет контактов за этот период</h2><p>'+(rows.length?'Выберите другой период или «За всё время».':'После отправки в VK нажмите «Уже написал». Подтверждённые приложением отправки появятся автоматически.')+'</p></div>';
  else{
   html+='<p>Нажмите на показатель или нишу, чтобы увидеть получателей в истории. Ответы включают отказы, интерес включает клиентов. Проценты считаем от всех получателей.'+(t.hidden?' Со статусом «Не подходит» — '+t.hidden+'.':'')+'</p>'+
    '<h2>Результаты по нишам</h2>'+table(niches.map((n,i)=>[n.name,n,i]),'Ниша',esc);
   if(data.daily.length)html+='<h2>По дням первого контакта</h2>'+table(data.daily.map(([d,row])=>[fmt.format(d),row]),'Дата',esc);
   if(data.unknown)html+='<p>Без даты первого контакта — '+data.unknown+'. Эти записи входят только в общие итоги и отчёт по нишам за всё время.</p>';
  }
  if(days)html+='<p>Визит учитывается при первом входе за день или после перерыва в 30 минут. Запрос диалога не подтверждает отправку. Журнал активности хранится до 30 дней.</p>';
  if(html!==last){body.innerHTML=html;last=html;}
 }
 body.onclick=e=>{
  const b=e.target.closest('button');
  if(!b||b.disabled)return;
  history.openReport(period.value,b.dataset.reportStage||'',niches[b.dataset.niche]?.name||'');
 };
 period.onchange=draw;
 win.addEventListener('storage',e=>{if(!root.hidden&&(!e.key||e.key.startsWith('leads.')))draw();});
 win.document.addEventListener('visibilitychange',()=>{if(!win.document.hidden&&!root.hidden)draw();});
 return {draw};
}
