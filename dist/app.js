import {createAnalytics} from './analytics.js?v=11.63';
import {createHistory} from './contact-history.js?v=11.78';
import {learnNiches,personalize} from './personal-fit.js?v=11.62';
import {shortIntro as defaultIntro,responseStats,resultsByTrade} from './lead-priority.js?v=11.60';
import {reconcileProgress,currentSnapshotRows,pageSlice,rememberProgress,personalArchive,mergeHostedSnapshot} from './feed-performance.js?v=11.62';
import {VkConnection,errorText,deadline,isVkHost} from './vk-connection.js?v=11.57';
import {prepareConversation,copyPreparedText} from './message-flow.js?v=11.79';
import {makeQuickAction,messageMode,quickEligible,boxEligible} from './quick-send.js?v=11.79';
import {getBridge} from './vk-start.js?v=11.57';
import {initCollector,collectorRequest} from './collector-ui.js?v=11.57';
import {SNAPSHOT_DB} from './feed-transport.js?v=11.57';
import {initHostedFeed,syncPeriodButtons,syncFeedCount} from './hosted-feed.js?v=11.83';
const hostedFeed=location.hostname==='german22fed.github.io';
import {migratePortfolio,migrateOfferPrice,DEFAULT_TEMPLATE,parseGroups,score,mergeGroups,filterGroups,hourlyOptions,messageFor,dialogUrl,normalizeGroup,timeWindow,creationTimestamp,searchPlan} from './core.js?v=11.61.1';
import {groupRows,isUsableGroup,isClientFitGroup,isLeadFitGroup} from './vk-data.js?v=11.60';
const CONFIGURED_APP_ID=54829568;
const $=id=>document.getElementById(id), esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const safeImage=s=>{try{return new URL(s).protocol==='https:'?esc(s):'';}catch{return '';}};
const dateFormatter=new Intl.DateTimeFormat('ru-RU',{day:'numeric',month:'short',hour:'2-digit',minute:'2-digit',timeZone:'Europe/Moscow'});
const date=n=>Number.isFinite(n)?dateFormatter.format(n)+' МСК':'—';
let toastTimer,view='discover',mode='live',busy=false,runCancelled=false,autoTimer,autoFeedShown=false,freshFilter=false,snapshotMode=false,freshSessionIds=new Set(),freshObservationStartedAt=0,lastSearchAt=0,lastDialogOpenAt=0;
let startAutoSearch=()=>{};
let hostedSearch=null;
const quick=makeQuickAction();
let quickMode='manual',probeNumber=0,quickInfo='';
const auth = new VkConnection({getBridge,onChange:state=>{
 renderConnection();
 if(state.status==='connected'||state.status==='error')void checkMessaging();
 if(state.status==='connected')window.dispatchEvent(new Event('team-vk-ready'));
 if(state.status==='connecting'){probeNumber++;probing=false;quickMode='manual';quickInfo='';showMessagingMode();render();}
}});
window.addEventListener('team-store',e=>{
 const {key,value,done}=e.detail;
 if(!auth.connected||!/^vl59_(owner|[a-f0-9]{16}_[0-9]{1,2})$/.test(key)||typeof value!=='string'||value.length>3850)return;
 done(auth.call('storage.set',{key,value}).then(r=>{if(r!==1)throw Error('storage');}));
});
const scopedKey=key=>(window.leadsAccess?.prefix||'')+key;
const read=(key,fallback)=>{try{return JSON.parse(localStorage.getItem(scopedKey(key)))??fallback;}catch{return fallback;}};
function write(key,data){try{localStorage.setItem(scopedKey(key),JSON.stringify(data));return true;}catch{toast('Не удалось сохранить данные в браузере. Сделайте экспорт базы.');return false;}}
let settings=read('radar.settings',{}), template=read('radar.template',DEFAULT_TEMPLATE);
if(typeof template!=='string'||!template.trim())template=DEFAULT_TEMPLATE;
if(!read('radar.portfolio.244555165',false)){
 const updated=migratePortfolio(template);
 if(updated===template||write('radar.template',updated))write('radar.portfolio.244555165',true);
 template=updated;
}
if(read('radar.template.version','')!=='grm-studio-1500-v2'){template=migrateOfferPrice(template);write('radar.template',template);write('radar.template.version','grm-studio-1500-v2');}
function signedLetter(text,sender){
 if(!sender)return text;
 const name=String(sender.name||'').replace(/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069{}<>]/g,'').trim().slice(0,60);
 const intro=!name?'Я из команды GRM Studio.':sender.manager?
  'Меня зовут '+name+', я профессиональный дизайнер и руководитель команды GRM Studio.':
  'Меня зовут '+name+', я дизайнер команды GRM Studio.';
 const closing=sender.sex===1?'Буду рада сотрудничеству!':sender.sex===2?'Буду рад сотрудничеству!':'Предлагаю обсудить сотрудничество!';
 return text.replace(/^Меня зовут [^,\n]+, я (?:профессиональный дизайнер и руководитель|дизайнер) команды GRM Studio\.|^Я из команды GRM Studio\./m,()=>intro)
  .replace(/^Здравствуйте! Я Герман из GRM Studio\./,()=>name?'Здравствуйте! Я '+name+' из GRM Studio.':'Здравствуйте! Я из команды GRM Studio.')
  .replace(/Буду рада? сотрудничеству!|Предлагаю обсудить сотрудничество!/,()=>closing)
  .replaceAll('{sender}',()=>name||'команда GRM Studio');
}
function shortIntro(g){return signedLetter(defaultIntro(g),window.leadsAccess?.sender);}
function applySender(){
 const sender=window.leadsAccess?.sender;
 if(!sender)return;
 const before=template;
 template=signedLetter(template,sender);
 if(view==='templates'&&$('templateText').value===before)$('templateText').value=template;
 const note=$('senderNote');
 note.hidden=false;
 note.textContent=(sender.name?'Имя из VK — '+sender.name+'. ':'Имя из VK пока недоступно. ')+
  'В своём шаблоне используйте {sender} для имени отправителя и {name} для названия сообщества.';
}
applySender();
window.addEventListener('leads-profile',applySender);
const isVerifiedGroup=g=>isLeadFitGroup(g)&&Number.isFinite(g?.verifiedAt);
const isFreshLead=g=>isVerifiedGroup(g)&&Number.isFinite(g?.members)&&g.members<=10000;
let live=read('radar.live',[]);if(!Array.isArray(live))live=[];live=live.filter(g=>isVerifiedGroup(g)||(isUsableGroup(g)&&(g.saved||g.status&&g.status!=='new')));
const storedProgress=read('radar.leadState',{});
const progressState=storedProgress&&typeof storedProgress==='object'&&!Array.isArray(storedProgress)?storedProgress:{};rememberProgress(progressState,live);live=personalArchive(live);
const demo=[];
let currentPage=1,pageCriteria='',visibleIds=new Set(),lastCardsHTML='';
let serverConnected=false,hostedSnapshotUpdatedAt=0;let hostedSnapshotIds=new Set();
function restoreViewport(viewport){
 const apply=()=>{try{if(Math.abs(window.scrollX-viewport.x)>1||Math.abs(window.scrollY-viewport.y)>1)window.scrollTo({left:viewport.x,top:viewport.y,behavior:'auto'});}catch{};if(viewport.focusId){const el=document.getElementById(viewport.focusId);if(el&&el!==document.activeElement)try{el.focus({preventScroll:true});}catch{}}};
 apply(); // A deferred scroll here can override the next tap or a new scroll gesture.
}
const groups=()=>mode==='demo'?demo:hostedFeed&&view==='discover'?
  currentSnapshotRows(live,hostedSnapshotIds,hostedSnapshotUpdatedAt).filter(g=>isLeadFitGroup(g)&&
    Number.isFinite(g.verifiedAt)&&Number.isFinite(g.observation?.wallCheckedAt)&&
    !g.observation.wallError&&(!hostedSnapshotUpdatedAt||Date.now()-hostedSnapshotUpdatedAt<=6*3600000)):
  live;
