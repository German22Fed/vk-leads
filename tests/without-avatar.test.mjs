import test from 'node:test';
import assert from 'node:assert/strict';
import {filterGroups,normalizeGroup,hourlyOptions} from '../dist/core.js';
import {isLeadFitGroup} from '../dist/vk-data.js';
import {brandChecks,refreshArtwork,eligible} from '../server/continuous.mjs';
import {mergeHostedSnapshot} from '../dist/feed-performance.js';
const now=Date.UTC(2026,11,19,12),minute=60000;
const prefs={view:'discover',dateBasis:'appeared',sort:'launch',period:'1h',startingOnly:true,needsDesign:true,onlyNew:true,groupNames:true};
const lead=(id,age,extra={})=>({
 id,name:'Студия маникюра '+id,available:true,avatar:false,cover:false,members:1,posts:0,description:'',
 status:'new',verifiedAt:now-3*minute,wallUnavailable:false,freshnessCheckedVersion:1,contentSafety:{version:2,blocked:false},
 observation:{appearance:{kind:'candidate',from:now-(age+3)*minute,to:now-age*minute},verdict:'candidate_today'},...extra
});
const asRec=g=>({id:g.id,group:g,appearance:g.observation.appearance,available:true,wallCheckedAt:g.verifiedAt});
const ids=(rows,opts={})=>filterGroups(rows,{...prefs,...opts},now).map(g=>g.id);
test('The VK flag wins over a placeholder image. Missing flags are unknown',()=>{
 for(const value of [false,0,'0',true,1,'1',undefined,null,'unknown']){
   const g=normalizeGroup({has_photo:value,photo_200:'image',cover:{enabled:value,images:[{url:'cover'}]}});
   const expected=[false,0,'0'].includes(value)?false:[true,1,'1'].includes(value)?true:null;
   assert.equal(g.avatar,expected);assert.equal(g.cover,expected);
   if(expected===false){assert.equal(g.photo,'');assert.equal(g.coverUrl,'');}
 }
});
test('Launch sort promotes even zero-post businesses, leaves conventional priorities and closed chats separate',()=>{
 const active=lead(7,8,{avatar:true,posts:1,description:'Открыта запись на маникюр. Для записи пишите в сообщения.',latestPost:now/1000-60});
 const items=[active,lead(9,4,{cover:true}),lead(8,12),lead(10,6),lead(11,2,{canMessage:false})];
 assert.deepEqual(ids(items),[10,8,9,7,11]);
 assert.equal(ids(items,{sort:'score'})[0],7);
 assert.deepEqual(ids(items,{focusOnly:true}),[7]);
 assert.deepEqual(ids(items,{sort:'new'}),[11,9,10,7,8]);
 assert.deepEqual(ids(items,{noAvatar:true}),[10,8,9,11]);
});
test('Strict no-avatar filter uses original bounds, safety, history and deduplication',()=>{
 const items=[lead(2,5),lead(3,10,{name:'Студия маникюра 2'}),lead(4,70),lead(5,59),lead(6,10,{avatar:null}),
 lead(7,23,{status:'sent'}),lead(8,12,{available:false}),lead(9,8,{oldestOwnedPhotoAt:now-86400000}),lead(10,6,{name:'Эротика'}),
 lead(11,25,{avatar:true}),lead(12,1,{seen:true}),lead(13,1,{handledDuplicate:true}),lead(14,195)];
 assert.deepEqual(ids(items,{noAvatar:true}),[2]);
 assert.deepEqual(ids(items,{noAvatar:true,period:'1-3h'}),[4]);
 assert.deepEqual(ids(items,{noAvatar:true,period:'today'}),[2,5,4,14]);
 assert.equal(hourlyOptions(items,{...prefs,noAvatar:true},now).choices.find(a=>a.key==='noAvatar').extra,2);
});
test('A brand without artwork can enter the bounded wall queue but category alone cannot publish it',()=>{
 const rows=Array.from({length:18},(_,i)=>asRec(lead(20+i,12,{name:'Lumina '+i,category:'Beauty and Health'})));
 assert.equal(brandChecks(rows,now).length,12);
 assert.ok(!eligible(rows[0],now));
 assert.equal(brandChecks([asRec(lead(100,185,{name:'Lumina',category:'Beauty and Health'}))],now).length,0);
 rows[0].group.businessPosts={version:2,latest:now-minute,booking:true,price:true};
 assert.ok(eligible(rows[0],now));
});
test('No photo or description needed for specific services. School groups and hobby chatter are excluded',()=>{
 for(const name of ['Барбершоп «ГАНДЗ»','Кафе-пекарня Бонифаций','Ириски ручной работы','Комнатные и садовые растения','Ресницы Ижевск','Мебель на заказ'])assert.ok(isLeadFitGroup(lead(2,7,{name})),name);
 for(const name of ['Болталка семейная нутрициология','1В класс Майская школа','Школа № 42','Мама','Советская кухня | Рецепты СССР'])assert.ok(!isLeadFitGroup(lead(2,7,{name})),name);
});
const control={id:1,name:'Контроль'};
test('Artwork refresh is batched and a real photo removes a lead from the filter without resetting time or progress',async()=>{
 const rows=[asRec(lead(2,8)),asRec(lead(3,91)),asRec(lead(4,190)),asRec(lead(5,6,{avatar:true,cover:true}))];
 const prior=structuredClone(rows[0].group),api=async(m,p)=>{
   assert.equal(m,'groups.getById');assert.equal(p.group_ids,'1,2,3');
   return {groups:[control,{id:2,name:rows[0].group.name,has_photo:1,photo_200:'new.jpg',cover:{enabled:0}},{id:3,name:'delete'}]};
 };
 const stats=await refreshArtwork(rows,api,()=>now);
 assert.deepEqual(stats,{checked:1,changed:1,unavailable:1,interrupted:false});
 assert.ok(!rows[1].available);
 const [updated]=mergeHostedSnapshot([{...prior,saved:true}],[rows[0].group],{},now);
 assert.deepEqual(updated.observation,prior.observation);
 assert.equal(updated.verifiedAt,prior.verifiedAt);assert.equal(updated.photo,'new.jpg');
 assert.ok(updated.saved);assert.deepEqual(ids([updated],{noAvatar:true}),[]);
 assert.deepEqual(ids([updated]),[2]);
});
test('Artwork network failure does not invalidate a previously verified snapshot or create new appearances',async()=>{
 for(const api of [async()=>{throw Error('offline');},async()=>({groups:[]})]){
  const rec=asRec(lead(9,9)),before=structuredClone(rec);
  assert.ok((await refreshArtwork([rec],api,()=>now)).interrupted);
  assert.deepEqual(rec,before);
 }
});
