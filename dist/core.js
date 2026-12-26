import {priority,sortProspects} from './lead-priority.js?v=11.60';
import {uniqueLeads} from './lead-identity.js';
import {ownedPhotoDate,olderEvidence,startingBusiness,intervalInside} from './freshness.js?v=11.60';
import {isAdultGroup, inspectContent} from './vk-data.js?v=11.60';
export const DEFAULT_TEMPLATE="Здравствуйте!\n\nМеня зовут Герман, я профессиональный дизайнер и руководитель команды GRM Studio.\n\nПредлагаю профессиональное оформление вашего сообщества ВКонтакте, которое поможет выделиться среди конкурентов, повысить доверие клиентов и сделать ваш бизнес более привлекательным.\n\nЧто входит в оформление:\n• Разработка стильной обложки и аватара\n• Создание единого фирменного стиля\n• Дизайн кнопок меню и виджетов\n• Оформление карточек товаров и услуг\n• Разработка визуальных элементов сообщества\n\nСтоимость оформления — всего 1 500 ₽!\n\nСделаю ваше сообщество стильным, современным и привлекательным для потенциальных клиентов.\n\nПримеры моих работ:\nhttps://vk.ru/club244382038\nhttps://vk.ru/club244359981\nhttps://vk.ru/club244244514\nhttps://vk.ru/club244555165\n\nХотели бы обновить оформление вашего сообщества? Буду рад сотрудничеству!\n\nОПЛАТА ТОЛЬКО ПОСЛЕ ПОЛНОГО ВЫПОЛНЕНИЯ РАБОТЫ!";
// Only migrate the known GRM portfolio blocks, preserving custom text and formatting.
const previousPortfolios = [
 ['club244382038','club244359981','club244244514','club240234680','club239999236'],
 ['club244382038','club244359981','club244244514','club231701229','club238903472'],
 ['club240234680','club239999236','remonthomee','club239566795'],
 ['talanteliay_saratov','desertschita','grm_studio','club231701229','club238903472']
];
export function migratePortfolio(text){
 const current=DEFAULT_TEMPLATE.match(/https:\/\/vk\.ru\/[\w.]+/g);
 return text.replace(/^(?:[ \t]*https:\/\/vk\.(?:ru|com)\/[\w.]+\/?[ \t]*)(?:\r?\n(?:[ \t]*\r?\n)*[ \t]*https:\/\/vk\.(?:ru|com)\/[\w.]+\/?[ \t]*){3,}(?=\r?$)/gm,block=>{
  const slugs=Array.from(block.matchAll(/https:\/\/vk\.(?:ru|com)\/([\w.]+)/gi),m=>m[1]);
  if(!previousPortfolios.some(old=>old.length===slugs.length&&old.every((v,i)=>slugs[i]===v)))return block;
  const sep=block.match(/\r?\n(?:[ \t]*\r?\n)*/)[0];
  return current.join(sep);
 });
}
// Migrate the stored offer without erasing the user's wording or links.
export function migrateOfferPrice(text) {
 return (typeof text==='string'&&text.trim()?text:DEFAULT_TEMPLATE)
  .replace(/(^|[^\d])2[ \u00a0\u202f]*000[ \u00a0\u202f]*(?:₽|руб(?:лей|ля|ль)?\.?|р\.)(?![а-я])/giu,(_,prefix)=>prefix+'1 500 ₽');
}
export function parseGroups(text){
 const tokens=text.trim().split(/[\s,;]+/).filter(Boolean), ids=[], invalid=[];
 for(let token of tokens){try{if(/^https?:\/\//i.test(token)){const u=new URL(token);if(!['vk.ru','vk.com','www.vk.ru','www.vk.com','m.vk.com','m.vk.ru'].includes(u.hostname))throw Error();token=u.pathname.replace(/^\/+|\/+$/g,'');}token=token.replace(/^(club|public)(?=\d+$)/,'');if(!/^(?:[1-9]\d*|[a-zA-Z][a-zA-Z0-9_.]{2,63})$/.test(token)||/^(app|id)\d+$/.test(token))throw Error();ids.push(token);}catch{invalid.push(token);}}
 return {ids:[...new Set(ids)],invalid};
}
export {priority as score};
export function mergeGroups(existing,incoming,now=Date.now()) {const map=new Map(existing.map(g=>[g.id,g]));for(const g of incoming){const prev=map.get(g.id);map.set(g.id,{...prev,...g,firstSeen:prev?.firstSeen??now,seen:prev?.seen??false,status:prev?.status??'new',saved:prev?.saved??false,checkedAt:now});}return [...map.values()];}
const HOUR=3600000;
export function timeWindow(period,now=Date.now(),minHours=0,maxHours=3){
 if(!period)return {from:0,to:now};
 if(period==='today'){const moscow=now+3*HOUR;return {from:Math.floor(moscow/86400000)*86400000-3*HOUR,to:now};}
 if(period==='custom'){
  if(minHours===''||maxHours==='')return null;
  const min=Number(minHours),max=Number(maxHours);
  if(!Number.isFinite(min)||!Number.isFinite(max)||min<0||max<=min||max>87600)return null;
  return {from:now-max*HOUR,to:now-min*HOUR};
 }
 const ranges={'1h':[0,1],'3h':[0,3],'1-3h':[1,3],'5h':[0,5],'24h':[0,24],'7d':[0,168],'30d':[0,720],'1':[0,24],'7':[0,168],'30':[0,720]};
 const range=ranges[period];return range?{from:now-range[1]*HOUR,to:now-range[0]*HOUR}:null;
}
// A creation timestamp is accepted only from an adapter with explicit provenance.
// VK search, firstSeen, first post and community ID never establish creation time.
export function creationTimestamp(g,allowDemo=false){const c=g.creation;if(!c||!Number.isFinite(c.at)||c.at<=0||c.precision!=='second')return null;if(c.kind==='demo')return allowDemo&&g.demo===true?c.at:null;return c.kind==='confirmed'&&typeof c.source==='string'&&c.source.trim()?c.at:null;}
export function hasCandidateInterval(g){
 const a=g.observation?.appearance,v=g.observation?.verdict;
 if(a?.kind==='candidate')return ['candidate_today','candidate_other_day'].includes(v);
 return a?.kind==='frontier_candidate'&&['frontier_today','frontier_other_day'].includes(v)&&a.method==='frontier_transition'&&
   Number.isSafeInteger(a.lowerId)&&g.id>a.lowerId&&['placeholder','omitted'].includes(a.previousResponse)&&Number.isInteger(a.priorChecks)&&a.priorChecks>=1;
}
export function filterGroups(groups,f,now=Date.now()){
 const effectivePeriod=f.view==='discover'&&f.dateBasis==='appeared'&&!f.period?'24h':f.period;
 const window=timeWindow(effectivePeriod,now,f.minHours,f.maxHours);
 const timestamp=g=>f.dateBasis==='created'?creationTimestamp(g,f.allowDemo===true):f.dateBasis==='appeared'?g.observation?.appearance?.to:g.firstSeen;
 const result=groups.filter(g=>{
 if(isAdultGroup(g))return false;
 if(f.view==='discover'&&olderEvidence(g,g.observation?.appearance,g.observation?.oldestObservedPost,now))return false;
 if(f.view==='discover'&&f.startingOnly&&!startingBusiness(g))return false;
 if(f.dateBasis==='id'&&!g.idDiscovery)return false;
 if(f.view==='saved'&&!g.saved)return false;
 if(f.view==='pipeline'&&g.status==='new')return false;
 if(f.view!=='pipeline'&&g.status==='hidden')return false;
 if(f.view==='discover'&&(g.handledDuplicate||['opened','sent','replied','interested','client'].includes(g.status)))return false;
 if(f.view==='discover'&&f.needsDesign&&!f.exact&&g.avatar===true&&g.cover===true)return false;
 if(f.view==='discover'&&f.noAvatar&&g.avatar!==false)return false;
 if(f.onlyNew&&g.seen)return false;
 if(f.exact&&!(g.posts>=2&&g.posts<=3&&g.avatar===true&&g.cover===true))return false;
 if(f.canMessage&&g.canMessage!==true)return false;
 if(f.query&&![g.name,g.city,g.category,g.description].some(s=>String(s||'').toLowerCase().replace(/ё/g,'е').includes(f.query.toLowerCase().replace(/ё/g,'е'))))return false;
 if(f.dateBasis==='appeared'){const a=g.observation?.appearance;if(!hasCandidateInterval(g)||!intervalInside(a,window)||g.available!==true)return false;}
 if(f.dateBasis!=='id'&&(f.period||f.dateBasis==='created')){const at=timestamp(g);if(!window||!Number.isFinite(at)||at<window.from||at>window.to)return false;}
 if(f.view==='discover'&&f.businessOnly&&!priority(g,now).business)return false;
 if(f.view==='discover'&&f.focusOnly&&!priority(g,now).focus)return false;
 return true;
 });
 if(!f.noSort){
  if(f.sort==='id'||f.sort==='new')result.sort((a,b)=>f.sort==='id'?b.id-a.id:(timestamp(b)||0)-(timestamp(a)||0)||b.id-a.id);
  else if(f.sort==='score'||f.sort==='launch')sortProspects(result,now,f.sort==='launch'&&f.view==='discover'&&f.dateBasis==='appeared');
 }
 return uniqueLeads(result,{groupNames:f.view==='discover'&&f.groupNames,byIdOnly:f.view==='saved'||f.view==='pipeline'});
}
// Estimate each change independently, after the same time and duplicate checks as the cards.
export function hourlyOptions(groups,f,now=Date.now()){
 if(f.view!=='discover'||f.dateBasis!=='appeared'||!['1h','1-3h','3h'].includes(f.period))return null;
 const w=timeWindow('3h',now),edge=now-HOUR;
 const recent=groups.filter(g=>intervalInside(g.observation?.appearance,w));
 const list=filterGroups(recent,{...f,noSort:true},now);
 const choices=[];
 for(const [key,label] of [
   ['noAvatar','остальные по вашему запросу'],['needsDesign','с аватаром и обложкой'],['startingOnly','свыше 10 постов или 150 подписчиков'],
   ['businessOnly','нужно проверить вручную'],['focusOnly','без приоритета'],['exact','без условия «2–3 поста и оформление»']
 ]){
   if(!f[key]||(key==='needsDesign'&&f.exact))continue;
   const extra=filterGroups(recent,{...f,[key]:false,noSort:true},now).length-list.length;
   if(extra>0)choices.push({key,label,extra});
 }
 const across=filterGroups(recent,{...f,period:'3h',noSort:false},now).filter(g=>{
  const a=g.observation.appearance;
  return a.from<edge&&a.to>edge;
 }).length;
 return {choices,across};
}
export function searchPlan(text,limit){
 const queries=[...new Set(text.split(/[\n;,]+/).map(s=>s.trim()).filter(Boolean))];
 if(!queries.length||queries.length>10)throw Error('Укажите от 1 до 10 тематик через запятую.');
 if(!Number.isInteger(limit)||limit<1||limit>1000)throw Error('Лимит поиска должен быть от 1 до 1000.');
 const plan=[];const budget=queries.map((_,i)=>Math.floor(limit/queries.length)+(i<limit%queries.length?1:0));
 for(let offset=0;offset<1000;offset+=100)queries.forEach((q,i)=>{if(budget[i]>offset)plan.push({q,offset,count:Math.min(100,budget[i]-offset)});});
 return plan;
}
export function messageFor(g,template){return template.replaceAll('{name}',g.name);}
export function dialogUrl(g,text){if(!Number.isSafeInteger(g.id)||g.id<=0)throw Error('Некорректный ID');return `https://vk.ru/im?sel=-${g.id}&msg=${encodeURIComponent(text)}`;}
// A fallback image URL is common even when VK explicitly returns has_photo=0.
function vkFlag(value){
 if(value===true||value===1||value==='1')return true;
 if(value===false||value===0||value==='0')return false;
 return null;
}
export function normalizeGroup(g,wall){
 const avatar=vkFlag(g.has_photo),cover=vkFlag(g.cover?.enabled);
 return {id:g.id,name:g.name,oldestOwnedPhotoAt:ownedPhotoDate(g.crop_photo?.photo,g.id),screenName:g.screen_name,city:g.city?.title||'Город не указан',category:g.activity||'Сообщество',members:g.members_count??null,posts:wall?.count??null,avatar,photo:avatar===false?'':g.photo_200||'',cover,coverUrl:cover===false?'':g.cover?.images?.at(-1)?.url||'',canMessage:g.can_message==null?null:!!g.can_message,description:g.description||'',latestPost:wall?.items?.filter(p=>!p.is_pinned).sort((a,b)=>b.date-a.date)[0]?.date??null,...(wall?{contentSafety:inspectContent(g,wall.items||[])}:{}),source:'VK API',wallUnavailable:!wall};}