const persist=()=>{if(mode==='demo')return;reconcileProgress(progressState,read('radar.leadState',{}));rememberProgress(progressState,live);if(write('radar.leadState',progressState))write('radar.live',personalArchive(live));};
window.addEventListener('storage',event=>{if(event.key!==scopedKey('radar.leadState'))return;reconcileProgress(progressState,read('radar.leadState',{}));rememberProgress(progressState,live);render();});
function toast(s){$('toast').textContent=s;$('toast').classList.add('show');clearTimeout(toastTimer);toastTimer=setTimeout(()=>$('toast').classList.remove('show'),5000);}
function filters(){return {view,businessOnly:view==='discover'&&$('businessOnly').checked,noAvatar:view==='discover'&&$('noAvatar').checked,focusOnly:view==='discover'&&$('focusOnly').checked,groupNames:$('groupNames').checked,query:$('filterQuery').value.trim(),onlyNew:$('onlyNew').checked,needsDesign:$('needsDesign').checked,startingOnly:$('startingOnly').checked,exact:$('exact').checked,canMessage:$('canMessage').checked,period:$('period').value,dateBasis:$('dateBasis').value,minHours:$('minHours').value,maxHours:$('maxHours').value,allowDemo:mode==='demo',sort:$('sort').value};}
const statuses={new:'Не обработано',opened:'Диалог открыт',sent:'Предложение отправлено',replied:'Ответили',declined:'Отказ',interested:'Есть интерес',client:'Клиент',hidden:'Не подходит'};
const contactHistory=createHistory(window,read,write,()=>live,progressState,esc,setStatus);
const personalReport=createAnalytics(window,contactHistory,read,esc);
function nicheStats(model){
 const pct=(n,total)=>total?Math.round(100*n/total)+'%':'—';
 const rows=model.stats.map(b=>'<tr><th scope="row">'+esc(b.name)+(b.boost?' <span class="lift">↑ выше</span>':'')+'</th><td>'+b.sent+'</td><td>'+b.replies+' <small>'+pct(b.replies,b.sample)+'</small></td><td>'+b.declined+'</td><td>'+b.interest+'</td><td>'+b.clients+' <small>'+pct(b.clients,b.sample)+'</small></td></tr>').join('');
 return '<details class="nicheStats"><summary>Какие ниши отвечают и заказывают</summary>'+
  (rows?'<div><table><thead><tr><th>Ниша</th><th>Написали</th><th>Ответили</th><th>Отказы</th><th>Интерес</th><th>Клиенты</th></tr></thead><tbody>'+rows+'</tbody></table></div>':'')+
  '<p>После отправки нажмите «Уже написал». В разделах «История» и «В работе» отмечайте «Ответили», «Отказ», «Есть интерес» или «Клиент». Для заказа достаточно выбрать «Клиент». Каждый получатель учитывается один раз. Клиенты входят в число ответивших и заинтересованных.</p>'+
  '<p>Проценты считаем без отправок, которые ждут ответа меньше суток. Сейчас в ожидании — '+model.waiting+'. Для приоритета нужно минимум три учтённых контакта в нише. Из них хотя бы два ответа без отказа или один заказ. Отказы не повышают рейтинг ниши. После пяти учтённых контактов с похожим оформлением и способом продаж учитываем их результаты отдельно. Учитываем долю ответов и заказов относительно вашего среднего. Заказ весит больше ответа.</p></details>';
}
function showPersonal(model,matches){
 const box=$('personalInfo');
 box.hidden=!model;
 if(!model)return;
 const count=matches.size;
 const active=new Set(matches.values());
 const top=model.leaders.filter(b=>active.has(b)).slice(0,3);
 const caption=count?'Ваши перспективные ниши · '+top.map(b=>esc(b.name)).join(', '):model.leaders.length?'В этом периоде нет совпадений с вашими лучшими нишами':'Подбор учится на ваших отметках';
 const detail=count?'Совпадений в подборке — '+count+'. Сравниваем проекты одного уровня приоритета.':model.leaders.length?'Выше проекты с доступными сообщениями и признаками продаж.':'Отмечайте ответы и клиентов в разделе «В работе». Пока данных мало, выше активные бизнесы.';
 const html='<strong>'+caption+'</strong><span>'+detail+'</span>';
 if(box.innerHTML!==html)box.innerHTML=html;
}
function outcomes(rows,model){
 const stats=responseStats(rows);
 const byTrade=resultsByTrade(rows);
 const summary=byTrade.length?'<details><summary>Результаты по направлениям</summary>'+byTrade.map(s=>'<div><strong>'+esc(s.trade)+'</strong> · написали '+s.sent+' · ответили '+s.replied+' · клиенты '+s.clients+'</div>').join('')+'</details>':'';
 return '<b>Результаты по вашим отметкам</b>'+nicheStats(model)+['focus','other'].map(key=>{
   const s=stats[key],pct=s.sent?' · '+Math.round(s.answers*100/s.sent)+'% ответов':'';
   return '<div><strong>'+(key==='focus'?'В первую очередь':'Остальные')+'</strong> · написали '+s.sent+' · ответили '+s.answers+' · есть интерес '+s.interest+' · клиенты '+s.clients+pct+'</div>';
 }).join('')+summary+'<small>Подбор использует сохранённые отметки в этом браузере. Переписка VK не читается. Клиенты входят в число заинтересованных и ответивших. Открытие чата не считается отправкой.</small>';
}
function priorityPanel(g,s,match,insight){
 const hint=g.declined?'Отказ · учтён в подборе':insight;
 const reason=match?'<div class="matchedNiche">↑ '+esc(match.name)+' · ответили '+match.replies+' из '+match.sample+' · клиентов '+match.clients+'</div>':'';
 const bare=g.avatar===false&&s.tier==='early';
 const label={request:'Возможный запрос на дизайн',focus:'В первую очередь',review:'Проверить вручную',early:bare?'На старте':'Мало данных',closed:'Сообщения закрыты'}[s.tier];
 const tags=bare&&s.trade?esc(s.trade)+' · Пока нет аватара':bare?'Аватарка не загружена'+(g.posts===0?' · Нет публикаций':''):s.tier==='early'?'Пока мало признаков работающего бизнеса':s.reasons.slice(0,2).map(esc).join(' · ')||'Недостаточно данных';
 const stage=view==='pipeline'?'<select class="statusselect stage" aria-label="Статус работы с сообществом">'+Object.entries(statuses).map(([v,t])=>'<option value="'+v+'" '+(v===(g.declined?'declined':g.status)?'selected':'')+'>'+t+'</option>').join('')+'</select>':'';
 return reason+'<div class="priority '+(s.focus?'isFocus':'isReview')+'">'+label+'<b>'+(bare?'Нужна проверка':s.value+' / 100')+'</b></div><div class="evidence">'+tags+(hint?'<br><b>'+esc(hint)+'</b>':'')+'</div><p class="reason">'+esc(s.suggestion)+(s.focus?' · '+esc(s.angle):'')+'</p>'+stage;
}
function render(){
 const historyOpen=view==='history',analyticsOpen=view==='analytics';
 $('analyticsView').hidden=!analyticsOpen;
 $('analyticsView').parentElement.classList.toggle('showAnalytics',analyticsOpen);
 $('historyView').hidden=!historyOpen;
 $('historyView').parentElement.classList.toggle('showHistory',historyOpen);
 if(analyticsOpen){personalReport.draw();return;}
 if(historyOpen){contactHistory.draw();return;}
 const viewport={x:window.scrollX,y:window.scrollY,focusId:document.activeElement?.id||''};
 const renderTime=Date.now(), all=groups();
 const discover=view==='discover',known=all.some(g=>g.canMessage===true);
 $('businessControl').style.display=discover?'':'none';
 $('focusControl').hidden=!discover;
 $('noAvatarControl').hidden=!discover;
 $('canMessage').disabled=!known;
 if(!known)$('canMessage').checked=false;
 $('messageFilterText').textContent=known?'Сообщения открыты':all.some(g=>g.canMessage==null)?'VK не подтвердил доступность сообщений':'Нет подтверждённых диалогов';
 const f=filters(),personal=discover&&mode==='live'&&f.sort==='personal';
 const model=personal||view==='pipeline'?learnNiches(progressState,renderTime):null;
 const baseList=filterGroups(all,f.sort==='personal'?{...f,sort:'score'}:f,renderTime);
 const eligible=freshFilter&&discover?baseList.filter(g=>freshSessionIds.has(g.id)):baseList;
 const {rows:list,matches,insights}=personal?personalize(eligible,model,renderTime):{rows:eligible,matches:new Map()};
 showPersonal(personal?model:null,matches);
 const focusCount=discover?(f.focusOnly?list.length:filterGroups(all,{...f,focusOnly:true,noSort:true},renderTime).length):0;
 $('focusCount').textContent=focusCount;
 $('noAvatarCount').textContent=discover?(f.noAvatar?list.length:filterGroups(freshFilter?all.filter(g=>freshSessionIds.has(g.id)):all,{...f,exact:false,noAvatar:true,noSort:true},renderTime).length):0;
 $('leadInsights').hidden=view!=='pipeline';
 if(view==='pipeline'){
  const box=$('leadInsights'),expanded=Array.from(box.querySelectorAll('details'),el=>el.open);
  box.innerHTML=outcomes(live,model);
  box.querySelectorAll('details').forEach((el,i)=>{el.open=!!expanded[i];});
 }
 if(hostedFeed)$('feedStatus').textContent=discover
  ?(personal?'Учитываем запись, заказы, оформление и доступность сообщений. По вашим отметкам учимся на похожих проектах.':f.noAvatar?'Только группы без аватарки по последней проверке VK.':f.sort==='launch'&&f.dateBasis==='appeared'&&!f.exact&&!f.focusOnly?'Сначала группы за последние 3 часа без аватарки. В каждом периоде выше те, у кого нет и обложки.':f.focusOnly?'Показаны только приоритетные проекты. Снимите флажок, чтобы вернуть всю подборку.':f.businessOnly?'Сначала те, кто принимает заказы или ведёт запись. Снимите «Бизнес и услуги», чтобы проверить остальные группы.': 'Выше проекты с признаками продаж и пробелами в оформлении. Баллы нужны для сортировки и не означают вероятность ответа.')
  :view==='pipeline'?'Меняйте статус на карточке после ответа. Результаты сохраняются на этом устройстве.':'Ваши сохранённые сообщества.';
 const criteria=JSON.stringify({...f,freshFilter});if(criteria!==pageCriteria){currentPage=1;pageCriteria=criteria;}
 const page=pageSlice(list,currentPage);currentPage=page.page;visibleIds=new Set(page.rows.map(g=>g.id));
 const created=f.dateBasis==='created',appeared=f.dateBasis==='appeared',byId=f.dateBasis==='id';
 $('recentTitle').textContent=byId?'Снимок последних ID':created?'Подтверждённая дата создания':appeared?'Свежие кандидаты по росту ID':'Первое обнаружение в базе';
 const range=timeWindow(f.period,Date.now(),f.minHours,f.maxHours);
 $('recentPill').textContent=byId?'Дата неизвестна':!f.period?(view==='discover'?'Последние 24 часа':'Все сохранённые'):range?date(range.from)+' — '+date(range.to):'Неверный период';
 $('customRange').hidden=byId||f.period!=='custom';
 $('period').disabled=byId;
 document.querySelectorAll('[data-period]').forEach(b=>{b.disabled=false;});
 const invalid=!byId&&timeWindow(f.period,Date.now(),f.minHours,f.maxHours)===null;
 document.querySelector('.recentIntro').textContent=byId?'Свежий снимок VK без подтверждённой даты создания.':'Интервал появления должен целиком попадать в выбранный период. «Сегодня» — с 00:00 по Москве. Это оценка по ID, не дата регистрации.';
 $('rangeError').hidden=!invalid;
 syncPeriodButtons(f.period);
 const periodCounts=new Map();
 if(hostedFeed)document.querySelectorAll('[data-cloud-period],[data-period]').forEach(b=>{
  b.dataset.label??=b.textContent;
  const period=b.dataset.cloudPeriod??b.dataset.period;
  if(f.period===period&&discover&&appeared&&!freshFilter)periodCounts.set(period,list.length);
  if(!periodCounts.has(period))periodCounts.set(period,filterGroups(all,{...f,view:'discover',dateBasis:'appeared',period,noSort:true},renderTime).length);
  b.textContent=b.dataset.label+' · '+periodCounts.get(period);
  b.title='Количество с вашими фильтрами. Обработанные карточки исключены. Время — наблюдение, не регистрация.';
 });
 if(hostedFeed&&view==='discover')syncFeedCount(list.length);
 renderHourlyOptions(all,f,renderTime);
 const unknown=all.filter(g=>creationTimestamp(g,mode==='demo')===null).length;
 $('creationNotice').textContent=snapshotMode&&f.dateBasis==='discovered'?'Свежий снимок VK загружен сейчас. После накопления наблюдений периоды будут показывать сообщества, появившиеся именно в выбранном интервале.':appeared?'Показаны кандидаты по переходу ID в доступное состояние. Это оценка новизны, не подтверждённая дата создания; ранее скрытая группа могла существовать раньше.':created?(mode==='demo'?'Демо: время создания вымышленное. Фильтры показывают, как будет работать подбор при наличии точных дат.':('Источник точного времени создания пока не подключён. Без подтверждённой даты: '+unknown+'.')):'Учитывается первое обнаружение в этой базе. Сообщество могло быть создано раньше.';
 if(byId)$('creationNotice').textContent='Показан свежий снимок VK. Точная дата создания неизвестна.';
 $('emptyTitle').textContent=appeared?'Подходящих новых сообществ пока нет':invalid?'Проверьте диапазон часов':created&&mode==='live'?'Нет подтверждённых дат в этом диапазоне':'В этом диапазоне сообществ не найдено';
 $('emptyText').textContent=f.noAvatar?'По этим условиям нет групп без аватарки. Снимите фильтр «Только без аватарки» или выберите другой период.':f.focusOnly?'Нет приоритетных проектов с выбранными условиями. Отключите «В первую очередь» или расширьте период.':hostedFeed&&view==='discover'?'Нет непросмотренных кандидатов под выбранные условия. Обработанные находятся в «В работе». Снимите фильтр оформления или выберите другой период. Обновление загружает последнюю проверку сборщика; новые карточки появляются после серверного сбора.':freshFilter&&view==='discover'?'Нажмите кнопку периода, чтобы обновить подбор. Повторы скрываются.':snapshotMode?'Измените направление поиска или повторите проверку VK.':appeared?'Нажмите «Найти подходящие сообщества» и оставьте Mini App открытым для наблюдения VK.':created&&mode==='live'?'Точная дата создания не подтверждена VK.':'Измените период или направление поиска.';
 $('totalStat').textContent=all.length;$('newStat').textContent=all.filter(g=>!g.seen&&g.status!=='hidden').length;$('newChip').textContent=$('newStat').textContent;$('matchStat').textContent=discover?focusCount:'—';$('workStat').textContent=all.filter(g=>!['new','hidden'].includes(g.status)).length;$('savedCount').textContent=all.filter(g=>g.saved).length;$('listCount').textContent=list.length;
 $('demoBanner').hidden=mode!=='demo';renderConnection();
 const cardsHTML=page.rows.map(g=>{const s=score(g,renderTime);const pic=g.avatar===false?'':safeImage(g.photo),cover=g.cover===false?'':safeImage(g.coverUrl);return `<article class="card" data-id="${g.id}"><div class="cover" style="background:${g.demo?g.bg:'#e8edf5'};color:${g.demo?g.ink:'#7d8ea8'}">${cover?`<img src="${cover}" alt="Обложка сообщества" loading="lazy" referrerpolicy="no-referrer">`:`<div class="coverart"><div>${esc(g.art||(g.cover===false?'Без обложки':'сообщество'))}<span>${esc(g.artSub||'ВКонтакте')}</span></div></div>`}${created&&creationTimestamp(g,mode==='demo')!==null?'<span class="newbadge">◷ ДАТА СОЗДАНИЯ'+(g.demo?' · ДЕМО':'')+'</span>':!g.seen?'<span class="newbadge">● НОВОЕ ДЛЯ ВАС</span>':''}<button class="bookmark ${g.saved?'selected':''}" data-action="save" aria-label="${g.saved?'Убрать из сохранённых':'Сохранить'}">${g.saved?'★':'☆'}</button></div><div class="cardbody"><div class="identity"><div class="avatar${g.avatar===false?' emptyAvatar':''}" ${g.demo?`style="background:${g.bg};color:${g.ink}"`:''}>${pic?`<img src="${pic}" alt="" loading="lazy" referrerpolicy="no-referrer">`:g.avatar===false?'<span aria-label="Нет аватарки">＋</span>':esc(g.monogram||g.name[0])}</div><div><h3 title="${esc(g.name)}">${esc(g.name)}</h3><p>${esc(g.category)} · ${esc(g.city)}</p></div></div><div class="numbers"><span>♧ <b>${g.members??'—'}</b> подписчиков</span><span>▤ <b>${g.posts??'—'}</b> поста / постов</span></div><div class="tags"><span class="tag good">✓ Данные VK проверены · ${date(g.verifiedAt)}</span>${g.observation?.appearance?.kind==='frontier_candidate'?'<span class="tag">Кандидат по росту ID · создание не подтверждено</span>':''}<span class="tag ${g.avatar===false?'missingAvatar':g.avatar?'good':''}">${g.avatar===false?'Без аватарки':g.avatar?'✓ Аватарка':'Аватарка не проверена'}</span><span class="tag ${g.cover?'good':''}">${g.cover===null?'?':g.cover?'✓':'−'} Обложка</span><span class="tag ${g.canMessage?'good':''}">${g.canMessage==null?'Сообщения не проверены':g.canMessage?'✓ Сообщения открыты':'− Сообщения закрыты'}</span></div>${priorityPanel(g,s,matches.get(g.id),insights?.get(g.id))}<div class="cardactions">${contactButtons(g)}${view==='pipeline'?'':'<button class="details" data-action="sent" title="Отметить отправку вручную и убрать из свежей ленты">Уже написал</button>'}<button class="details" data-action="details">Подробнее</button></div><div class="cardfoot"><span>${appeared?'Переход ID: '+date(g.observation.appearance.from)+' — '+date(g.observation.appearance.to):(created?'Создано':'Найдено')+' '+date(created?creationTimestamp(g,mode==='demo'):g.firstSeen)} · ${esc(statuses[g.status]||g.status)}</span><button data-action="hide">Не подходит</button></div></div></article>`;}).join('');
 if(cardsHTML!==lastCardsHTML){$('cards').innerHTML=cardsHTML;lastCardsHTML=cardsHTML;}
 $('feedPager').hidden=page.total===0;$('pageInfo').textContent=`${(page.page-1)*36+1}–${Math.min(page.page*36,page.total)} из ${page.total} · Страница ${page.page} из ${page.pages}`;
 $('prevPage').disabled=page.page<=1;$('nextPage').disabled=page.page>=page.pages;
 $('empty').hidden=list.length>0;restoreViewport(viewport);
}
function renderHourlyOptions(all,f,now){
 const box=$('hourExtras');
 if(!box)return;
 const info=!freshFilter&&hourlyOptions(all,f,now);
 box.hidden=!info||(!info.across&&!info.choices.length);
 if(box.hidden)return;
 const parts=[];
 if(info.choices.length){
   parts.push('<strong>Ещё в этом периоде</strong>');
   for(const c of info.choices)parts.push('<button type="button" data-more="'+c.key+'">+'+c.extra+' '+esc(c.label)+'</button>');
 }
 if(info.across){
   parts.push('<span>На границе двух периодов — '+info.across+'. Эти группы видны в подборке за 3 часа.</span>');
   if(f.period!=='3h')parts.push('<button type="button" data-more="3h">Показать все за 3 часа</button>');
 }
 const html=parts.join('');
 if(box.innerHTML!==html)box.innerHTML=html;
 box.onclick=e=>{
  const key=e.target.closest('button[data-more]')?.dataset.more;
  if(key==='3h')return selectPeriod('3h');
  if(!info.choices.some(c=>c.key===key))return;
  $(key).checked=false;render();
 };
}
function modal(title,html){$('modalTitle').textContent=title;$('modalBody').innerHTML=html;if(!$('modal').open)$('modal').showModal();}
// Keep a review per destination until a result is recorded. Bind it to the invitation.
const reviewAccess=window.leadsAccess;
const reviewKey='radar.pending.'+(reviewAccess?.membership||'local');
const reviewRows=new Map();
let reviewsCollapsed=false,selectedReview=0;
function saveReviews(){write(reviewKey,[...reviewRows.values()]);}
function applyPending(rows){
 const names=new Map([...reviewRows].map(([id,row])=>[id,row.name]));
 reviewRows.clear();
 for(const r of rows){
  if(Number.isSafeInteger(r.gid)&&r.gid>0&&Number.isSafeInteger(r.at))
   reviewRows.set(r.gid,{id:r.gid,name:names.get(r.gid),at:r.at});
 }
 saveReviews();reviewSend();
}
function reviewSend(){
 const box=$('sentReview');
 if(!box||!reviewAccess?.activity)return;
 box.hidden=true;box.replaceChildren();
 $('modalBody').querySelector('.sent-review')?.remove();
 if(!reviewRows.size||mode!=='live')return;
 const rows=[...reviewRows.values()].sort((a,b)=>b.at-a.at);
 const row=reviewRows.get(selectedReview)||rows[0];
 const g=live.find(x=>x.id===row.id)||row;
 const target=$('modal').open&&$('leadStatus')?document.createElement('div'):box;
 if(target!==box){target.className='sent-review';$('modalBody').prepend(target);}
 const button=(name,cls,act)=>{
  const el=document.createElement('button');el.type='button';el.className=cls;el.textContent=name;el.onclick=act;target.append(el);return el;
 };
 target.hidden=false;
 target.classList.toggle('folded',reviewsCollapsed);
 if(reviewsCollapsed){
  button('Уточнить отправку · '+rows.length,'review-fold',()=>{reviewsCollapsed=false;reviewSend();});
  return;
 }
 const meta=document.createElement('small');
 meta.textContent='Без отметки · '+rows.length+'   /   '+date(row.at);
 const label=document.createElement('strong');
 label.textContent='Отправили предложение в «'+(g.name||'Сообщество VK '+row.id)+'»?';
 target.append(meta,label);
 if(rows.length>1){
  const select=document.createElement('select');select.setAttribute('aria-label','Выберите диалог для проверки');
  const names=new Map(live.map(x=>[x.id,x.name]));
  for(const entry of rows){
   const opt=document.createElement('option');opt.value=entry.id;opt.selected=row.id===entry.id;
   opt.textContent=(names.get(entry.id)||entry.name||'VK '+entry.id)+' · '+date(entry.at);select.append(opt);
  }
  select.onchange=()=>{selectedReview=Number(select.value);reviewSend();};target.append(select);
 }
 const finish=sent=>{
  if(reviewRows.get(row.id)!==row||mode!=='live')return;
  const current=live.find(x=>x.id===row.id);
  if(sent&&current&&['new','opened',undefined].includes(current.status))setStatus(current,'sent');
  else teamTrack(sent?'manual':'unsent',row.id);
  if($('modal').open)$('modal').close();
  toast(sent?'Отправка отмечена.':'Отмечено, что сообщение не отправлено.');
 };
 button('Да, отправлено','primary',()=>finish(true));
 button('Нет','secondary',()=>finish(false));
 button('Свернуть','review-fold',()=>{reviewsCollapsed=true;reviewSend();});
}
window.addEventListener('pageshow',reviewSend);
document.addEventListener('visibilitychange',()=>{if(!document.hidden)reviewSend();});
$('modal').addEventListener('close',reviewSend);
if(reviewAccess?.activity){
 const old=read('radar.lastDraft',null),saved=read(reviewKey,[]);
 for(const entry of [...(Array.isArray(saved)?saved:[]),old]){
  if(entry&&Number.isSafeInteger(entry.id)&&entry.id>0&&entry.at>Date.now()-30*86400000)reviewRows.set(entry.id,entry);
 }
 if(old){saveReviews();write('radar.lastDraft',null);}
 reviewAccess.onPending=applyPending;
 if(Array.isArray(reviewAccess.pending))applyPending(reviewAccess.pending);
 else reviewSend();
}
function teamTrack(kind,gid){
 if(mode==='live'&&reviewAccess?.activity){
  if(kind==='draft'){
   const g=live.find(x=>x.id===gid);
   if(!g?.demo){
    reviewRows.set(gid,{id:gid,name:g?.name,at:Date.now()});selectedReview=gid;
    reviewsCollapsed=false;saveReviews();setTimeout(reviewSend,0);
   }
  }else if(['api','box','manual','unsent','reset'].includes(kind)&&reviewRows.delete(gid)){
   selectedReview=0;saveReviews();reviewSend();
  }
 }
 if(mode==='live')window.dispatchEvent(new CustomEvent('leads-action',{detail:{kind,gid}}));
}
function deleteLocalData(){
 reviewRows.clear();write(reviewKey,[]);reviewSend();window.dispatchEvent(new Event('leads-clear'));
  ['radar.live','radar.settings','radar.template','radar.leadState','radar.lastDraft'].forEach(key=>localStorage.removeItem(scopedKey(key)));
  const user=Number(new URLSearchParams(location.search).get('vk_user_id'))||'browser';
  try{indexedDB.deleteDatabase('radar-monitor-'+user);indexedDB.deleteDatabase(SNAPSHOT_DB);}catch{}
  for(const id of Object.keys(progressState))delete progressState[id];live=[];settings={};template=DEFAULT_TEMPLATE;applySender();mode='live';freshSessionIds=new Set();persist();render();toast('Локальные данные удалены с этого устройства.');
}
function legalModal(){modal('Документы и поддержка',`<h3>Политика конфиденциальности</h3><p>VK Leads обрабатывает открытые данные сообществ, которые возвращает VK API: название, ссылка, описание, число подписчиков, публикации и доступность сообщений. Токен авторизации VK хранится только в памяти текущей сессии и не записывается в экспорт.</p><p>История получателей (название, ID, дата отметки, источник и статус), карточки, фильтры, отметки по нишам и шаблон сообщения сохраняются локально в браузере. Персональный подбор работает с вашими отметками и не читает переписку. Данные не продаются и не используются для автоматической рассылки. Новые выгрузки ленты и состояние сборщика шифруются до публикации на GitHub. Предыдущие открытые выгрузки могут остаться в истории. Сервисный ключ сборщика хранится в GitHub Secrets. Сервис входа проверяет подпись запуска или случайную метку в хранилище VK. Для доступа сохраняются подпись приглашения, имя, фамилия, VK ID, хеш кода и время активации. Профиль привязанного сотрудника виден двум руководителям. Для сотрудников обязательны автоматические отчёты с момента входа. Приложение отмечает успешный ответ окна VK или метода отправки отдельно от ручных отметок. На сервер передаются время входов, поисков и переходов к чату, ID сообществ и отметки о результатах. Два руководителя видят статистику за последние 30 дней. При потере связи действия сохраняются на устройстве для повторной отправки. Более ранние переходы и отметки, сделанные при выключенных отчётах, передаются только по кнопке «Передать историю». Отзыв кода удаляет профиль и показатели из «Моей команды». Для отдельного компьютера руководителя используется случайный идентификатор устройства. При отзыве кода сервер отключает связанные сеансы. Ранее сохранённые на устройстве данные могут остаться у пользователя. Раздел «Команда» хранит локальный журнал за 30 дней по московскому времени. В журнале фиксируются входы, действия, время, ID сообществ и статусы. При ранее включённой резервной синхронизации приложение автоматически сохраняет зашифрованные пакеты в хранилище VK. На каждую установку приходится до 48 пакетов в VK. Руководитель может загрузить их через закрытую панель за последние 7 дней и видеть историю за 30 дней. Руководитель может отключить собственную резервную синхронизацию в личных настройках. При синхронизации или выборе экспорта в зашифрованный отчёт также входят идентификатор установки, тип устройства и подписанные параметры запуска VK с вашим ID. Передавайте файл только руководителю. После импорта руководитель видит статистику и журнал. Тексты писем и переписка в отчёт не входят. Для удаления импортированных записей обратитесь к руководителю. Удаление локальных данных не удаляет публичную базу и историю Git; по этому вопросу обратитесь в поддержку.</p><h3>Пользовательское соглашение</h3><p>Письмо адресуется одному выбранному сообществу. «Отправить сразу» передаёт полный шаблон в VK по одному нажатию при наличии разрешения. В режиме «Письмо без чата» требуется подтверждение VK. Массовой и фоновой отправки нет. Вы обязуетесь соблюдать правила VK, уважать отказ от контакта, не отправлять массовые или повторяющиеся предложения и проверять содержание сообщения перед открытием диалога.</p><p>Время «впервые найдено» означает момент обнаружения в вашей локальной базе и не подтверждает дату создания сообщества.</p><h3>Поддержка</h3><p><a class="link" href="https://github.com/German22Fed/vk-leads/issues" target="_blank" rel="noopener noreferrer">Сообщить об ошибке или запросить помощь на GitHub ↗</a></p><p class="modalnote">Для удаления локальных карточек, фильтров и истории нажмите кнопку ниже. Выход из VK также удаляет токен из памяти после перезагрузки.</p><button class="secondary" id="deleteLocalData">Удалить локальные данные</button>`);$('deleteLocalData').onclick=()=>{if(confirm('Удалить карточки, фильтры и историю с этого устройства?'))deleteLocalData();};}
for(const [id,step] of [['prevPage',-1],['nextPage',1]])$(id).onclick=()=>{currentPage+=step;render();$('cards').scrollIntoView({block:'start',behavior:'instant'});};
$('closeModal').onclick=()=>$('modal').close();
document.querySelectorAll('#legalNav,#legalBtn').forEach(el=>el.onclick=legalModal);
function selectPeriod(period){
 if(view!=='discover')restoreSelection();
 view='discover';freshFilter=false;snapshotMode=false;
 $('period').value=period;
 if($('dateBasis').value!=='created')$('dateBasis').value='appeared';

 document.querySelectorAll('.nav[data-view]').forEach(b=>b.classList.toggle('active',b.dataset.view===view));
 $('mainContent').hidden=false;$('templateView').hidden=true;render();
}
function reset(){if(view!=='discover'){$('startingOnly').checked=false;$('needsDesign').checked=false;}for(const id of ['onlyNew','exact','canMessage','focusOnly','businessOnly','noAvatar'])$(id).checked=false;$('filterQuery').value='';$('groupNames').checked=view==='discover';freshFilter=false;render();}
let inputRenderTimer;
for(const id of ['filterQuery','period','sort','businessOnly','onlyNew','startingOnly','canMessage','groupNames','dateBasis','minHours','maxHours']){const input=['filterQuery','minHours','maxHours'].includes(id);$(id).addEventListener(input?'input':'change',input?()=>{clearTimeout(inputRenderTimer);inputRenderTimer=setTimeout(render,140);}:render);}
// Period controls only choose a criterion. The explicit update button performs the request.
document.querySelectorAll('[data-period]').forEach(b=>b.onclick=()=>selectPeriod(b.dataset.period));
$('dateBasis').addEventListener('change',()=>{freshFilter=false;snapshotMode=false;render();});
$('focusOnly').addEventListener('change',()=>{if($('focusOnly').checked)$('exact').checked=false;render();});
$('noAvatar').addEventListener('change',()=>{if($('noAvatar').checked)$('exact').checked=false;render();});
$('exact').addEventListener('change',()=>{if($('exact').checked){$('noAvatar').checked=false;$('needsDesign').checked=false;$('focusOnly').checked=false;}render();});
$('needsDesign').addEventListener('change',()=>{if($('needsDesign').checked)$('exact').checked=false;render();});
$('resetFilters').onclick=reset;$('emptyReset').onclick=reset;
const selectionFields=['period','dateBasis','sort','filterQuery','minHours','maxHours','onlyNew','businessOnly','focusOnly','noAvatar','groupNames','needsDesign','startingOnly','exact','canMessage'];
let lastSelection;
function rememberSelection(){
 lastSelection=selectionFields.map(id=>{const el=$(id),key=el.type==='checkbox'?'checked':'value';return [id,key,el[key]];});
}
function restoreSelection(){
 if(!lastSelection)return;
 for(const [id,key,value] of lastSelection)$(id)[key]=value;
}
document.querySelectorAll('[data-view]').forEach(el=>el.onclick=()=>{
 if(view==='discover')rememberSelection();
 view=el.dataset.view;
 document.querySelectorAll('[data-view]').forEach(x=>x.classList.toggle('active',x===el));
 $('crumb').textContent=el.textContent.trim().replace(/^[^А-Я]+/,'');
 $('mainContent').hidden=view==='templates';$('templateView').hidden=view!=='templates';
 if(view==='templates')$('templateText').value=template;
 if(view==='pipeline'||view==='saved'){
  $('period').value='';$('dateBasis').value='discovered';reset();return;
 }
 if(view==='discover')restoreSelection();
 render();
});
$('saveTemplate').onclick=()=>{const v=$('templateText').value.trim();if(!v)return toast('Введите текст предложения.');template=signedLetter(v,window.leadsAccess?.sender);$('templateText').value=template;write('radar.template',v);toast('Шаблон сохранён');};
$('readAll').onclick=()=>{const ids=visibleIds;groups().forEach(g=>{if(ids.has(g.id)){g.seen=true;g.statusUpdatedAt=Date.now();}});persist();render();toast('Показанные сообщества отмечены просмотренными');};
$('cards').addEventListener('change',e=>{
 if(!e.target.matches('select.stage'))return;
 const row=live.find(g=>g.id===Number(e.target.closest('[data-id]').dataset.id));
 if(row)setStatus(row,e.target.value);
});
let probing=false, watchedBridge=null, lastProbe=0;
function showMessagingMode(){
 const label=$('vkModeInfo'),button=$('vkModeCheck');
 if(button)button.disabled=probing;
 if(label)label.textContent=probing?'Проверяем поддержку окна VK…':quickInfo||'Откройте мини-приложение внутри VK.';
}
function resumeMessaging(){
 if(!document.hidden&&quickMode==='manual'&&!probing&&!quick.pending&&Date.now()-lastProbe>=3000)void checkMessaging();
}
function onHostMessage(event){
 const type=event?.detail?.type;
 if(type==='VKWebAppViewRestore')resumeMessaging();
 if(type==='SetSupportedHandlers'&&quickMode==='manual'&&!probing&&!quick.pending&&
    event.detail.data?.supportedHandlers?.includes?.('VKWebAppShowMessageBox'))void checkMessaging();
}
window.addEventListener('pageshow',resumeMessaging);
document.addEventListener('visibilitychange',resumeMessaging);
window.addEventListener('leads-check-messaging',()=>{
 if(!probing&&!quick.pending)void checkMessaging();else showMessagingMode();
});
async function checkMessaging(){
 if(!isVkHost(window)){showMessagingMode();return;}
 const n=++probeNumber;
 probing=true;lastProbe=Date.now();showMessagingMode();
 try{
  const bridge=await ensureMessageBridge();
  if(n!==probeNumber)return;
  if(bridge&&watchedBridge!==bridge){
   watchedBridge?.unsubscribe?.(onHostMessage);
   watchedBridge=bridge;
   bridge.subscribe?.(onHostMessage);
  }
  const next=await messageMode(auth,bridge);
  if(n!==probeNumber||quick.pending)return;
  const changed=quickMode!==next;
  quickMode=next;
  quickInfo=next==='direct'?'«Отправить сразу» отправляет полный шаблон выбранной группе от вашей страницы за одно нажатие.':
   next==='box'?'Окно VK доступно. На новых карточках, проверенных за последний час, выберите «Написать в VK · автоучёт» и подтвердите отправку в VK.':
   'VK не подтвердил поддержку окна отправки. Откройте VK Leads через приложение ВКонтакте и повторите проверку. Обычный чат не сообщает об отправке.';
  if(changed)render();
  renderConnection();
 }finally{
  if(n===probeNumber){probing=false;showMessagingMode();if(n===1&&quickMode==='manual')setTimeout(resumeMessaging,4500);}
 }
}
function contactButtons(g){
 const canWrite=mode==='live'&&!g.demo&&g.canMessage!==false&&Number.isSafeInteger(g.id)&&g.id>0;
 if(!canWrite)return '<button type="button" class="messagebtn" disabled>'+(g.canMessage===false?'Сообщения закрыты':'Письмо недоступно')+'</button>';
 const edit='<button type="button" class="details" data-action="message">Текст и статус</button>';
 if(quick.locked(g.id))return '<span class="letterHint">Перед повтором проверьте переписку в VK</span>'+edit;
 const native=quickButton(g);
 if(native)return native+edit;
 const target=isVkHost(window)?'_top':'_blank';
 return '<a class="messagebtn directDraft" data-action="draft" href="https://vk.ru/im?sel=-'+g.id+'" target="'+target+'" rel="noopener noreferrer" aria-label="Написать в VK — '+esc(g.name)+'">Написать в VK ↗</a>'+(window.leadsAccess?.activity?'<small class="letterHint">'+(quickMode==='box'&&g.status==='new'&&Number.isFinite(g.verifiedAt)&&Date.now()-g.verifiedAt>3600000?'Проверка старше часа · обновите подбор для автоучёта':quickMode==='manual'?'Чат без автоучёта · проверка в «Мои отчёты»':'Ссылка на чат · без автоучёта')+'</small>':'')+edit;
}
function startDraft(event,link,g){
 if(quick.pending||quick.locked(g.id)||mode!=='live'||g.demo||g.canMessage===false){
   event.preventDefault();toast('Проверьте доступность сообщений.');return;
 }
 const text=messageFor(g,template);
 if(!text.trim()){event.preventDefault();compose(g);return;}
 // Preserve the click's default navigation. Neither an API request nor
 // a clipboard promise should delay the opening of the selected dialog.
 link.href=dialogUrl(g,text);
 if(typeof teamTrack==='function')teamTrack('draft',g.id);
 void copyPreparedText(text,{
  bridge:auth.bridge,clipboard:navigator.clipboard,
  legacyCopy:value=>{
   const field=document.createElement('textarea');
   field.value=value;field.style.cssText='position:fixed;opacity:0;top:0;left:0';field.readOnly=true;
   document.body.appendChild(field);
   try{field.focus({preventScroll:true});field.select();return document.execCommand('copy');}
   finally{field.remove();}
  }
 }).then(r=>toast(r.status==='copied'?'Письмо скопировано. Отправку подтвердите в VK.':'Проверьте черновик. Полный текст доступен в «Текст и статус».'));
}
function quickButton(g){
 if((view!=='discover'&&!(view==='saved'&&quickMode==='box'))||mode!=='live'||quickMode==='manual'||!(quickMode==='box'?boxEligible(g):quickEligible(g))||quick.locked(g.id))return '';
 const direct=quickMode==='direct';
 return '<button type="button" class="quickLetter" data-action="quick" data-mode="'+quickMode+'" '+
  (quick.pending?'disabled ':'')+'aria-label="'+(direct?'Отправить полный шаблон сразу в ':'Письмо с подтверждением VK для ')+esc(g.name)+'">'+
  (direct?'Отправить сразу · полный шаблон':'Написать в VK · автоучёт')+'</button>';
}
async function runQuickLetter(g,button,field=null){
 const intent=button.dataset.mode;
 const sourceView=view;
 if(quick.pending||intent!==quickMode||!['box','direct'].includes(intent)||mode!=='live'||(view!=='discover'&&!(intent==='box'&&view==='saved')))return;
 const text=field?field.value:messageFor(g,template);
 const current=()=>{
  const row=live.find(x=>x.id===g.id);
  return mode==='live'&&view===sourceView&&visibleIds.has(g.id)&&intent===quickMode&&
    (intent==='box'?boxEligible(row):quickEligible(row))&&row.name===g.name&&
    (field?field.isConnected&&field.value===text:text===messageFor(row,template));
 };
 const membership=reviewAccess?.membership,started=Date.now(),gid=g.id;
 const onLateSuccess=()=>{
  if(mode!=='live'||window.leadsAccess!==reviewAccess||reviewAccess?.membership!==membership||
     Date.now()-started>10*60000||g.id!==gid||g.demo)return;
  const row=live.find(x=>x.id===gid);
  if(row?.status==='new'&&!(row.statusUpdatedAt>started))setStatus(row,'sent','box');
  else teamTrack('box',gid);
  toast('Получен ответ окна VK. Отправка учтена.');
 };
 const task=quick.send({mode:intent,auth,bridge:auth.bridge,g,text,current,onLateSuccess});
 button.disabled=true;button.textContent='Запрос в VK…';
 const outcome=await task;
 if(outcome==='denied'||outcome==='unsupported'){
   quickMode='manual';quickInfo='VK не разрешил этот способ отправки. Доступен диалог.';
 }
 lastCardsHTML='';
 if(outcome==='sent'||(intent==='box'&&outcome==='confirmed')){
   if(!live.some(x=>x.id===g.id))live.push({...g,available:false});
   setStatus(g,'sent',outcome==='sent'?'api':'box');
   if(field?.isConnected&&$('modal').open)$('modal').close();
 }else {
  if(field?.isConnected){
   button.disabled=quick.locked(g.id)||quickMode!==intent;
   button.textContent=button.disabled?'Проверьте чат в VK':'Написать в VK · автоучёт';
  }
  render();
 }
 const labels={
  sent:'VK подтвердил отправку. Карточка перенесена в «В работе».',
  confirmed:'Окно VK вернуло успешный результат. Отметка добавлена автоматически.',
  cancelled:'Письмо отменено. Карточка осталась в ленте.',
  unsupported:'В этом клиенте действие недоступно. Используйте «Написать в VK».',
  denied:'VK отклонил запрос. Письмо не отправлено.',
  blocked:'Не удалось подтвердить адресата или доступ. Проверьте карточку и текст.',
  locked:'Повторная отправка остановлена. Проверьте переписку.',
  unknown:'VK не подтвердил результат. Проверьте переписку. Повторного запроса не будет.'
 };
 toast(labels[outcome]||labels.unknown);
}
$('cards').onclick=e=>{const b=e.target.closest('[data-action]');if(!b)return;const g=groups().find(x=>x.id===Number(b.closest('[data-id]').dataset.id));if(!g){e.preventDefault();return;}
 if(b.dataset.action==='draft'){startDraft(e,b,g);return;}
 if(b.dataset.action==='quick'){if(e.isTrusted&&!b.disabled)void runQuickLetter(g,b);return;}
 if(quick.pending&&['message','sent','hide'].includes(b.dataset.action)){toast('Дождитесь ответа VK.');return;}
 if(b.dataset.action==='save'){g.saved=!g.saved;if(g.saved)teamTrack('saved',g.id);g.statusUpdatedAt=Date.now();persist();render();return;}
 if(b.dataset.action==='sent'){setStatus(g,'sent');toast('Отмечено как отправленное. Карточка находится в «В работе».');return;}
 if(b.dataset.action==='hide'){teamTrack('hidden',g.id);g.status='hidden';g.statusUpdatedAt=Date.now();g.declined=false;contactHistory.record(g,'manual');persist();render();toast('Убрано из ленты. Вернуть можно в разделе «В работе».');return;}
 if(b.dataset.action==='message'&&messagePending){toast('Дождитесь завершения открытия диалога.');return;}
 if(b.dataset.action==='message'){
  compose(g);
  return;
 }
 details(g);
};
async function verifyGroup(g){
 if(g.demo)return {ok:false,reason:'Демо-сообщество нельзя открыть в VK.'};
 // Hosted collector cards already carry a recent groups.getById + wall.get
 // verification. Requiring a second user token here made the public Mini App
 // stall even though the card was already verified by the server collector.
 if(g.collectorFeed===true&&g.available===true&&Number.isFinite(g.verifiedAt)&&
    Number.isFinite(g.observation?.wallCheckedAt)&&!g.observation?.wallError&&g.canMessage!==false)
   return {ok:true};
 try{const raw=await api('groups.getById',{group_ids:String(g.id),fields:'name,screen_name,deactivated,can_message,has_photo,cover'});const rows=groupRows(raw,[g.id],{allowIncomplete:true});const row=rows.find(x=>x.id===g.id);if(!isUsableGroup(row)){live=live.filter(x=>x.id!==g.id);persist();render();return {ok:false,reason:'VK больше не возвращает это сообщество. Карточка удалена из выдачи.'};}Object.assign(g,{name:row.name,screenName:row.screen_name||g.screenName,canMessage:row.can_message===undefined?null:!!row.can_message,verifiedAt:Date.now(),verification:'groups.getById'});persist();render();if(g.canMessage===null)return {ok:false,reason:'VK не вернул доступность сообщений. Повторите проверку или откройте страницу сообщества.'};if(!g.canMessage)return {ok:false,reason:'Сообщество существует, но сообщения в нём закрыты.'};return {ok:true};}catch(e){return {ok:false,reason:'Не удалось подтвердить сообщество через VK: '+e.message};}}
