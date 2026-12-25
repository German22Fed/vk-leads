import test from 'node:test';
import assert from 'node:assert/strict';
import {isLeadFitGroup} from '../dist/vk-data.js';
import {priority,resultsByTrade,offerFlags,inspectBusinessPosts} from '../dist/lead-priority.js';
import {filterGroups} from '../dist/core.js';
import {brandChecks} from '../server/continuous.mjs';
const now=Date.UTC(2026,11,25,12),minute=60000;
const prefs={view:'discover',dateBasis:'appeared',sort:'score',period:'1h',businessOnly:true,startingOnly:true,needsDesign:true,onlyNew:true,groupNames:true};
const lead=(id,name,age=10,extra={})=>({
 id,name,available:true,avatar:false,cover:false,members:1,posts:0,description:'',
 status:'new',verifiedAt:now-3*minute,wallUnavailable:false,freshnessCheckedVersion:1,contentSafety:{version:2,blocked:false},
 observation:{appearance:{kind:'candidate',from:now-(age+3)*minute,to:now-age*minute},verdict:'candidate_today'},...extra
});
test('Specific local businesses qualify even before artwork and their first post',()=>{
 for(const name of ['Мастер на час','Электроэпиляция Сыктывкар | Оксана','Демонтаж Миасс 24/7','Подбор и сборка ПК','Школьная форма','Зоопсихолог','Слаботочка Владивосток','Фотосветильники по вашим снимкам']){
   const g=lead(12,name);
   assert.ok(isLeadFitGroup(g),name);
   assert.ok(priority(g,now).business,name);
   assert.equal(priority(g,now).focus,false,name);
 }
});
test('Trade terms do not turn school chats, editorial pages and recruitment into sellers',()=>{
 for(const name of ['Школа 962 Москва','Секреты психологов','Фишки владельцев автошкол','Как живут владельцы кондитерских','Истории мастеров по ламинированию ресниц','Фаберлик']){
   const g=lead(7,name,10,{description:'Запись в сообщения. Цена от 1000 руб.'});
   assert.equal(isLeadFitGroup(g),false,name);
   assert.equal(priority(g,now).business,false,name);
 }
});
test('Booking and orders have negative guards and require evidence for high priority',()=>{
 assert.equal(offerFlags('Запись временно закрыта. Свободных мест нет.').booking,false);
 assert.equal(offerFlags('Пока не принимаю заказы на торты.').orders,false);
 const g=lead(30,'Линия света',20,{posts:1,category:'Other Services'});
 const post={owner_id:-30,from_id:-30,date:now/1000-60,text:'Выполняем заказы. Прайс от 500 ₽. Для заказа пишите в сообщения.'};
 for(const entry of [{...post,from_id:30},{...post,copy_history:[{}]},{...post,date:now/1000-90000},post]){
  g.businessPosts=inspectBusinessPosts(g.id,[entry],now);
  assert.equal(priority(g,now).focus,entry===post);
 }
 assert.equal(priority({...g,canMessage:false},now).business,false);
});
test('Ranking preserves the hour boundary, deduplication and contact history',()=>{
 const rows=[lead(1,'Мастер на час'),lead(2,'Маникюр Челябинск',40,{description:'Открыта запись. Прайс 900 ₽',posts:1,latestPost:now/1000-60}),
 lead(3,'Мастер на час',14),lead(4,'Мебель на заказ',120),lead(5,'Парикмахерская',20,{status:'sent'}),
 lead(6,'Электрик',20,{avatar:true,cover:true}),lead(7,'Муж на час',59),lead(8,'Мой личный блог')];
 const ids=period=>filterGroups(rows,{...prefs,period},now).map(g=>g.id);
 assert.deepEqual(ids('1h'),[2,1]);
 assert.deepEqual(ids('1-3h'),[4]);
});
test('Limited brand review reserves space for incomplete profiles and prioritizes commercial descriptions',()=>{
 const records=Array.from({length:26},(_,i)=>{
  const group=lead(i+10,'Lumina '+i,15,{category:'Beauty and Health',description:i===25?'График работы с 10 до 18':''});
  return {group,available:true,appearance:group.observation.appearance};
 });
 const found=brandChecks(records,now,96,24);
 assert.equal(found.length,24);
 assert.equal(found[0].group.id,35);
});
test('Outcomes by trade count reported sends and replies, never opens',()=>{
 const groups=['opened','sent','replied','client','hidden'].map((status,i)=>lead(i+1,'Маникюр',10,{status}));
 assert.deepEqual(resultsByTrade(groups),[{trade:'Красота',sent:3,replied:2,clients:1}]);
});
