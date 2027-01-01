'use strict';
(()=>{
 if(window.top!==window.self)return;
 const $=id=>document.getElementById(id);
 const state=s=>$('state').textContent=s;
 const key='leads.phone.v1',memo='leads.checked.v1';
 let token='',jobs=[],person='',busy=false;
 const read=()=>{try{return JSON.parse(localStorage.getItem(memo)||'{}')||{}}catch{return {}}};
 const buttonLock=v=>{
  busy=v;
  for(const id of ['bind','start','stop','refresh'])$(id).disabled=v||(id==='start'&&!jobs.length);
 };
 const clear=()=>{
  localStorage.removeItem(key);localStorage.removeItem(memo);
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
  const data=await call('list');person=data.person;
  const previous=await command('read',{person});
  let summary='';
  const checked=read();
  if(previous.id){
   let added=0;
   if(previous.rows.length)added=(await call('report',{person,rows:previous.rows})).added;
   for(const j of previous.checked)checked[j.gid]=j.at;
   localStorage.setItem(memo,JSON.stringify(Object.fromEntries(Object.entries(checked).filter(([,at])=>at>Date.now()-86400000))));
   summary='Проверено '+previous.checked.length+' • совпадений '+previous.rows.length+' • новых в отчёте '+added+'.\n'+
    (previous.reason||'')+(previous.checked.length>previous.rows.length?' Без совпадения или неподдерживаемая разметка — отправка не засчитана.':'');
   await command('clear',{id:previous.id});
   if(added)data.jobs=(await call('list')).jobs;
  }
  $('pair').hidden=true;$('work').hidden=false;
  $('who').textContent='Рабочая страница · id'+person;
  jobs=data.jobs.filter(j=>checked[j.gid]!==j.at).slice(0,10);
  if(!jobs.length)jobs=data.jobs.slice(0,10);
  $('results').textContent=summary;
  $('jobs').replaceChildren();
  for(const j of jobs){const badge=document.createElement('span');badge.textContent='club'+j.gid;$('jobs').append(badge);}
  $('start').textContent='Сверить чаты · '+jobs.length;
  state(data.jobs.length?'Доступно для сверки · '+data.jobs.length:'Рабочих переходов для сверки за сутки нет. Если только что открыли чат, обновите список чуть позже.');
 }
 async function run(fn){
  if(busy)return;
  buttonLock(true);state('Проверяем подключение…');
  try{await fn();}catch(e){
   if(e.message==='missing'){$('setup').open=true;state('Помощник не ответил. Проверьте установку скрипта и разрешения для сайта, затем обновите страницу.');}
   else if(e.message==='expired')state('Подключение истекло или код недействителен. Создайте новый код в «Моих отчётах».');
   else state('Не удалось завершить сверку. Обновите страницу для повторной попытки.');
  }finally{buttonLock(false);}
 }
 $('bind').onclick=()=>run(async()=>{
  const code=$('code').value.trim().toLowerCase().replace(/[\s-]/g,'');$('code').value='';
  if(!/^[a-f0-9]{24}$/.test(code)){state('Вставьте код для телефона из 24 символов.');return;}
  const grant=await call('pair',{code});
  token=grant.token;localStorage.setItem(key,token);await refresh();
 });
 $('start').onclick=e=>{
  if(!e.isTrusted||busy||!jobs.length)return;
  run(async()=>{
   const batch=await command('start',{person,jobs});
   if(!/^[a-f0-9]{24}$/.test(batch.id))throw Error('missing');
   location.replace('https://m.vk.ru/im?sel=-'+jobs[0].gid+'#grm-'+batch.id);
  });
 };
 $('refresh').onclick=()=>run(refresh);
 $('stop').onclick=()=>run(async()=>{
  await call('stop');clear();await command('clear');state('Телефон отключён.');
 });
 function launch(){
  run(async()=>{
   await command('ping');$('setup').open=false;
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