function messageNotice(text){const el=$('messageStatus');if(el)el.textContent=text;else toast(text);}
function reserveDialogWindow(){
 if(isVkHost(window))return null;
 const mobile=/Android|iPhone|iPad|iPod/i.test(navigator.userAgent)||auth.bridge?.isWebView?.();
 if(mobile)return null;
 const popup=window.open('about:blank','_blank');
 if(popup){popup.opener=null;popup.document.title='Открываем диалог VK';popup.document.body.textContent='Проверяем сообщество и открываем диалог…';window.focus();}
 return popup;
}
async function openDialogTarget(g,text,reserved){
 const url=dialogUrl(g,text);
 if(reserved&&!reserved.closed){reserved.location.replace(url);reserved.focus();return true;}
 let supported=false;
 if(auth.bridge?.supportsAsync){
  try{supported=await deadline(auth.bridge.supportsAsync('VKWebAppOpenLink'),3000,'Нет ответа VK.');}catch{}
 }
 if(supported){
  const result=await deadline(auth.bridge.send('VKWebAppOpenLink',{link:url}),5000,'VK не подтвердил открытие. Проверьте диалог перед повтором.');
  return result?.result===true;
 }
 if(isVkHost(window)){
  // Keep the Mini App open when VK cannot provide a native route. The modal
  // remains available with the full copied message; navigating the parent or
  // opening a popup would close the Mini App or hand the user to a browser.
  return false;
 }
 const popup=window.open(url,'_blank');
 if(popup)popup.opener=null;
 return !!popup;
}
async function ensureMessageBridge(){
 if(auth.bridge?.send)return auth.bridge;
 if(!isVkHost(window))return null;
 try{auth.bridge=await getBridge();return auth.bridge;}catch{return null;}
}
async function openVerifiedDialog(g,text){return prepareNativeMessage(g,text,{dialogOnly:true});}
async function copyDraftText(){
 const field=$('draft'),button=$('copyDraft'),status=$('copyStatus');
 if(!field||button?.disabled)return;
 const text=field.value;
 if(button)button.disabled=true;
 const select=()=>{field.focus({preventScroll:true});field.select();field.setSelectionRange(0,field.value.length);};
 try{
  const result=await copyPreparedText(text,{
   bridge:auth.bridge||(window.vkBridge?.isEmbedded?.()?window.vkBridge:null),
   clipboard:navigator.clipboard,
   legacyCopy:()=>{select();return document.execCommand('copy');},
   selectText:select
  });
  if(status?.isConnected)status.textContent=result.status==='copied'?'✓ Полное письмо со всеми ссылками скопировано. Можно открыть диалог.':result.status==='empty'?'Добавьте текст письма.':'Копирование заблокировано устройством. Текст выделен: нажмите «Копировать» в меню выделения или Ctrl+C.';
  return result;
 }finally{if(button?.isConnected)button.disabled=false;}
}
let messagePending=false;
async function prepareNativeMessage(g,text,{dialogOnly=false}={}){
 if(messagePending){toast('Дождитесь открытия диалога.');return;}
 const status=$('messageStatus'),button=$('prepareMessage'),fallback=$('openDialog'),field=$('draft');
 const show=s=>{if(status?.isConnected)status.textContent=s;else toast(s);};
 if(!text.trim()){show('Добавьте текст сообщения.');return;}
 messagePending=true;if(button)button.disabled=true;if(fallback)fallback.disabled=true;if(field)field.readOnly=true;
 let reserved=null,navigated=false;
 try{
  // Start clipboard access and reserve the desktop tab within the click gesture.
  const copy=Promise.resolve(field?copyDraftText():copyPreparedText(text,{bridge:auth.bridge,clipboard:navigator.clipboard})).catch(()=>({status:'manual'}));
  reserved=reserveDialogWindow();
  const result=await prepareConversation({
   bridge:dialogOnly?null:auth.bridge,groupId:g.id,text,verify:()=>verifyGroup(g),copy,
   openDialog:async()=>{navigated=await openDialogTarget(g,text,reserved);return navigated;},
   onProgress:phase=>show({checking:'Проверяем сообщество…',native:'Открываем окно VK с готовым письмом…',opening:'Открываем диалог с полным текстом письма…'}[phase])
  });
  if(result.status==='blocked'){show(result.reason);return result;}
  if(result.status==='dialog')show('Переход к диалогу VK запрошен. Проверьте, что открылся именно этот чат. Если VK не заполнил строку ввода, '+(result.copied?'письмо уже скопировано — вставьте его.':'скопируйте письмо кнопкой выше.')+' Отправку подтвердите в VK.');
  else if(result.status==='link-required')show(isVkHost(window)?(result.copied?'Письмо скопировано в VK. Откройте сообщество внутри VK и вставьте текст в диалог.':'Откройте сообщество внутри VK и вставьте подготовленное письмо.'):'VK не подтвердил открытие. Используйте ссылку «Открыть с текстом» ниже.'+(result.copied?' Письмо уже скопировано.':''));
  else if(result.status==='confirmed')show('VK завершил работу с окном сообщения. Проверить отправку можно в диалоге; статус работы отмечается вручную.');
  else show('Отправка не подтверждена. Проверьте диалог VK перед повтором, чтобы не отправить письмо дважды.');
  return result;
 }catch(e){show('VK не подтвердил результат: '+errorText(e,auth.token));}
 finally{
  if(reserved&&!navigated&&!reserved.closed)reserved.close();
  messagePending=false;if(button?.isConnected)button.disabled=!!g.demo;if(fallback?.isConnected)fallback.disabled=!!g.demo;if(field?.isConnected)field.readOnly=false;
 }
}
async function startMessageAction(g,text){
 if(isVkHost(window)){
  const bridge=await ensureMessageBridge();
  if(!bridge){toast('VK Bridge не подключён. Откройте Mini App внутри VK и подключите аккаунт.');render();return false;}
  const result=await prepareNativeMessage(g,text);
  return !!result;
 }
 const opened=openConversationNow(g,text);
 if(!opened)render();
 return opened;
}
function openConversationNow(g,text){
 // Keep navigation in the user's click, before clipboard work or API requests.
 let popup=null;
 try{popup=window.open(dialogUrl(g,text),'_blank');if(popup)popup.opener=null;}catch{}
 const copyFn=typeof copyPreparedText==='function'?copyPreparedText:typeof copyDraftText==='function'?()=>copyDraftText():async()=>({status:'manual'});
 const copy=Promise.resolve(copyFn(text,{
  bridge:typeof auth!=='undefined'?auth.bridge:null,
  clipboard:typeof navigator!=='undefined'?navigator.clipboard:null,
  legacyCopy:value=>{try{const field=document.createElement('textarea');field.value=value;field.setAttribute('readonly','');field.style.position='fixed';field.style.opacity='0';document.body.appendChild(field);field.focus();field.select();const ok=document.execCommand('copy');field.remove();return ok;}catch{return false;}}
 })).catch(()=>({status:'manual'}));
 let opened=!!popup;
 if(!opened){try{window.location.assign(dialogUrl(g,text));opened=true;}catch{}}
 messageNotice(opened?'Переход в VK запрошен. Сообщение скопируется автоматически.':'Браузер не подтвердил открытие окна. Используйте ссылку сообщества ниже.');
 void copy.then(result=>messageNotice(opened?(result.status==='copied'?'Чат открыт. Сообщение скопировано — можно отправить его в VK.':'Чат открыт. Если текст не подставился, вставьте сообщение из буфера.'):'Браузер не подтвердил открытие окна. Используйте ссылку сообщества ниже.'));
 return opened;
}

