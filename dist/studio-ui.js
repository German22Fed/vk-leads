// Progressive UI for the signed-in workspace. The gate owns authorization.
const $=id=>document.getElementById(id);
const one=s=>document.querySelector(s);
const symbol={
 menu:'M3 6h18M3 12h13M3 18h18',close:'M6 6l12 12M6 18 18 6',
 discover:'M18 10.5a7.5 7.5 0 1 1-15 0 7.5 7.5 0 0 1 15 0ZM16 16l5 5',
 history:'M3 4v5h5M3 9a9 9 0 1 1 .8 8M12 7v5l3 2',
 analytics:'M4 4v16h16M9 15v-4m5 4V5m5 10V8',
 saved:'M6 4a1 1 0 0 1 1-1h10a1 1 0 0 1 1 1v17l-6-4-6 4Z',
 pipeline:'M4 7h16a1 1 0 0 1 1 1v11H3V8a1 1 0 0 1 1-1ZM9 7V4h6v3M3 12q9 4 18 0M12 13v2',
 templates:'M5 4h14q2 0 2 2v10q0 2-2 2H9l-6 3V6q0-2 2-2ZM8 9h8M8 13h5',
 importNav:'M12 3v12m-5-5 5 5 5-5M4 15v5h16v-5',
 legalNav:'M9 3H5v18h14V8l-5-5H9ZM14 3v5h5M9 12h6M9 16h4',
 settingsBtn:'M9 14a5 5 0 0 0 7 0l4-4a5 5 0 0 0-7-7l-2 2M15 10a5 5 0 0 0-7 0l-4 4a5 5 0 0 0 7 7l2-2',
 filters:'M3 7h4m4 0h10M3 17h10m4 0h4M7 7a2 2 0 1 0 4 0 2 2 0 1 0-4 0Zm6 10a2 2 0 1 0 4 0 2 2 0 1 0-4 0Z',
 team:'M15 8a4 4 0 1 1-8 0 4 4 0 1 1 8 0ZM3 20v-1a6 5 0 0 1 6-5h4a6 5 0 0 1 6 5v1M18 5a4 4 0 0 1 0 7m2 3q2 1 2 4',
 bolt:'M14 2 4 14h7l-1 8 10-12h-7Z'
};
const icon=k=>'<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="'+symbol[k]+'"/></svg>';
const logo='<span class="studioMark" aria-hidden="true"><svg width="28" height="28" viewBox="0 0 32 32" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><path d="M27.5 12.5a12 12 0 1 1-8-8M22 17a6.1 6.1 0 1 1-7-7M16 16 26 6"/><circle cx="26" cy="6" r="3" fill="#92f3da" stroke="none"/></svg></span>';
function build(tag,cls,html){
 const el=document.createElement(tag);el.className=cls;el.innerHTML=html;return el;
}
function mount(){
 if(document.body.classList.contains('locked')||!window.HTMLDialogElement?.prototype.showModal)return;
 gate.disconnect();
 const shell=one('.shell'),side=one('.sidebar'),bar=one('.shell>header'),query=one('.searchfield');
 const opening=build('button','menuTrigger',icon('menu')+'<span>Меню</span>');
 opening.id='openNavigation';opening.type='button';opening.setAttribute('aria-label','Открыть меню');
 bar.prepend(opening);
 const brand=build('div','studioBrand',logo+'<strong>GRM Studio</strong>');
 opening.after(brand);
 const team=$('teamOpen');
 if(team)team.insertAdjacentHTML('afterbegin',icon('team'));
 let active=null;
 const drawers=[];
 function makeDrawer(id,title,trigger){
  const pane=build('dialog','studioDrawer', '<div class="drawerTop"><h2 id="'+id+'Title">'+title+'</h2><button type="button" class="drawerX" aria-label="Закрыть" autofocus>'+icon('close')+'</button></div>');
  pane.id=id;pane.setAttribute('aria-labelledby',id+'Title');
  trigger.setAttribute('aria-haspopup','dialog');trigger.setAttribute('aria-controls',id);
  trigger.setAttribute('aria-expanded','false');
  const content=build('div','drawerContent','');
  pane.append(content);document.body.append(pane);
  function close(){
   if(!pane.open)return;
   pane.close();finish();
  }
  function finish(){
   if(active!==pane||pane.open)return;
   active=null;trigger.setAttribute('aria-expanded','false');
   document.documentElement.classList.remove('drawerOpen');
   if(!document.body.classList.contains('locked'))trigger.focus({preventScroll:true});
  }
  trigger.addEventListener('click',()=>{
   if(document.body.classList.contains('locked')||active)return;
   pane.showModal();active=pane;
   content.scrollTop=0;trigger.setAttribute('aria-expanded','true');
   document.documentElement.classList.add('drawerOpen');
  });
  pane.addEventListener('close',finish);
  pane.addEventListener('cancel',e=>{e.preventDefault();close();});
  pane.addEventListener('click',e=>{
   if(e.target!==pane)return;
   const box=pane.getBoundingClientRect();
   if(e.clientX<box.left||e.clientX>box.right)close();
  });
  pane.querySelector('.drawerX').onclick=close;
  drawers.push(close);
  return {pane,content,close};
 }
 const menu=makeDrawer('navigationPanel','Меню',opening);
 menu.content.append(side);
 side.querySelector('.brand').remove();
 side.querySelector('.workspace').innerHTML=logo+'<div>GRM Studio<small>VK Leads · Подбор клиентов</small></div>';
 side.querySelector('.navlabel').textContent='Разделы';
 side.querySelector('.second').textContent='Сервис';
 side.querySelector('.sidebottom small').textContent='VK Leads · 11.82';
 side.querySelector('nav').setAttribute('aria-label','Разделы приложения');
 const nav=[...side.querySelectorAll('button.nav')];
 const labels={};
 for(const b of nav){
  const key=b.dataset.view||b.id;
  b.querySelector('span').innerHTML=icon(key);
  labels[key]=Array.from(b.childNodes).filter(n=>n.nodeType===3).map(n=>n.textContent).join('').trim();
 }
 const scrollPositions=new Map();
 let section;
 function syncSection(){
  const view=side.querySelector('[data-view].active')?.dataset.view||'discover';
  if(section===view)return;
  section=view;shell.dataset.section=view;
  $('crumb').textContent=labels[view];
  $('title').textContent=labels[view];
  nav.forEach(b=>b.dataset.view===view?b.setAttribute('aria-current','page'):b.removeAttribute('aria-current'));
 }
 const viewChanges=new MutationObserver(syncSection);
 nav.forEach(b=>viewChanges.observe(b,{attributes:true,attributeFilter:['class']}));
 syncSection();
 side.addEventListener('click',e=>{
  const target=e.target.closest('button.nav');
  if(!target){if(e.target.closest('#connectionAction'))menu.close();return;}
  const next=target.dataset.view;
  const y=window.scrollY;
  menu.close();
  if(!next)return;
  if(next===section){e.stopPropagation();return;}
  scrollPositions.set(section,y);
  requestAnimationFrame(()=>{
   if(section===next)window.scrollTo({top:scrollPositions.get(next)||0,behavior:'instant'});
  });
 },true);
 const filter=build('button','filterTrigger',icon('filters')+'Фильтры <b id="activeFilters"></b>');
 filter.type='button';filter.id='openFilters';
 query.querySelector('span').innerHTML=icon('discover');
 one('.filterbar').append(filter);
 const filters=makeDrawer('filterPanel','Фильтры',filter);
 const sorting=build('label','drawerField','Сортировка');sorting.append($('sort'));
 const basis=build('label','drawerField','Как определять новизну');basis.append($('dateBasis'));
 const chips=one('.chips');
 filters.content.append(sorting,basis,one('.recentPanel'),chips);
 const actions=build('div','drawerActions','<button type="button" class="primary" id="showFiltered">К результатам</button>');
 actions.prepend($('resetFilters'));filters.pane.append(actions);
 $('showFiltered').onclick=filters.close;
 const refreshFilters=()=>{
  const n=Array.from(chips.querySelectorAll('input:checked')).filter(c=>!c.disabled&&!c.closest('[hidden]')&&c.parentElement.style.display!=='none').length;
  $('activeFilters').textContent=String(n);$('activeFilters').hidden=!n;
  $('showFiltered').textContent='К результатам · '+$('listCount').textContent;
 };
 new MutationObserver(refreshFilters).observe($('listCount'),{childList:true,subtree:true,characterData:true});
 filters.content.addEventListener('change',refreshFilters);filter.addEventListener('click',refreshFilters);
 refreshFilters();
 // Keep the original data nodes and event listeners intact as the feed refreshes.
 const cloud=$('cloudRefresh');
 if(cloud){
  const panel=$('collectorPanel'),periods=panel.querySelector('.leadPeriodButtons');
  const labels={'':'24 часа','1h':'За час','1-3h':'1–3 часа','3h':'За 3 часа',today:'Сегодня'};
  periods.setAttribute('role','group');periods.setAttribute('aria-label','Период появления в наблюдении');
  for(const key of ['1h','1-3h','3h','today','']){
   const b=periods.querySelector('[data-cloud-period="'+key+'"]');
   b.dataset.label=labels[key];
   b.textContent=b.dataset.label+(b.textContent.match(/ · \d+$/)?.[0]||'');periods.append(b);
  }
  const details=build('details','sourceInfo','<summary>Как работает подбор</summary>');
  const heading=panel.querySelector('.sectionheading');
  heading.querySelector('h2').textContent='Период появления';
  heading.querySelector('p').textContent='По наблюдениям за ID сообществ. Точная дата создания неизвестна.';
  for(const el of [...panel.children])if(![heading,periods,cloud,$('cloudSetup')].includes(el))details.append(el);
  panel.append(details);
  const connect=build('details','vkInfo','<summary>Подключение и диагностика VK</summary>');
  connect.append($('connectionBanner'));
  side.insertBefore(connect,side.querySelector('.sidebottom'));
  shell.classList.add('studioHosted');
 }else{
  const area=one('.timePresets');
  $('collectorPanel').after(area);
 }
 const stats=one('.stats');
 const compact=matchMedia('(max-width: 700px)');
 const captions=[...stats.querySelectorAll('small')],full=captions.map(el=>el.textContent);
 const placeholder=$('filterQuery').placeholder;
 if(team)team.addEventListener('click',menu.close,true);
 function adapt(){
  const short=compact.matches;
  captions.forEach((el,i)=>el.textContent=short?['В базе','Новые','Приоритет','В работе'][i]:full[i]);
  $('filterQuery').placeholder=short?'Поиск в ленте':placeholder;
  if(team){
   if(short)side.querySelector('nav').after(team);
   else bar.querySelector('.headerRight .user').before(team);
  }
 }
 adapt();
 compact.addEventListener?.('change',adapt);
 for(const [i,el] of [...stats.querySelectorAll('.statIcon')].entries())el.innerHTML=icon(['discover','bolt','saved','pipeline'][i]);
 document.body.classList.add('studioReady');
 new MutationObserver(()=>{if(document.body.classList.contains('locked'))drawers.forEach(f=>f());}).observe(document.body,{attributes:true,attributeFilter:['class']});
}
const gate=new MutationObserver(mount);
gate.observe(document.body,{attributes:true,attributeFilter:['class']});
mount();
