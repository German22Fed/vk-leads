// ==UserScript==
// @name         VK Leads · Сверка рабочих чатов
// @namespace    https://german22fed.github.io/vk-leads/
// @version      0.2.0
// @description  Проверка только выбранных рабочих диалогов по запросу сотрудника. Без чтения текста.
// @match        https://german22fed.github.io/vk-leads/phone.html*
// @match        https://m.vk.ru/im*
// @match        https://vk.ru/im*
// @match        https://m.vk.com/im*
// @match        https://vk.com/im*
// @grant        GM.getValue
// @grant        GM.setValue
// @grant        GM.deleteValue
// @inject-into  content
// @run-at       document-end
// @noframes
// ==/UserScript==
(async()=>{
 'use strict';
 if(window.top!==window.self)return;
 const key='grm-check-1',home='https://german22fed.github.io/vk-leads/phone.html';
 const read=async()=>JSON.parse(await GM.getValue(key,'null'));
 const save=b=>GM.setValue(key,JSON.stringify(b));
 const positive=n=>Number.isSafeInteger(n)&&n>0;
 const validJob=j=>positive(j.gid)&&j.gid<1e12&&positive(j.at)&&j.at>=Date.now()-172800000&&j.at<=Date.now()+60000;
 const active=b=>b&&Date.now()<b.expires;
 async function handle({op,person,jobs,id}){
  const b=await read();
  if(op==='ping')return {ok:true,version:'0.2.0'};
  if(op==='clear'){
   if(!id||b?.id===id)await GM.deleteValue(key);
   return {};
  }
  if(!/^[1-9]\d{0,11}$/.test(person))throw Error();
  if(op==='read'){
   if(!b)return {};
   if(b.person!==person||Date.now()>b.expires+3600000){await GM.deleteValue(key);return {};}
   if(!b.reason&&active(b))return {running:true};
   return {id:b.id,rows:b.rows,checked:b.checked,reason:b.reason||'Сверка прервана.'};
  }
  if(active(b)&&!b.reason)throw Error();
  if(op!=='start'||!Array.isArray(jobs)||!jobs.length||jobs.length>10||!jobs.every(validJob)||new Set(jobs.map(j=>j.gid)).size!==jobs.length)throw Error();
  const nonce=Array.from(crypto.getRandomValues(new Uint8Array(12)),v=>v.toString(16).padStart(2,'0')).join('');
  await save({person,id:nonce,jobs:jobs.map(({gid,at})=>({gid,at})),rows:[],checked:[],expires:Date.now()+300000});
  return {id:nonce};
 }
 if(location.origin+location.pathname===home){
  document.addEventListener('grm-command',async e=>{
   const node=e.target;
   try{node.setAttribute('data-grm-result',JSON.stringify(await handle(JSON.parse(node.getAttribute('data-grm-request')))));}
   catch{node.setAttribute('data-grm-result','{"error":true}');}
   node.dispatchEvent(new Event('grm-reply'));
  });
  document.documentElement.dataset.grmPhone='1';
  document.dispatchEvent(new Event('grm-ready'));
  return;
 }
 // Run only in an explicitly started, short-lived batch, never in unrelated tabs.
 const marker=location.hash.match(/^#grm-([0-9a-f]{24})$/);
 if(!marker)return;
 const b=await read();
 if(!active(b)||b.id!==marker[1])return;
 const job=b.jobs[b.checked.length];
 if(!job||!validJob(job))return;
 const peer=()=>{
  const url=new URL(location.href);
  if(!/^\/im(?:\/|$)/.test(url.pathname))return '';
  const path=url.pathname.match(/^\/im\/convo\/(-\d+)\/?$/)?.[1];
  const sel=url.searchParams.get('sel')||url.searchParams.get('peer');
  if(path&&sel&&path!==sel)return '';
  return path||sel;
 };
 if(peer()!==String(-job.gid))return;
 const root=document.createElement('div');
 root.style.cssText='position:fixed;top:max(8px,env(safe-area-inset-top));left:8px;right:8px;background:#192338;color:white;z-index:2147483647;border-radius:16px;padding:14px;display:flex;align-items:center;justify-content:space-between;font:600 14px/1.4 system-ui';
 const label=document.createElement('span'),stop=document.createElement('button');
 label.textContent='VK Leads · '+(b.checked.length+1)+' из '+b.jobs.length+' · club'+job.gid;
 stop.textContent='Стоп';stop.style.cssText='padding:10px 16px;border:0;border-radius:12px;background:white;color:#192338';
 root.append(label,stop);document.body.append(root);
 let stopped=false;
 stop.onclick=e=>{if(e.isTrusted){stopped=true;label.textContent='Останавливаем…';}};
 const message='[data-message-id],[data-msgid],[data-conversation-message-id],[data-cmid]';
 const skip='[hidden],[aria-hidden="true"],[data-forwarded],[data-reply],blockquote,[contenteditable="true"],[class*="ForwardedMessage"],[class*="ReplyMessage"],.im-mess--fwd,.im-mess--reply,[data-pending="true"],[data-failed="true"],[data-deleted="true"],[data-status="sending"],[data-status="pending"],[data-status="failed"],[data-status="error"],[data-status="deleted"],.im-mess_error,.im-mess_sending';
 function timestamp(el){
  const time=el.querySelector('time[datetime],time[data-time],[data-timestamp],[data-date]');
  const raw=el.dataset.timestamp||el.dataset.date||el.dataset.time||time?.dataset.timestamp||time?.dataset.date||time?.dataset.time||time?.getAttribute('datetime')||'';
  if(/^\d{10}(?:\d{3})?$/.test(raw))return Number(raw)*(raw.length===10?1000:1);
  return /^\d{4}-\d\d-\d\dT.*(Z|[+-]\d\d:\d\d)$/.test(raw)?Date.parse(raw):0;
 }
 function detect(){
  if(document.hidden||peer()!==String(-job.gid)||!active(b)||!root.isConnected)return;
  const owner=document.querySelector('[data-current-user-id]')?.dataset.currentUserId;
  if(owner&&owner!==b.person)return;
  for(const el of [...document.querySelectorAll(message)].slice(-100).reverse()){
   if(!el.getClientRects().length||getComputedStyle(el).visibility==='hidden'||el.closest(skip)||el.parentElement?.closest(message))continue;
   if(el.querySelector('[data-testid="message_error"],.im-mess--error,[data-status="sending"],[data-failed="true"],[data-forwarded],.im-mess--fwd,[class*="ForwardedMessage"]'))continue;
   const mid=Number(el.dataset.messageId||el.dataset.msgid||el.dataset.conversationMessageId||el.dataset.cmid);
   const cid=el.closest('[data-peer-id]')?.dataset.peerId;
   const senderEl=el.closest('[data-from-id],[data-sender-id],[data-author-id]');
   const sender=senderEl?.dataset.fromId||senderEl?.dataset.senderId||senderEl?.dataset.authorId;
   const outgoing=el.matches('[data-out="1"],[data-out="true"],[data-is-outgoing="true"],.im-mess_out,[class*="Message--outgoing"]');
   if(!positive(mid)||cid&&cid!==String(-job.gid)||sender&&sender!==b.person)continue;
   if(el.matches('[data-out="0"],[data-out="false"],[data-is-outgoing="false"],.im-mess_in,[class*="Message--incoming"]'))continue;
   if(sender!==b.person&&!(owner===b.person&&outgoing))continue;
   if(!cid&&!el.closest('[data-active-peer-id="-'+job.gid+'"]')&&!document.querySelector('header a[href="/club'+job.gid+'"],header a[href="/public'+job.gid+'"]'))continue;
   const sent=timestamp(el);
   if(positive(sent)&&sent>=job.at&&sent<=Math.min(Date.now()+5000,job.at+7200000))return {gid:job.gid,at:job.at,mid,sent};
  }
 }
 const delay=ms=>new Promise(resolve=>setTimeout(resolve,ms));
 let prior,matched;
 for(let i=0;i<16&&!stopped&&active(b);i++){
  await delay(500);
  if(peer()!==String(-job.gid)||!root.isConnected){root.remove();return;}
  if(document.hidden){stopped=true;break;}
  const row=detect();
  if(row&&prior?.mid===row.mid&&prior.sent===row.sent){matched=row;break;}
  prior=row;
 }
 if((await read())?.id!==b.id||peer()!==String(-job.gid)){root.remove();return;}
 if(!stopped&&!document.hidden&&active(b)&&root.isConnected){
  if(matched)b.rows.push(matched);
  b.checked.push(job);
 }else stopped=true;
 const next=b.jobs[b.checked.length];
 if(stopped||!next)b.reason=stopped?'Проверка остановлена.':'Сверка завершена.';
 await save(b);
 if(stopped||!next)location.replace(home);
 else location.replace('https://m.vk.ru/im?sel=-'+next.gid+'#grm-'+b.id);
})();