function setStatus(g,status,source='manual'){
 if(!Object.hasOwn(statuses,status))return;
 if(status==='declined'){status='replied';source='refusal';}
 const current=live.find(row=>row.id===g.id)||g;
 if(typeof teamTrack==='function'&&!g.demo&&(current.status!==status||source==='api'||source==='box'))teamTrack(status==='sent'?source:status==='new'?'reset':status,g.id);
 const patch={status,seen:status!=='new',statusUpdatedAt:Date.now()};
 if(status==='new')patch.contactTier=null;
 else if(!current.contactTier&&['sent','replied','interested','client'].includes(status))patch.contactTier=score(current).focus?'focus':'other';
 patch.declined=status==='replied'&&(source==='refusal'||source==='desktop'&&!!g.desktopProof?.refused);
 Object.assign(current,patch);Object.assign(g,patch);
 if(typeof contactHistory!=='undefined'&&!g.demo)contactHistory.record(current,source);
 persist();render();
}
function compose(g){
 const text=messageFor(g,template),insideVk=typeof isVkHost==='function'&&isVkHost(window),plain=dialogUrl(g,''),prepared=dialogUrl(g,text),linkTarget=insideVk?'_top':'_blank';
 modal('Готовое письмо в VK',`<p><b>${esc(g.name)}</b></p><div class="modalrow"><button class="secondary" id="copyDraft">Скопировать письмо</button><a class="secondary" id="openDialog" href="${esc(plain)}" target="${linkTarget}" rel="noopener noreferrer">Открыть чат по ссылке ↗</a></div><p id="copyStatus" role="status" aria-live="polite">Можно скопировать полное письмо со ссылками. Открытие чата не зависит от копирования или подключения API.</p><label for="draft">Готовое сообщение GRM Studio</label><div class="modalrow draftModes"><button type="button" class="secondary" id="fullOffer" aria-pressed="true">Полное письмо</button><button type="button" class="secondary" id="introOffer" aria-pressed="false">Короткий вопрос</button></div><textarea id="draft" rows="18">${esc(text)}</textarea><p id="messageStatus" role="status" aria-live="polite">Ссылка ведёт прямо в диалог VK. Если VK не заполнит строку ввода, вставьте скопированное письмо вручную.</p><div class="modalrow"><a class="primary" id="prepareMessage" href="${esc(prepared)}" target="${linkTarget}" rel="noopener noreferrer">Написать с готовым письмом ↗</a></div><p style="margin-top:14px"><a id="draftLink" class="link" target="${linkTarget}" href="${esc(prepared)}">Открыть в этом окне</a> · <a class="link" target="${linkTarget}" rel="noopener noreferrer" href="https://vk.ru/club${g.id}">Сообщество ↗</a></p><label for="leadStatus">Статус работы (отмечается вручную)</label><select id="leadStatus" class="statusselect">${Object.entries(statuses).map(([k,v])=>`<option value="${k}" ${(g.declined?'declined':g.status)===k?'selected':''}>${v}</option>`).join('')}</select>`);
 if(typeof quickMode!=='undefined'&&quickMode==='box'&&mode==='live'&&(view==='discover'||view==='saved')&&boxEligible(g)&&!quick.locked(g.id)){
  const native=document.createElement('button');
  native.type='button';native.className='primary';native.dataset.mode='box';native.textContent='Написать в VK · автоучёт';
  native.onclick=e=>{if(e.isTrusted&&!native.disabled)void runQuickLetter(g,native,$('draft'));};
  $('prepareMessage').parentElement.before(native);
  $('messageStatus').textContent='Для автоучёта подтвердите отправку в окне VK. Обычная ссылка на диалог не возвращает результат.';
 }
 const drafts={fullOffer:text,introOffer:shortIntro(g)};let active='fullOffer';
 for(const key of Object.keys(drafts))$(key).onclick=()=>{
  if(key===active)return;
  drafts[active]=$('draft').value;
  $(active).setAttribute('aria-pressed','false');active=key;$(key).setAttribute('aria-pressed','true');
  $('draft').value=drafts[key];$('draft').rows=key==='introOffer'?6:18;$('draft').oninput();
  $('copyStatus').textContent='Выбранный текст можно скопировать или открыть в диалоге VK.';
 };
 $('copyDraft').onclick=()=>void copyDraftText();
 $('draft').oninput=()=>{const href=dialogUrl(g,$('draft').value);$('draftLink').href=href;$('prepareMessage').href=href;$('openDialog').href=dialogUrl(g,'');$('copyStatus').textContent='Текст изменён. Скопируйте письмо заново.';};
 if(!insideVk)for(const id of ['openDialog','prepareMessage','draftLink'])$(id).onclick=()=>{void copyDraftText();};
 if(typeof teamTrack==='function'&&!g.demo)for(const id of ['openDialog','prepareMessage','draftLink'])$(id).addEventListener('click',()=>teamTrack('draft',g.id));
 $('leadStatus').onchange=e=>setStatus(g,e.target.value);
}
function details(g){const s=score(g);modal(g.name,`<p>${esc(g.description||g.category)}</p><p>Впервые найдено: <b>${date(g.firstSeen)}</b><br>Дата создания: <b>${creationTimestamp(g,mode==='demo')!==null?date(creationTimestamp(g,mode==='demo'))+(g.demo?' (вымышленная)':''):'не подтверждена'}</b><br>Источник: ${esc(g.source)}${g.latestPost?`<br>Последняя доступная публикация: ${date(g.latestPost*1000)}`:''}</p>${g.observation?`<div class="modalnote">Проверок ID: ${g.observation.checks}. Не вернулся в ответе: ${g.observation.missingChecks} раз.${g.observation.appearance?.kind==='frontier_candidate'?'<br>Метод: ID выше предыдущей границы; переход из заглушки/пропуска в доступную группу. Это не доказательство времени регистрации.':''}<br>Результат: ${esc({baseline:'Исходная база, возраст неизвестен',candidate_today:'Кандидат за сегодня; создание не подтверждено',candidate_other_day:'Кандидат вне сегодняшнего интервала',frontier_today:'Кандидат по росту ID; дата создания не подтверждена',frontier_other_day:'Кандидат по росту ID вне сегодняшнего интервала',older:'Есть публикация до интервала появления — группа старше'}[g.observation.verdict])}${['candidate','frontier_candidate'].includes(g.observation.appearance?.kind)?'<br>Интервал: '+date(g.observation.appearance.from)+' — '+date(g.observation.appearance.to):''}${g.observation.oldestObservedPost?'<br>Самая ранняя найденная публикация: '+date(g.observation.oldestObservedPost):''}${g.observation.wallError?'<br>Стена: '+esc(g.observation.wallError):''}</div>`:''}<h3>Почему приоритет ${s.value} из 100</h3><ul>${s.reasons.map(r=>`<li>${esc(r)}</li>`).join('')||'<li>Недостаточно признаков — оцените сообщество вручную.</li>'}</ul><p>Наличие аватарки и обложки не говорит о качестве дизайна или готовности купить услугу.</p><div class="modalrow"><button id="detailCompose" class="primary">Подготовить предложение</button>${!g.demo?`<a class="secondary" target="_blank" rel="noopener noreferrer" href="https://vk.ru/club${g.id}">Посмотреть в ВК ↗</a>`:''}</div>`);$('detailCompose').onclick=()=>compose(g);}
function renderConnection(){
 const s=auth.state, waiting=['connecting','authorizing','checking'].includes(s.status);
 const label=auth.connected?'VK подключён':waiting?'Подключение VK…':s.status==='error'?'VK не подключён: ошибка':'VK не подключён';
 const elapsed=waiting?' · '+Math.floor((Date.now()-s.since)/1000)+' с':'';
 $('connectionText').textContent=label;
 $('connectionSummary').textContent=label;
 $('connectionDetail').textContent=s.detail+elapsed+(quickInfo?' '+quickInfo:'')+(hostedFeed?' Общая лента сборщика доступна без входа. Статус сбора указан ниже.':serverConnected?' Локальный сборщик подключён отдельно.':'');
 $('connectionBanner').dataset.state=s.status;
 $('connectionAction').textContent=auth.connected?'Проверить подключение':waiting?'Показать состояние':'Подключение VK';
 if($('authState')){$('authState').textContent=label;$('authState').className='modalnote '+(auth.connected?'success':s.status==='error'?'error':'');}
 if($('authStatus')){$('authStatus').textContent=s.detail+elapsed+(quickInfo?' '+quickInfo:'');$('authStatus').className=s.status==='error'?'error':auth.connected?'success':'';}
 if($('connectVK')){$('connectVK').disabled=waiting;$('connectVK').textContent=waiting?'Подключаем…':auth.connected?'Проверить снова':'Подключить через VK';}
 if($('appId'))$('appId').disabled=waiting;
 if(auth.connected)startAutoSearch();
}
function settingsModal(){
 const launchAppId=Number(new URLSearchParams(location.search).get('vk_app_id')), appId=launchAppId||CONFIGURED_APP_ID;
 const appLink=`<a class="link" href="https://vk.ru/app${appId}" target="_blank" rel="noopener noreferrer">Открыть Mini App внутри VK ↗</a>`;
 modal('Подключение VK',`<div id="authState" class="modalnote" role="status"></div><p id="authStatus" aria-live="polite"></p><p>Нажмите кнопку ниже и подтвердите разрешение в окне VK. Поиск и открытие диалога выполняются только после вашего действия. Сервисный ключ здесь не нужен.</p><label for="appId">ID Mini App (если открыто не из VK)</label><input class="field" id="appId" inputmode="numeric" value="${appId||''}" placeholder="Подставится при запуске внутри VK"><div class="modalrow"><button id="connectVK" class="primary">Подключить через VK</button><button id="liveMode" class="secondary">Закрыть</button></div><p style="margin-top:16px">${appLink}</p><p class="modalnote">Вход действует до перезагрузки страницы. Статус всегда виден над лентой. Локальный сборщик — отдельная функция для компьютера; для поиска внутри VK он не требуется.</p>`);
 renderConnection();
 $('connectVK').onclick=async()=>{
  const id=Number($('appId').value)||CONFIGURED_APP_ID;settings.appId=id;write('radar.settings',settings);
  try{await auth.connect(id,Number(new URLSearchParams(location.search).get('vk_app_id')));mode='live';render();}catch{renderConnection();}
 };
 $('liveMode').onclick=()=>{$('modal').close();};
}
$('settingsBtn').onclick=settingsModal;$('connectBanner').onclick=settingsModal;$('connectionAction').onclick=settingsModal;
setInterval(()=>{if(['connecting','authorizing','checking'].includes(auth.state.status))renderConnection();},1000);
async function api(method,params){
 if(auth.connected)return auth.call(method,params);
 if(serverConnected)return (await collectorRequest('vk',{method,params})).response;
 throw Error('Нет подключения к VK. Нажмите «Подключение VK» над лентой.');
}
function searchModal(){
 const saved=settings.leadFilters||{};
 const presets={
  all:'салон красоты парикмахерская барбершоп косметология маникюр брови ресницы массаж эпиляция\nмебель мебель на заказ кухни кухни на заказ шкафы диваны интерьер дизайн декор шторы\nремонт строительство монтаж электрика сантехника окна двери потолки клининг\nпсихолог психология психотерапевт коуч консультант юрист бухгалтер риэлтор недвижимость\nмагазин одежда обувь аксессуары цветы подарки техника шоурум бутик\nкафе ресторан пекарня кондитерская доставка еды кофе бар суши пицца\nфитнес спорт йога танцы студия бассейн туризм отель фотограф\nклиника стоматология врач здоровье ветеринар аптека массаж\nагентство студия школа курсы детский центр услуги мастерская производство',
  fashion:'одежда магазин одежды обувь аксессуары сумки шоурум бутик ювелир',
  beauty:'салон красоты парикмахерская барбершоп косметология маникюр брови массаж',
  food:'кафе ресторан бар пекарня кондитерская доставка еды кофе суши пицца',
  services:'ремонт строительство агентство студия школа мастерская услуги клининг монтаж',
  experts:'психолог психотерапевт коуч юрист бухгалтер риэлтор консультант тренер эксперт',
  home:'мебель кухни шкафы интерьер дизайн ремонт окна двери шторы декор',
  health:'клиника стоматология врач здоровье фитнес йога массаж ветеринар',
  events:'фотограф фотостудия видеограф свадьба ведущий праздник туризм отель',
  local:'магазин цветы подарки автосервис автомойка такси прокат доставка'
 };
 const defaultMinus='казино, ставки, букмекер, крипто, форекс, инвестиции, накрутка, подписчики, бот, парсер, игра, гейминг, киберспорт, аниме, мемы, новости, политика, знакомства, 18+, эротика, vpn, торрент, ozon, озон, wildberries, вайлдберриз, авито, алиэкспресс, маркетплейс';
 modal('Поиск клиентов для дизайна',`<p class="modalintro">Подбираем реальные публичные сообщества через VK API. Вы сами выбираете направление, оцениваете карточку и вручную решаете, открывать ли диалог.</p>
 <label for="leadDirection">Направление</label><select class="statusselect" id="leadDirection"><option value="all">Все направления — расширенный каталог</option><option value="fashion">Одежда и обувь</option><option value="beauty">Красота и здоровье</option><option value="food">Еда и заведения</option><option value="services">Услуги и локальный бизнес</option><option value="experts">Эксперты и личные бренды</option><option value="home">Дом, мебель и ремонт</option><option value="health">Здоровье и спорт</option><option value="events">Фото, события и туризм</option><option value="local">Магазины и локальные услуги</option><option value="custom">Свои ключевые слова</option></select>
 <label for="searchQuery">Ключевые слова в названии сообщества</label><textarea class="field" id="searchQuery" rows="4" placeholder="по одному слову или фразе на строку">${esc(saved.query||presets.all)}</textarea>
 <label for="searchMinus">Исключить слова и фразы</label><textarea class="field" id="searchMinus" rows="3" placeholder="казино, ставки, крипто, 18+">${esc(saved.minus||defaultMinus)}</textarea>
 <div class="leadgrid"><label>Подписчиков от<input class="field" id="membersMin" type="number" min="0" value="${esc(saved.membersMin??10)}"></label><label>до<input class="field" id="membersMax" type="number" min="0" value="${esc(saved.membersMax??2000)}"></label><label>Публикаций от<input class="field" id="postsMin" type="number" min="0" value="${esc(saved.postsMin??0)}"></label><label>до<input class="field" id="postsMax" type="number" min="0" value="${esc(saved.postsMax??3)}"></label><label>Город или регион<input class="field" id="regionQuery" placeholder="например, Москва" value="${esc(saved.region||'')}"></label><label>Последний пост не старше, дней<input class="field" id="lastPostDays" type="number" min="0" value="${esc(saved.lastPostDays??0)}"></label><label>Результатов<select class="statusselect" id="searchLimit"><option value="20">20</option><option value="50">50</option><option value="100">100</option></select></label></div>
 <label class="checkline"><input type="checkbox" id="onlyRecent" ${saved.recentHours?'checked':''}> Только впервые найденные за последние 24 часа</label>
 <label class="checkline"><input type="checkbox" id="onlyOpportunities" ${saved.opportunities!==false?'checked':''}> Приоритет: до 3 публикаций или отсутствует обложка/аватарка</label>
 <p class="modalnote">«Впервые найдено» — время обнаружения в вашей базе. VK не передаёт универсальную точную дату создания сообщества. Автоматические фоновые запросы отключены.</p>
 <div class="modalrow"><button class="primary" id="runSearch" ${busy?'disabled':''}>Запустить поиск</button><button class="secondary" id="stopSearch">Остановить</button></div><p id="searchStatus" style="margin-top:15px" aria-live="polite"></p>`);
 $('leadDirection').value=saved.direction||'all';
 $('searchLimit').value=String(saved.limit||50);
 $('leadDirection').onchange=e=>{if(e.target.value!=='custom')$('searchQuery').value=presets[e.target.value];};
 $('runSearch').onclick=async()=>{if(!(auth.connected||serverConnected)){return settingsModal();}const wait=15000-(Date.now()-lastSearchAt);if(wait>0)return toast(`Подождите ${Math.ceil(wait/1000)} сек. перед новым поиском.`);const query=$('searchQuery').value.trim();if(!query)return toast('Добавьте хотя бы одно ключевое слово.');const options={minus:$('searchMinus').value,region:$('regionQuery').value,membersMin:Number($('membersMin').value||0),membersMax:Number($('membersMax').value||0),postsMin:Number($('postsMin').value||0),postsMax:Number($('postsMax').value||0),lastPostDays:Number($('lastPostDays').value||0),recentHours:$('onlyRecent').checked?24:0,opportunities:$('onlyOpportunities').checked};const limit=Number($('searchLimit').value);try{searchPlan(query,limit);}catch(e){return toast(e.message);}settings.query=query;settings.leadFilters={...options,direction:$('leadDirection').value,limit};write('radar.settings',settings);lastSearchAt=Date.now();await search(query,limit,options);};
 $('stopSearch').onclick=()=>{runCancelled=true;progress('Поиск остановится после текущего запроса.');};
}
 $('searchBtn').onclick=()=>hostedFeed?(hostedSearch?void hostedSearch():toast('Панель поиска ещё загружается. Повторите через несколько секунд.')):searchModal();
