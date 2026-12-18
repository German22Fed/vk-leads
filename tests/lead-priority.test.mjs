import test from 'node:test';
import assert from 'node:assert/strict';
import {priority,shortIntro,inspectBusinessPosts,responseStats,offerFlags} from '../dist/lead-priority.js';
import {filterGroups,normalizeGroup} from '../dist/core.js';
import {isLeadFitGroup,possibleBrand} from '../dist/vk-data.js';
import {brandChecks,selectRechecks,eligible} from '../server/continuous.mjs';
import {Collector} from '../dist/collector-engine.js';
import {mergeHostedSnapshot} from '../dist/feed-performance.js';
const now=Date.UTC(2026,11,18,17),hour=3600000;
const opts={sort:'score',view:'discover',period:'1h',dateBasis:'appeared',needsDesign:true};
function lead(id,extra={}){
 return {id,status:'new',name:'Маникюр '+id,description:'Открыта запись на маникюр. Прайс и адрес в сообщениях.',posts:1,avatar:true,cover:false,canMessage:null,
  available:true,members:1,latestPost:(now-10000)/1000,verifiedAt:now,observation:{appearance:{kind:'candidate',from:now-1200000,to:now-900000},verdict:'candidate_today'},...extra};
}
const blank=lead(1,{avatar:false,description:'',posts:0,latestPost:null});
const active=lead(2);
const asRecord=g=>({id:g.id,group:g,appearance:g.observation.appearance,available:true});
test('Blank groups stay visible but always below active projects. Known closed dialogs cannot be priorities',()=>{
 const closed=lead(3,{canMessage:false});
 assert.deepEqual(filterGroups([blank,closed,active],opts,now).map(g=>g.id),[2,1,3]);
 assert.deepEqual(filterGroups([closed,blank,active],{...opts,focusOnly:true},now),[active]);
 assert.ok(priority(blank,now).value<20);
 assert.equal(normalizeGroup({can_message:null}).canMessage,null);
 assert.equal(priority(lead(20,{cover:true}),now).focus,false);
});
test('Recent availability wins ties. Older evidence, handled leads and cross-boundary observations never leak',()=>{
 const early=lead(4,{observation:{...active.observation,appearance:{...active.observation.appearance,to:now-5000}}});
 const late=lead(8,{observation:{...active.observation,appearance:{...active.observation.appearance,from:now-hour-10}}});
 const older=lead(9,{oldestOwnedPhotoAt:now-2*hour});
 assert.deepEqual(filterGroups([active,early,late,older,lead(7,{status:'interested'})],{...opts,focusOnly:true},now),[early,active]);
 assert.equal(filterGroups([late],{...opts,period:'1-3h',focusOnly:true},now).length,0);
 assert.equal(filterGroups([late],{...opts,period:'today',focusOnly:true},now).length,1);
 const broad=lead(12,{observation:{...late.observation,appearance:{...late.observation.appearance,from:now-2*hour}}});
 assert.equal(priority(broad,now).focus,false);
});
test('Explicit requests, service lists and new product niches are distinguished from generic titles',()=>{
 for(const text of ['Вы заберёте себе свободное время','Запись на стене','Запись в группе'])assert.equal(offerFlags(text).booking,false);
 assert.equal(offerFlags('Запись в личные сообщения').booking,true);
 assert.equal(offerFlags('Ищем дизайнера для оформления сообщества').request,true);
 assert.equal(offerFlags('Уже нашли. Не нужен дизайнер для оформления сообщества').request,false);
 assert.equal(offerFlags('Вам нужен дизайнер для оформления сообщества?').request,false);
 assert.equal(offerFlags('- Замена термопасты\n- Установка программ').services,true);
 for(const name of ['Прикорневой объём','Пескоструйная обработка','Фуршет Нижний','Конные прогулки','Выпечка и точка','Бюро переводов'])assert.ok(isLeadFitGroup({id:42,name}),name);
 for(const name of ['Находки для мастеров маникюра','Начальная школа','Конверсия-плюс | сайты и интернет-реклама'])assert.equal(isLeadFitGroup({id:42,name}),false);
 assert.equal(filterGroups([active],{...opts,query:'прайс'},now).length,1);
});
test('Category only qualifies for exploration. Only original recent offer evidence promotes that brand',async()=>{
 const brand=lead(15,{name:'Lolla',category:'Beauty and Health',description:'',posts:0,latestPost:null});
 const rec=asRecord(brand),other=asRecord(lead(16,{name:'Lolla',category:'Beauty and Health',description:'',cover:true}));
 assert.ok(possibleBrand(brand));assert.equal(isLeadFitGroup(brand),false);
 assert.deepEqual(brandChecks({15:rec,16:other},now),[rec]);
 const post={owner_id:-15,from_id:-15,text:'Открыта запись. Цена от 850 ₽. Для записи пишите в сообщения.',date:now/1000-60};
 for(const edit of [{from_id:5},{copy_history:[{}]},{owner_id:-2},{date:now/1000+60},{date:now/1000-90000}]){
  const flags=inspectBusinessPosts(15,[{...post,...edit}],now);
  assert.equal(flags.booking,false);assert.equal(flags.latest,null);
 }
 const collector=new Collector({api:async()=>({count:1,items:[post]}),clock:()=>now});
 await collector.inspectWall(rec);
 assert.equal(eligible(rec,now),true);
 assert.ok(priority(rec.group,now).focus);
 assert.ok(!JSON.stringify(rec.group).includes('850'));
 assert.equal(isLeadFitGroup({...rec.group,name:'Мама'}),false);
 assert.equal(isLeadFitGroup({...rec.group,contentSafety:{version:2,blocked:true}}),false);
 assert.equal(isLeadFitGroup({...rec.group,is_closed:1}),false);
});
test('Recheck just-launched empty pages earlier without resetting their arrival time',()=>{
 const r=asRecord({...blank,wallUnavailable:false,freshnessCheckedVersion:1,contentSafety:{version:2,blocked:false}});
 r.wallCheckedAt=now-13*60000;
 assert.equal(selectRechecks({1:r},now).length,1);
 r.group.posts=2;
 assert.equal(selectRechecks({1:r},now).length,0);
});
test('Manual results stay attached to the original priority, exclude opened chats, and never leak back to discovery',()=>{
 const rows=mergeHostedSnapshot([{...active,status:'interested',contactTier:'focus',statusUpdatedAt:now}],[{...active,cover:true}],{},now);
 assert.equal(rows[0].contactTier,'focus');
 const stats=responseStats([...rows,{status:'opened',contactTier:'other'},{status:'sent',contactTier:'other'},{status:'replied'},{status:'client',contactTier:'focus'}]);
 assert.deepEqual(stats.focus,{sent:2,answers:2,interest:2,clients:1});
 assert.deepEqual(stats.other,{sent:1,answers:0,interest:0,clients:0});
 assert.equal(filterGroups(rows,{...opts,needsDesign:false},now).length,0);
});
test('A short introduction keeps the price and offers a relevant improvement',()=>{
 const text=shortIntro(active);
 assert.match(text,/1 500 ₽/);assert.match(text,/Маникюр 2/);assert.match(text,/обложки/);assert.match(text,/как записаться/);
});
