// UI hint only. The server verifies each signed launch separately.
export const isManager=id=>id==='577137197'||id==='200001135035';
// Encrypted per-installation outbox. VK credentials never go into the packets.
export function syncEngine(log,write,notify,clock=Date.now){
 let timer,running=false,revision=0,dirty=false,delay=3000,lastProof=0;
 const enabled=()=>!!log.signed&&!!log.get('syncFrom');
 function schedule(ms=650){
  if(!enabled())return;
  dirty=true;
  if(!timer&&!running)timer=setTimeout(()=>{timer=null;void flush();},ms);
 }
 function toggle(on){
  revision++;clearTimeout(timer);timer=null;dirty=false;
  log.put('syncFrom',on?clock():0);log.put('outbox',null);
  if(on){
   const visits=log.events().filter(e=>e.kind==='visit');
   const last=visits.at(-1);
   if(last&&clock()-last.at<1800000)log.put('initialVisit',last.eid);
   else {log.put('initialVisit',null);log.record('visit');}
   schedule(0);
  }else notify('Синхронизация выключена.');
 }
 async function flush(){
  if(!enabled()||running)return;
  running=true;dirty=false;
  const rev=revision,from=log.get('syncFrom');
  let retry=false;
  try{
   notify('Обновляем хранилище VK…');
   if(isManager(log.account)&&(!lastProof||clock()-lastProof>3600000)){
    const value=await log.packet([]);
    if(rev!==revision)return;
    await write('vl59_owner',value);lastProof=clock();
   }
   const initial=log.get('initialVisit');
   const rows=log.events().filter(e=>e.at>=from||e.eid===initial);
   let state=log.get('outbox')||{slot:log.get('slot')??-1};
   let cursor=rows.findIndex(e=>e.eid===state.last)+1;
   let first=rows.findIndex(e=>e.eid===state.first);
   while(cursor<rows.length&&revision===rev){
    let slot=state.slot;
    if(!cursor||first<0||cursor-first>=16){first=cursor;slot=(slot+1)%48;}
    let end=Math.min(first+16,rows.length),value;
    for(;;){
     try{value=await log.packet(rows.slice(first,end));break;}
     catch(err){
      if(err.message!=='large'||end-first<=1)throw err;
      if(end-1<=cursor){first=cursor;slot=(slot+1)%48;}
      else end--;
     }
    }
    if(revision!==rev)return;
    await write('vl59_'+log.device.slice(0,16)+'_'+slot,value);
    if(revision!==rev)return;
    state={slot,first:rows[first].eid,last:rows[end-1].eid};
    log.put('outbox',state);log.put('slot',slot);cursor=end;
    if(cursor<rows.length)await new Promise(r=>setTimeout(r,450));
   }
   if(revision===rev){delay=3000;notify('Действия сохранены в VK. Получение проверяется в панели руководителя.');}
  }catch(e){
   if(revision===rev){
    retry=true;
    notify(e.message==='expired'?'Запустите Mini App заново для обновления подписи VK.':e.message==='large'?'Пакет превышает лимит VK. Откройте приложение заново.':'VK не подтвердил запись. Подключите VK. Повторим автоматически.');
   }
  }finally{
   running=false;
   if(dirty||retry)schedule(retry?delay:500);
   if(retry)delay=Math.min(90000,delay*2);
  }
 }
 function reconnect(){
  if(!enabled())return;
  lastProof=0;
  const state=log.get('outbox');
  if(state?.last){
   const rows=log.events().filter(e=>e.at>=log.get('syncFrom')||e.eid===log.get('initialVisit'));
   const first=rows.findIndex(e=>e.eid===state.first);
   log.put('outbox',{slot:(state.slot+47)%48,last:first>0?rows[first-1].eid:null});
  }
  schedule(0);
 }
 return {enabled,toggle,schedule,flush,reconnect,stop:()=>{revision++;clearTimeout(timer);timer=null;dirty=false;}};
}
