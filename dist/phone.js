'use strict';
(()=>{
 if(window.top!==window.self)return;
 const $=id=>document.getElementById(id);
 const state=s=>$('state').textContent=s;
 const key='leads.phone.v1',memo='leads.checked.v1';
 let token='',jobs=[],person='',busy=false,activeJobs=[],modern=false,timer,leaving=false,inProgress=false;
 const autoKey='leads.phone.auto.81', historyKey='leads.phone.history.81', retries='leads.phone.retry.81';
 const selected=()=>!!token&&localStorage.getItem(key)===token&&localStorage.getItem(autoKey)==='1';
 function resetModes(){for(const k of [autoKey,historyKey,retries,memo])localStorage.removeItem(k);clearTimeout(timer);}
 function note(s){$('statusAuto').textContent=s;}
 function schedule(ms=45000){
  clearTimeout(timer);
  if(!modern||!selected()||document.hidden||leaving)return;
  timer=setTimeout(()=>{if(selected()&&!document.hidden&&!leaving)run(refresh);},ms);
 }
 function recordAttempts(list){
  const r=JSON.parse(localStorage.getItem(retries)||'{}');
  for(const j of list){
   const prev=r[j.gid],n=prev?.at===j.at?prev.n+1:1;
   r[j.gid]={at:j.at,n,next:Date.now()+(n===1?180000:1200000)};
  }
  localStorage.setItem(retries,JSON.stringify(Object.fromEntries(Object.entries(r).filter(([,v])=>v.at>Date.now()-172800000))));
 }
 function eligible(j){
  const r=JSON.parse(localStorage.getItem(retries)||'{}')[j.gid];
  return j.at<=Date.now()-10000&&(!r||r.at!==j.at||r.n<3&&r.next<=Date.now()&&Date.now()-j.at<7200000);
 }
 function plan(){
  clearTimeout(timer);
  if(!selected()||!modern){note('Автосверка выключена.');return;}
  if(document.hidden||leaving)return;
  if(inProgress){note('Другая вкладка проверяет чаты.');schedule();return;}
  if(!activeJobs.length){note('Автосверка включена. Новые переходы проверяются в активной вкладке каждые 45 секунд.');schedule();return;}
  note('Сверка начнётся через 4 секунды. Чатов в очереди · '+activeJobs.length+'. Для отмены снимите галочку.');
  timer=setTimeout(()=>{
   if(!selected()||document.hidden||busy||leaving)return;
   run(()=>startBatch(activeJobs,true));
  },4000);
 }
 function resume(){
  if(document.hidden){clearTimeout(timer);return;}
  if(!busy&&!leaving&&selected())schedule(800);
 }
 document.addEventListener('visibilitychange',resume);
 window.addEventListener('pageshow',e=>{if(e.persisted){leaving=false;resume();}});
 window.addEventListener('storage',e=>{if(e.key===key&&token!==e.newValue)location.reload();
  if(e.key===autoKey){$('auto').checked=selected();resume();}});
 $('auto').onchange=e=>{
  if(!e.isTrusted||!token||!modern)return;
  localStorage.setItem(autoKey,$('auto').checked?'1':'0');plan();
 };
 $('older').onchange=e=>{
  if(!e.isTrusted||!token||!modern)return;
  localStorage.setItem(historyKey,$('older').checked?'1':'0');run(refresh);
 };
 const read=()=>{try{return JSON.parse(localStorage.getItem(memo)||'{}')||{}}catch{return {}}};
 const buttonLock=v=>{
  busy=v;
  for(const id of ['bind','start','stop','refresh'])$(id).disabled=v||(id==='start'&&!jobs.length);
 };
 const clear=()=>{
  localStorage.removeItem(key);resetModes();
  token='';person='';jobs=[];$('work').hidden=true;$('pair').hidden=false;
  $('results').textContent='';$('jobs').replaceChildren();$('who').textContent='';
 };
 async function call(action,data={}){
  const ctrl=new AbortController(),timer=setTimeout(()=>ctrl.abort(),16000);
  try{
   const r=await fetch('https://grm-leads-access.germanfed22.chatgpt.site/mobile',{
    method:'POST',credentials:'omit',referrerPolicy:'no-referrer',redirect:'error',signal:ctrl.signal,
    body:JSON.stringify({action,...(token?{token}:{}),...data})
   });
   if(r.status===401){clear();throw Error('expired');}
   if(!r.ok)throw Error('offline');
   return await r.json();
  }finally{clearTimeout(timer);}
 }
 // Only numeric job fields cross the extension boundary, never the session.
 function command(op,body={}){
  return new Promise((resolve,reject)=>{
   const node=document.createElement('span');node.hidden=true;
   node.setAttribute('data-grm-request',JSON.stringify({op,...body}));document.body.append(node);
   const timer=setTimeout(()=>{node.remove();reject(Error('missing'));},4000);
   node.addEventListener('grm-reply',()=>{
    clearTimeout(timer);node.remove();
    try{const answer=JSON.parse(node.getAttribute('data-grm-result'));if(answer.error)throw Error();resolve(answer);}
    catch{reject(Error('missing'));}
   },{once:true});
   node.dispatchEvent(new Event('grm-command',{bubbles:true}));
  });
 }
 async function refresh(){
  if(token!==localStorage.getItem(key)){location.reload();return;}
  const options={history:modern&&localStorage.getItem(historyKey)==='1'};
  const data=await call('list',options);person=data.person;
  $('olderLabel').hidden=!(modern&&data.history);
  $('olderHelp').hidden=!!(modern&&data.history);
  $('older').checked=!!(options.history&&data.history);
  $('auto').checked=selected();
  $('auto').disabled=!modern;
  $('version').textContent=modern?'Скрипт 0.2.0 подключён':'Обновите скрипт до 0.2.0 в разделе установки и перезагрузите страницу.';
  const previous=await command('read',{person});
  inProgress=!!previous.running;
  let summary='';
  const checked=read();
  if(previous.id){
   if(previous.reason!=='Сверка завершена.'){
    localStorage.setItem(autoKey,'0');$('auto').checked=false;
   }
   let added=0;
   if(previous.rows.length)added=(await call('report',{person,rows:previous.rows})).added;
   recordAttempts(previous.checked);
   for(const j of previous.checked)checked[j.gid]=j.at;
   localStorage.setItem(memo,JSON.stringify(Object.fromEntries(Object.entries(checked).filter(([,at])=>at>Date.now()-172800000))));
   summary='Проверено '+previous.checked.length+' • совпадений '+previous.rows.length+' • новых в отчёте '+added+'.\n'+
    (previous.reason||'')+(previous.checked.length>previous.rows.length?' Без совпадения или неподдерживаемая разметка — отправка не засчитана.':'');
   await command('clear',{id:previous.id});
   if(previous.rows.length)data.jobs=(await call('list',options)).jobs;
  }
  $('pair').hidden=true;$('work').hidden=false;
  $('who').textContent='Рабочая страница · id'+person;
  activeJobs=data.jobs.filter(eligible).slice(0,10);
  jobs=data.jobs.filter(j=>checked[j.gid]!==j.at).slice(0,10);
  if(!jobs.length)jobs=data.jobs.slice(0,10);
  if(summary)$('results').textContent=summary;
  $('jobs').replaceChildren();
  for(const j of jobs){const badge=document.createElement('span');badge.textContent='club'+j.gid;$('jobs').append(badge);}
  $('start').textContent='Сверить чаты · '+jobs.length;
  state(data.jobs.length?'Доступно для сверки · '+data.jobs.length:'Рабочих переходов для сверки за сутки нет. Если только что открыли чат, обновите список чуть позже.');
  plan();
 }
 async function run(fn){
  if(busy||leaving)return;
  clearTimeout(timer);buttonLock(true);state('Проверяем подключение…');
  try{await fn();}catch(e){
   if(e.message!=='missing')schedule(60000);
   if(e.message==='missing'){$('setup').open=true;state('Помощник не ответил. Проверьте установку скрипта и разрешения для сайта, затем обновите страницу.');}
   else if(e.message==='expired')state('Подключение истекло или код недействителен. Создайте новый код в «Моих отчётах».');
   else state('Не удалось завершить сверку. Обновите страницу для повторной попытки.');
  }finally{buttonLock(false);if(inProgress)$('start').disabled=true;}
 }
 $('bind').onclick=()=>run(async()=>{
  const code=$('code').value.trim().toLowerCase().replace(/[\s-]/g,'');$('code').value='';
  if(!/^[a-f0-9]{24}$/.test(code)){state('Вставьте код для телефона из 24 символов.');return;}
  const grant=await call('pair',{code});
  resetModes();token=grant.token;localStorage.setItem(key,token);await refresh();
 });
 async function startBatch(list,automatic){
  if(document.hidden||!list.length||inProgress||token!==localStorage.getItem(key)||automatic&&!selected())return;
  const batch=await command('start',{person,jobs:list});
  if(!/^[a-f0-9]{24}$/.test(batch.id))throw Error('missing');
  if(document.hidden||automatic&&!selected()||token!==localStorage.getItem(key)){await command('clear',{id:batch.id});return;}
  leaving=true;
  location.replace('https://m.vk.ru/im?sel=-'+list[0].gid+'#grm-'+batch.id);
 }
 $('start').onclick=e=>{
  if(!e.isTrusted||busy||!jobs.length)return;
  run(()=>startBatch(jobs,false));
 };
 $('refresh').onclick=()=>run(refresh);
 $('stop').onclick=()=>run(async()=>{
  await call('stop');clear();await command('clear');state('Телефон отключён.');
 });
 function launch(){
  run(async()=>{
   modern=(await command('ping')).version==='0.2.0';$('setup').open=!modern;
   token=localStorage.getItem(key)||'';
   if(!token){$('pair').hidden=false;state('Скрипт установлен. Подключите телефон.');return;}
   await refresh();
  });
 }
 if(document.documentElement.dataset.grmPhone==='1')launch();
 else{
  const fallback=setTimeout(()=>state('Установите помощника и обновите страницу в этом браузере.'),1800);
  document.addEventListener('grm-ready',()=>{clearTimeout(fallback);launch();},{once:true});
 }
})();