function progress(s){$('feedStatus').textContent=s;if($('searchStatus'))$('searchStatus').textContent=s;}
async function enrich(ids){let collected=[],failed=0;const raw=await api('groups.getById',{group_ids:ids.join(','),fields:'name,screen_name,members_count,city,activity,description,has_photo,cover,can_message,deactivated'});const rows=groupRows(raw,ids,{allowIncomplete:true});for(const g of rows){if(runCancelled)break;if(!isLeadFitGroup(g))continue;let wall;try{wall=await api('wall.get',{owner_id:-g.id,count:5,filter:'all'});}catch(e){if(!(auth.connected||serverConnected))throw e;failed++;}collected.push({...normalizeGroup(g,wall),verifiedAt:Date.now(),verification:'groups.getById'});progress(`Проверено ${collected.length} из ${rows.length}. Недоступных стен: ${failed}.`);}return {collected,failed};}
function leadTerms(value){return String(value||'').split(/[\n,;]+/).map(s=>s.trim().toLowerCase()).filter(Boolean);}
function leadFit(g,options){
 const hay=`${g.name||''} ${g.category||''} ${g.description||''} ${g.city||''}`.toLowerCase();
 if(!isLeadFitGroup(g))return false;
 if(leadTerms(options.minus).some(term=>hay.includes(term)))return false;
 if(options.region&&!(g.city||'').toLowerCase().includes(options.region.toLowerCase()))return false;
 if(Number.isFinite(options.membersMin)&&options.membersMin>0&&(g.members===null||g.members<options.membersMin))return false;
 if(Number.isFinite(options.membersMax)&&options.membersMax>0&&(g.members===null||g.members>options.membersMax))return false;
 if(Number.isFinite(options.postsMin)&&g.posts!==null&&g.posts<options.postsMin)return false;
 if(Number.isFinite(options.postsMax)&&options.postsMax>0&&(g.posts===null||g.posts>options.postsMax))return false;
 if(Number.isFinite(options.lastPostDays)&&options.lastPostDays>0&&(g.latestPost===null||Date.now()-g.latestPost*1000>options.lastPostDays*86400000))return false;
 if(options.opportunities&&!(g.posts!==null&&g.posts<=3||g.avatar===false||g.cover===false))return false;
 return true;
}
async function search(query,limit,options={}){
 if(busy)return;busy=true;runCancelled=false;
 if($('runSearch'))$('runSearch').disabled=true;$('searchBtn').disabled=true;
 let processed=0,newCount=0,failed=0;
 try{
  const plan=searchPlan(query,limit), exhausted=new Set(), unique=new Set();
  mode='live';render();
  freshFilter=false;
  for(const page of plan){
   if(runCancelled)break;if(exhausted.has(page.q))continue;
   progress('Ищем: '+page.q+'. Уже собрано '+unique.size+' разных сообществ…');
   const result=await api('groups.search',{...page,sort:0});
   if(!Array.isArray(result?.items))throw Error('Неожиданный ответ поиска ВК.');
   if(result.items.length<page.count)exhausted.add(page.q);
   for(const g of result.items)unique.add(g.id);
  }
  const ids=[...unique], before=new Set(live.map(g=>g.id));
  for(let offset=0;offset<ids.length&&!runCancelled;offset+=100){
   const result=await enrich(ids.slice(offset,offset+100));
   const now=Date.now(), known=new Map(live.map(g=>[g.id,g]));
   result.collected=result.collected.map(g=>({...g,firstSeen:known.get(g.id)?.firstSeen||now})).filter(g=>leadFit(g,options)&&(!options.recentHours||now-(g.firstSeen||now)<=options.recentHours*3600000));
   failed+=result.failed;processed+=result.collected.length;
   newCount+=result.collected.filter(g=>!before.has(g.id)).length;
   live=mergeGroups(live,result.collected);persist();render();
  }
  progress((runCancelled?'Остановлено. ':'')+'Проверено: '+processed+'. Впервые найдено: '+newCount+'. Стен недоступно: '+failed+'. Даты создания не подтверждены.');
  toast('Новых сообществ в базе: '+newCount);
 }catch(e){progress(e.message+' Уже обработано и сохранено: '+processed+'.');toast(e.message);}
 finally{busy=false;$('searchBtn').disabled=false;if($('runSearch'))$('runSearch').disabled=false;}
}
function importModal(){modal('Импорт сообществ',`<p>Вставьте ссылки или ID из вашей подборки, в том числе из приложения-источника. По одному на строке. До 100 сообществ за раз.</p><textarea id="importText" rows="6" placeholder="https://vk.ru/club123456\npublic654321\nshort_name"></textarea><button id="doImport" class="primary">Проверить и добавить</button><p id="importStatus" style="margin-top:15px" aria-live="polite">Для загрузки данных требуется подключение ВК.</p>`);$('doImport').onclick=async()=>{const parsed=parseGroups($('importText').value);if(parsed.invalid.length)return $('importStatus').textContent='Не удалось распознать: '+parsed.invalid.slice(0,4).join(', ');if(!parsed.ids.length||parsed.ids.length>100)return $('importStatus').textContent='Добавьте от 1 до 100 ссылок или ID.';if(!(auth.connected||serverConnected))return $('importStatus').textContent='Сначала подключите ВК через настройки. Ваш текст останется до закрытия окна.';if(busy)return $('importStatus').textContent='Дождитесь завершения текущего поиска.';busy=true;runCancelled=false;$('doImport').disabled=true;$('importStatus').textContent='Загружаем данные…';try{const {collected,failed}=await enrich(parsed.ids);live=mergeGroups(live,collected.map(g=>({...g,source:'Импорт ссылок'})));mode='live';freshFilter=false;persist();render();if($('importStatus'))$('importStatus').textContent=`Добавлено / обновлено: ${collected.length}. Стен недоступно: ${failed}.`;}catch(e){if($('importStatus'))$('importStatus').textContent=e.message;}finally{busy=false;if($('doImport'))$('doImport').disabled=false;}};}
$('importNav').onclick=importModal;
$('exportBtn').onclick=()=>{const blob=new Blob([JSON.stringify({version:1,mode,exportedAt:new Date().toISOString(),groups:groups()},null,2)],{type:'application/json'});const url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download=`vk-leads-${mode}-${new Date().toISOString().slice(0,10)}.json`;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);};
const launchId=Number(new URLSearchParams(location.search).get('vk_app_id'));if(launchId>0){settings.appId=launchId;mode='live';write('radar.settings',settings);}
persist();
render();
void checkMessaging();
if(!hostedFeed)setInterval(()=>{if(!document.hidden&&view!=='templates')render();},60000);

