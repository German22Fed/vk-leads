// Both the dashboard and the reporting service use Moscow calendar days.
export const DAY=86400000;
export const dayStart=at=>Math.floor((at+10800000)/DAY)*DAY-10800000;
export function periodBounds(days,now){
 const today=dayStart(now);
 if(days===-1)return [today-DAY,today];
 if(![1,7,30].includes(days))throw Error('Неверный период');
 return [today-(days-1)*DAY,today+DAY];
}
export const actions={
 visit:'Вход',search:'Обновление подбора',draft:'Запрос диалога',unsent:'Не отправлено',manual:'Отметка «Написал»',
 box:'Окно VK · успешный результат',api:'Успех по данным приложения',replied:'Ответили',interested:'Есть интерес',client:'Клиент',
 reset:'Сброс статуса',hidden:'Не подходит',saved:'Сохранено',opened:'Отметка «Диалог открыт»'
};
export const requiresGroup=kind=>!['visit','search'].includes(kind);
export function deviceLabel(ua,platform='',touch=0){
 const os=/Android/i.test(ua)?'Android':/iPad/i.test(ua)||/Macintosh/i.test(ua)&&touch>1?'iPad':/iPhone|iPod/i.test(ua)?'iPhone':
   /Windows/.test(ua)?'Windows':/Mac OS/.test(ua)?'macOS':/Linux/.test(ua)?'Linux':'Устройство';
 const app=platform?'VK':/YaBrowser/.test(ua)?'Яндекс':/Edg/.test(ua)?'Edge':/Firefox|FxiOS/.test(ua)?'Firefox':
   /Chrome|CriOS/.test(ua)?'Chrome':/Safari/.test(ua)?'Safari':'Браузер';
 return os+' · '+app;
}
export function localReport(events,days,now,device){
 const [from,to]=periodBounds(days,now);
 const key=e=>[e.person||0,e.gid].join('/');
 const reset=new Map();
 for(const e of events)if(e.kind==='reset'&&e.at<=now)reset.set(key(e),Math.max(reset.get(key(e))||0,e.at));
 const rows=events.filter(e=>e.at>=from&&e.at<to&&e.at<=now&&
   (!['manual','replied','interested','client'].includes(e.kind)||e.at>(reset.get(key(e))||0)));
 function metrics(list){
  const n=kind=>list.filter(e=>e.kind===kind).length;
  const unique=(...kinds)=>new Set(list.filter(e=>kinds.includes(e.kind)).map(e=>e.gid)).size;
  return {visits:n('visit'),searches:n('search'),drafts:unique('draft'),sent:unique('manual','api','box'),api:unique('api'),manual:unique('manual'),saved:unique('saved'),hidden:unique('hidden'),
   replied:unique('replied','interested','client'),interested:unique('interested','client'),clients:unique('client')};
 }
 const totals=metrics(rows);
 const person={...totals,name:'Вы',id:0,last:events.at(-1)?.at,active:1};
 return {from,to,totals,people:[person],devices:[{...person,person:0,label:device}],daily:Array.from({length:Math.round((to-from)/DAY)},(_,i)=>{
 const day=from+i*DAY;return {day,...metrics(rows.filter(e=>dayStart(e.at)===day))};
 }),history:rows.slice(-60).reverse().map(e=>({...e,name:e.name||'Вы',label:e.label||device}))};
}
