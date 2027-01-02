import {LIVE_FEED_URL,liveFeedResolver,hostedCheckpoint,fetchCheckpoint,cachedCheckpoint,timedOut} from './feed-transport.js?v=11.60';
export {LIVE_FEED_URL,liveFeedResolver};
import {olderEvidence} from './freshness.js?v=11.60';
import {isLeadFitGroup} from './vk-data.js?v=11.60';
import {hasCandidateInterval,filterGroups} from './core.js?v=11.60';
export function syncPeriodButtons(period,root=document){
  root.querySelectorAll('[data-cloud-period],[data-period]').forEach(b=>{
    const active=(b.dataset.cloudPeriod??b.dataset.period)===period;
    b.classList.toggle('selected',active);b.setAttribute('aria-pressed',String(active));
  });
}
// Evaluate the batch before time filtering so identical shells do not keep
// reappearing one by one in the hourly feed. Do not remove them from tracking.
export function suppressEmptyClones(rows){
  const clusters=new Map(),skip=new Set();
  for(const g of rows){
    if(g.posts!==0||String(g.description||'').trim()||g.members>5||
       (g.city&&g.city!=='Город не указан'))continue;
    const key=g.name.normalize('NFKC').toLowerCase().replace(/ё/g,'е').replace(/[^\p{L}\p{N}]+/gu,' ').trim();
    if(key.length<16||key.split(' ').length<3)continue;
    if(!clusters.has(key))clusters.set(key,new Set());
    clusters.get(key).add(g.id);
  }
  for(const ids of clusters.values())if(ids.size>=5)for(const id of ids)skip.add(id);
  return skip.size?rows.filter(g=>!skip.has(g.id)):rows;
}
export function validateFeed(data,now=Date.now()){
  if(data?.version!==1||!Array.isArray(data.groups)||!['ok','waiting'].includes(data.status))throw Error('Некорректный ответ сборщика.');
  if(data.status==='waiting')return {...data,groups:[],stale:false};
  if(!Number.isFinite(data.updatedAt)||data.updatedAt>now+60000)throw Error('Некорректное время обновления.');
  if(data.groups.length&&!data.groups.some(g=>Number.isSafeInteger(g?.id)&&g.id>0&&typeof g.name==='string'&&g.collectorFeed===true))throw Error('В ленте нет данных сообществ.');
  const age=Math.max(0,now-data.updatedAt),stale=age>6*3600000,degraded=age>3600000;
  const maxAge=stale?3600000:degraded?6*3600000:3600000;
  const seen=new Set();
  const verified=stale?[]:data.groups.filter(g=>{
    if(!g||typeof g!=='object'||!Number.isSafeInteger(g.id)||g.id<=0||typeof g.name!=='string')return false;
    const a=g.observation?.appearance;
    if(seen.has(g.id)||g.collectorFeed!==true||!isLeadFitGroup(g)||g.available!==true||
       !hasCandidateInterval(g)||!Number.isFinite(a.from)||!Number.isFinite(a.to)||a.from>a.to||a.to>now||
       !Number.isFinite(g.verifiedAt)||now-g.verifiedAt>maxAge||g.verifiedAt>now||
       !Number.isFinite(g.observation?.wallCheckedAt)||now-g.observation.wallCheckedAt>maxAge||g.observation.wallCheckedAt>now||g.observation.wallError||
       olderEvidence(g,a,g.observation.oldestObservedPost,now)||
       !Number.isFinite(g.members)||g.members>500||g.wallUnavailable!==false)return false;
    seen.add(g.id);return true;
  });
  const groups=suppressEmptyClones(verified);
  return {...data,stale,degraded,groups,emptyClones:verified.length-groups.length};
}
const countLabel='В выбранном периоде с текущими фильтрами: ';
export function syncFeedCount(count,root=document){
  for(const id of ['cloudStatus','searchFeedback']){
    const el=root.getElementById(id);
    if(!el)continue;
    const label=el.textContent;
    const start=label.indexOf(countLabel);
    if(start===-1)continue;
    const offset=start+countLabel.length;
    const tail=label.slice(offset).replace(/^\d+(?=\.)/,String(count));
    const updated=label.slice(0,offset)+tail;
    if(updated!==label)el.textContent=updated;
  }
}
export function feedOutcome(data,count=data.groups.length){
  const code=data.collector?.errorCode;
  if(code==='missing_token')return {kind:'blocked',title:'Сборщик не подключён',message:'В GitHub отсутствует VK_SERVICE_TOKEN. Добавьте сервисный ключ и запустите сборщик. Вход в VK внутри приложения не подключает сервер.',setup:true};
  if(data.collector?.status==='error'&&data.groups.length)return {kind:'warning',title:'Проверка VK задержана',message:`Последний успешный снимок сохранён: ${data.groups.length} карточек доступны. Сборщик повторит проверку автоматически. Причина последнего запуска: ${code==='collection_failed'?'временная ошибка VK или сети':'ошибка запуска'}.`,setup:false};
  if(data.collector?.status==='error')return {kind:'error',title:'Ошибка серверного сбора',message:'Успешного снимка пока нет. Сборщик повторит запуск автоматически; проверьте журнал только если ошибка сохраняется несколько часов.',setup:true};
  if(data.status==='waiting')return {kind:'blocked',title:'Поиск ещё не активирован',message:'Сборщик ещё не опубликовал первую успешную проверку. Добавьте VK_SERVICE_TOKEN в GitHub Secrets и запустите Collect VK communities.',setup:true};
  if(data.stale)return {kind:'error',title:'Сборщик временно недоступен',message:'Последняя проверка '+new Date(data.updatedAt).toLocaleString('ru-RU',{timeZone:'Europe/Moscow'})+' МСК. Данные старше шести часов скрыты. Повторим загрузку автоматически через минуту.',setup:false};
  if(data.observation?.checked>0 && data.observation.tracked===0 && !data.observation.frontierProbes)return {kind:'blocked',title:'VK отвечает, но история новых ID не накоплена',message:`Проверено ID: ${data.observation.checked}. Доступных сообществ: ${data.observation.usable}. Ответов об удалённых или недоступных группах: ${data.observation.deleted}. Такие ответы не доказывают, что сообщество ещё не создано, и не попадают в ленту. Сборщик продолжит проверки по расписанию, но появление карточек пока не подтверждено.`,setup:false};
  const delayed=data.degraded;
  return {kind:delayed?'warning':'ready',title:delayed?'Обновление задержано':data.groups.length?'Лента обновлена':'В общей ленте пока нет кандидатов',message:`${countLabel}${count}. Всего в общей ленте: ${data.groups.length}. Последняя успешная проверка: ${new Date(data.updatedAt).toLocaleString('ru-RU',{timeZone:'Europe/Moscow'})} МСК.`+(delayed?' Показан последний рабочий снимок; GitHub Actions продолжит обновление автоматически.':'')+(data.observation?` Проверено ID: ${data.observation.checked}; доступны: ${data.observation.usable}; заглушки: ${data.observation.deleted}.`:'')+' Дата регистрации не подтверждена.',setup:false};
}
export function coverageText(data){
  const c=data.coverage;if(!c?.counts||!c.periods?.['1h']||!c.periods?.['1-3h'])return 'Полная статистика охвата появится после следующего запуска сборщика.';
  const n=c.counts;
  return `Охват последнего прохода: ${c.checkedThisPass} ID (${c.scanStart}–${c.scanEnd}). Это часть VK, не все новые сообщества. `+
    (c.secondLook?'Повторная проверка ближайших ID — '+c.secondLook.checked+'. Стали доступны — '+c.secondLook.transitions+'. Повторно проверено профилей — '+(c.requalified||0)+'. '+(c.secondLook.interrupted?'Дополнительная проверка прервалась. ':''):'')+
    (c.gapSeconds!==null?`Пауза между проходами: ${Math.round(c.gapSeconds/60)} мин. `:'')+
    `В сохранённой базе: ${c.tracked}. Готовы к показу: ${n.published}; ждут проверки: ${n.pendingVerification}; исключены по контенту: ${n.adult||0}; не подходят по тематике: ${n.irrelevant}; не подходят по аудитории: ${n.audience}; старые материалы: ${n.oldPosts}; недоступны/ошибка стены: ${n.unavailable+n.wallError+n.withdrawn}; без интервала: ${n.withoutInterval}; вне последних суток: ${n.olderInterval||0}. `+
    `Пересекают границы периода и не включены в точную подборку: последний час — ${c.periods['1h'].uncertainBoundary}, 1–3 часа — ${c.periods['1-3h'].uncertainBoundary}. `+
    (data.emptyClones?`Скрыты пустые страницы с массово повторяющимися названиями (${data.emptyClones}). `:'')+
    (c.retentionDropped?`Удалено из истории из-за ограничения хранения: ${c.retentionDropped}. `:'')+
    'Количество карточек не равно числу созданных в VK групп. Интервал наблюдения не подтверждает регистрацию.';
}
export async function newestFeed({urls,fetchImpl,now,timeoutMs}){
 const results=await Promise.allSettled(urls.map(url=>fetchCheckpoint({url,now,fetchImpl,timeoutMs,validate:validateFeed})));
 const feeds=results.filter(r=>r.status==='fulfilled').map(r=>r.value).sort((a,b)=>(b.updatedAt||0)-(a.updatedAt||0));
 if(!feeds.length)throw results.find(r=>r.status==='rejected').reason;
 return feeds[0];
}