let collectorSignature='';
(hostedFeed?initHostedFeed:initCollector)(s=>{
 serverConnected=s.connected;
 if(s.hosted){
   hostedSnapshotIds=new Set(s.groups.map(g=>g.id));
   hostedSnapshotUpdatedAt=Number.isFinite(s.updatedAt)?s.updatedAt:hostedSnapshotUpdatedAt;
   const signature=String(s.updatedAt)+':'+s.groups.map(g=>g.id).join(',');
   if(signature!==collectorSignature){collectorSignature=signature;live=mergeHostedSnapshot(live,s.groups.filter(isVerifiedGroup),progressState);mode='live';freshFilter=false;}
   render();return;
 }
 if(freshFilter&&freshObservationStartedAt)for(const g of s.groups||[]){const at=g.observation?.appearance?.to;if(g.observation?.appearance?.kind==='candidate'&&Number.isFinite(at)&&at>=freshObservationStartedAt)freshSessionIds.add(g.id);}
 const signature=JSON.stringify(s.groups);
 if(signature!==collectorSignature){collectorSignature=signature;live=mergeGroups(live,(s.groups||[]).filter(isVerifiedGroup));mode='live';persist();}
 render();
},()=>live.filter(g=>isVerifiedGroup(g)).map(g=>g.id),{
 api,isConnected:()=>auth.connected,onConnect:settingsModal,onSearch:searchModal,
 onRegisterSearch:fn=>{hostedSearch=fn;},
 onFreshStart:()=>{freshSessionIds=new Set();freshObservationStartedAt=Date.now();freshFilter=true;mode='live';render();},
 onAutoGroups:groups=>{const filtered=groups.filter(isVerifiedGroup),before=new Set(live.map(g=>g.id));live=mergeGroups(live,filtered);mode='live';freshFilter=false;if(filtered.length)autoFeedShown=true;persist();render();toast(`Проверка VK: ${filtered.filter(g=>!before.has(g.id)).length} новых подходящих карточек добавлено в ленту.`);},
 onFreshGroups:groups=>{const filtered=groups.filter(isFreshLead);filtered.forEach(g=>freshSessionIds.add(g.id));live=mergeGroups(live,filtered);mode='live';view='discover';freshFilter=true;snapshotMode=true;$('dateBasis').value='id';$('sort').value='id';document.querySelectorAll('.nav[data-view]').forEach(b=>b.classList.toggle('active',b.dataset.view===view));persist();render();$('feedStatus').textContent='Свежий снимок VK: повторы скрыты, крупные старые сообщества исключены.';},
 onRegisterAutoStart:fn=>{startAutoSearch=fn;if(auth.connected)fn();},
 onShowCandidates:(period='')=>selectPeriod(period),
 onReset:()=>{live=live.map(g=>{if(g.source!=='Наблюдение Mini App')return g;const {observation,...rest}=g;return rest;});persist();render();}
});
