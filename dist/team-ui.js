import {recorder} from './team-recorder.js?v=11.58';
import {renderReport} from './team-view.js?v=11.58';
const dialog=document.getElementById('teamDialog');
const log=recorder(window);
function onVisible(){if(!document.hidden)log.visit();}
onVisible();
document.addEventListener('visibilitychange',onVisible);
window.addEventListener('pageshow',onVisible);
window.addEventListener('leads-clear',()=>log.clear());
window.addEventListener('leads-action',e=>log.record(e.detail.kind,e.detail.gid));
document.addEventListener('click',e=>{if(e.isTrusted&&e.target.closest('#searchBtn,#cloudRefresh,#runSearch'))log.record('search');},true);
document.getElementById('teamOpen').onclick=()=>{
 log.visit();
 dialog.innerHTML='<div class="thead"><h2 id="teamTitle">Моя статистика</h2><button aria-label="Закрыть" type="button">×</button></div><p>'+log.label+(log.signed?' · VK '+log.account:' · Без входа через VK')+'</p>'+
 '<p class="tnote">На этом устройстве · '+(log.durable?'30 дней':'только текущий сеанс')+'. Сервер закрыт. Данные не отправляются автоматически.</p><div id="teamStats"></div>'+
 '<h3>Отчёт руководителю</h3><p>Файл за 30 дней содержит параметры запуска с VK ID, тип устройства, случайный код установки, время действий, статусы и ID сообществ. Переписка и текст предложения исключены. Делитесь только с руководителем.</p>'+
 (log.signed?'<button class="tprimary" id="makeReport">Подготовить отчёт</button><div id="teamFile" role="status"></div>':'<p>Для выгрузки запустите Mini App внутри VK.</p>')+
 (log.account==='577137197'?'<p><a target="_blank" rel="noreferrer" href="https://grm-team-stats.germanfed22.chatgpt.site/">Открыть закрытую панель руководителя ↗</a></p>':'');
 dialog.querySelector('.thead button').onclick=()=>dialog.close();
 renderReport(dialog.querySelector('#teamStats'),[{person:Number(log.account)||0,device:'local1',label:log.label,events:log.events()}]);
 dialog.showModal();dialog.scrollTop=0;
 const make=dialog.querySelector('#makeReport');
 if(!make)return;
 const box=dialog.querySelector('#teamFile');
 make.onclick=async()=>{
  make.disabled=true;box.textContent='Шифруем файл…';
  try{
   const file=await log.exportFile();if(!make.isConnected||!dialog.open)return;
   const url=URL.createObjectURL(file),a=document.createElement('a');
   a.download=file.name;a.href=url;a.textContent='Скачать .vkl';a.className='tprimary';box.replaceChildren(a);make.hidden=true;
   dialog.addEventListener('close',()=>URL.revokeObjectURL(url),{once:true});
   const data={files:[file]};
   if(navigator.canShare?.(data)){
    const send=document.createElement('button');send.textContent='Поделиться файлом';
    send.onclick=async()=>{try{await navigator.share(data);}catch(e){if(e.name!=='AbortError')send.textContent='Используйте скачивание';}};
    box.append(' ',send);
   }
  }catch(e){box.textContent=/^(Для свежей|Более 15)/.test(e.message)?e.message:'Не удалось зашифровать файл. Обновите VK и повторите.';make.disabled=false;}
 };
};