export function createFeedLoader({fetchImpl=fetch,onData,onState,clock=Date.now,url=LIVE_FEED_URL,
 fallbackUrls=String(url)===LIVE_FEED_URL?[new URL('./community-feed.json',import.meta.url)]:[],
 timeoutMs=String(url)===LIVE_FEED_URL?32000:15000,cache=String(url)===LIVE_FEED_URL?cachedCheckpoint:null,hedgeMs}){
 let pending=null,lastRaw=null,addedTotal=0;
 const known=new Set(),hosted=String(url)===LIVE_FEED_URL;
 const resolveLive=liveFeedResolver({fetchImpl,clock});
 function renderSnapshot(incoming,recovery=false){
   const hadSnapshot=!!lastRaw;
   const older=!!lastRaw&&(!incoming?.updatedAt||incoming.updatedAt<lastRaw.updatedAt);
   const raw=older?lastRaw:incoming;
   const data=validateFeed(raw,clock());
   const changed=!!lastRaw&&data.updatedAt>lastRaw.updatedAt;
   const added=changed?data.groups.filter(g=>!known.has(g.id)).length:0;
   data.refresh={checkedAt:clock(),added,addedTotal:addedTotal+added,firstLoad:!hadSnapshot,snapshotChanged:changed,olderSnapshotIgnored:older,recovered:recovery};
   const count=onData(data);
   addedTotal+=added;data.groups.forEach(g=>known.add(g.id));
   if(!older&&data.status==='ok'&&!data.stale){
     lastRaw=raw;
     if(!recovery&&cache&&(changed||!hadSnapshot))void Promise.resolve().then(()=>cache(raw)).catch(()=>{});
   }
   const result=feedOutcome(data,count);
   if((recovery||older)&&!data.stale){
     result.kind='warning';result.setup=false;
     result.title='Показана последняя сохранённая подборка';
     result.message='Свежая проверка пока недоступна. Повторим автоматически. '+result.message;
   }else if(result.kind==='ready'&&hadSnapshot){
     result.title=added?'Получены новые карточки':changed?'Сборщик обновил проверку':'Новых данных от сборщика пока нет';
     result.message=(changed?'Новых карточек в общей ленте — '+added+'. ':'Снимок не изменился. ')+result.message;
   }
   return result;
 }
 return ()=>{
  if(pending)return pending;
  onState({kind:'loading',title:'Проверяем ленту…',message:'Загружаем последнюю проверку сборщика и применяем выбранный период.'});
  pending=Promise.resolve().then(async()=>{
    try{
      const task=hosted?hostedCheckpoint({resolveLive,pages:fallbackUrls,fetchImpl,clock,timeoutMs,hedgeMs,previous:lastRaw,validate:validateFeed})
        :newestFeed({urls:[url,...fallbackUrls],fetchImpl,now:clock(),timeoutMs});
      if(!lastRaw&&cache){
        // Handle rejection even if a slow disk read is still in progress.
        task.catch(()=>{});
        try{
          const saved=await cache();
          if(saved?.status==='ok'&&clock()-saved.updatedAt<=6*3600000&&saved.updatedAt<=clock()){
            renderSnapshot(saved,true);
            onState({kind:'loading',title:'Обновляем сохранённую подборку…',message:'Проверяем, появились ли новые карточки.'});
          }
        }catch{}
      }
      const raw=await task;
      const result=renderSnapshot(raw);
      onState(result);return result;
    }catch(e){
      if(lastRaw){
        try{
          const result=renderSnapshot(lastRaw,true);
          onState(result);return result;
        }catch{}
      }
      const message=timedOut(e)?'Загрузка не завершилась за '+Math.ceil(timeoutMs/1000)+' секунд.':
        e instanceof TypeError?'Не удалось связаться с источниками.':'Не удалось получить целый файл с данными.';
      const result={kind:'error',title:'Лента временно недоступна',message:message+' Повторим автоматически через минуту. Можно обновить вручную.',setup:false};
      onState(result);return result;
    }finally{pending=null;}
  });
  return pending;
 };
}
export function startFeedRefresh(refresh,{doc=document,win=window,every=setInterval,cancel=clearInterval,clock=Date.now}={}){
  let last=-Infinity;
  const tick=()=>{if(doc.hidden||clock()-last<5000)return;last=clock();void refresh();};
  const timer=every(tick,60000);
  doc.addEventListener('visibilitychange',tick);win.addEventListener('focus',tick);win.addEventListener('online',tick);
  tick();
  return ()=>{cancel(timer);doc.removeEventListener('visibilitychange',tick);win.removeEventListener('focus',tick);win.removeEventListener('online',tick);};
}
export function initHostedFeed(onUpdate,_seed,options){
  const el=document.getElementById('collectorPanel');
  el.innerHTML=`<div class="sectionheading"><div><h2>Постоянный сборщик</h2><p>Работает на GitHub при закрытом приложении. Без ввода ID.</p></div><span id="cloudBadge">Подключение…</span></div>
    <div class="leadPeriodButtons"><button class="secondary" data-cloud-period="">Последние 24 часа</button><button class="secondary" data-cloud-period="1h">Появились за последний час</button><button class="secondary" data-cloud-period="1-3h">Появились за 1–3 часа</button><button class="secondary" data-cloud-period="3h">Все за 3 часа</button><button class="secondary" data-cloud-period="today">Появились сегодня</button></div>
    <button class="primary" id="cloudRefresh">Обновить подходящие сообщества</button>
    <p id="cloudStatus" role="status" aria-live="polite"></p>
    <p id="cloudRefreshInfo" class="refreshInfo">Автообновление каждую минуту, пока приложение открыто.</p>
    <details><summary>Охват поиска и причины отсева</summary><p id="cloudCoverage"></p></details>
    <div id="cloudSetup" hidden><p>Подключение требуется один раз владельцу приложения. Посетителям ключ не нужен.</p><a class="link" href="https://github.com/German22Fed/vk-leads/settings/secrets/actions" target="_blank" rel="noopener noreferrer">Добавить VK_SERVICE_TOKEN ↗</a> · <a class="link" href="https://github.com/German22Fed/vk-leads/actions/workflows/vk-collector.yml" target="_blank" rel="noopener noreferrer">Запустить сборщик / журнал ошибок ↗</a></div>
    <small>Кандидаты у растущей верхней границы ID: раньше VK возвращал заглушку, теперь — доступное сообщество. Начальная база, повторы и обнаруженные старые материалы исключаются. Период целиком ограничивает интервал перехода, а не дату регистрации. Сборщик повторяет проверки в рабочем сеансе с целевым интервалом 5 минут; запросы и очередь GitHub могут задержать обновление. Ранее скрытые или восстановленные группы полностью исключить нельзя.</small>`;
  const status=document.getElementById('cloudStatus'),badge=document.getElementById('cloudBadge'),button=document.getElementById('cloudRefresh');
  const mainButton=document.getElementById('searchBtn'),summary=document.getElementById('searchFeedback');
  syncPeriodButtons(document.getElementById('period').value);
  const refresh=createFeedLoader({...window.leadsAccess,onData:data=>{
    document.getElementById('cloudRefreshInfo').textContent=`Лента проверена: ${new Date(data.refresh.checkedAt).toLocaleTimeString('ru-RU',{timeZone:'Europe/Moscow'})} МСК. Новых карточек за эту сессию: ${data.refresh.addedTotal}. Автообновление — каждую минуту.`+(data.refresh.olderSnapshotIgnored?' Сервер вернул старый снимок; сохранена более свежая лента.':'');
    if(data.refresh.recovered)document.getElementById('cloudRefreshInfo').textContent='Лента сохранена '+new Date(data.updatedAt).toLocaleString('ru-RU',{timeZone:'Europe/Moscow'})+' МСК. Следующая попытка через минуту.';
    document.getElementById('cloudCoverage').textContent=coverageText(data);
    onUpdate({connected:false,groups:data.groups,hosted:true,updatedAt:data.updatedAt,degraded:data.degraded});
    // Period counts are rendered by the app with personal statuses and filters.
    return Number(document.getElementById('listCount').textContent)||0;
  },onState:s=>{
    const loading=s.kind==='loading';button.disabled=mainButton.disabled=loading;
    button.textContent=loading?'Проверяем ленту…':'Обновить подходящие сообщества';mainButton.textContent=loading?'Проверяем ленту…':'Обновить подходящие сообщества';
    badge.textContent=s.title;status.textContent=s.message;document.getElementById('cloudSetup').hidden=!s.setup;
    const empty=document.getElementById('emptyText');
    if(empty&&s.kind==='error'&&document.getElementById('listCount')?.textContent==='0')empty.textContent=s.message;
    if(summary){summary.hidden=false;summary.textContent=s.title+'. '+s.message;summary.dataset.state=s.kind;}
  }});
  const search=()=>{document.getElementById('dateBasis').value='appeared';options.onShowCandidates?.(document.getElementById('period').value);return refresh();};
  options.onRegisterSearch?.(search);
  // Period buttons only choose a criterion; refresh happens from the explicit update button.
  el.querySelectorAll('[data-cloud-period]').forEach(b=>b.onclick=()=>options.onShowCandidates?.(b.dataset.cloudPeriod));
  button.onclick=()=>void search();
  return startFeedRefresh(refresh);
}
