import test from 'node:test';
import assert from 'node:assert/strict';
import {rescanFrontier,qualificationQueue,brandChecks} from '../server/continuous.mjs';
import {isLeadFitGroup} from '../dist/vk-data.js';
import {validateFeed} from '../dist/hosted-feed.js';
import {filterGroups} from '../dist/core.js';

const now=Date.UTC(2026,11,19,10),min=60000;
const probe=()=>({lastUnavailableAt:now-min,lastUnavailableFrom:now-min-400,checks:1,everUsable:false,response:'placeholder'});
const state=()=>({frontierWatch:{highest:100,floorId:100,cycleFloor:80,probes:{101:probe(),102:probe()}},records:{}});
const row={id:101,name:'Moonlu | Подушки и бельё',members_count:3,has_photo:1,cover:{enabled:0}};
const control={id:1,name:'Контроль'};
test('Second look detects a new business during the same sweep with its previous interval intact',async()=>{
 const s=state();
 const r=await rescanFrontier(s,async(_,params)=>{
   assert.equal(params.group_ids,'1,101,102');return {groups:[control,row,{id:102,name:'delete'}]};
 },()=>now);
 assert.deepEqual(r,{checked:2,transitions:1,interrupted:false});
 const a=s.records[101].appearance;
 assert.equal(a.from,now-min-400);assert.equal(a.to,now);assert.equal(a.lowerId,100);
 assert.equal(a.kind,'frontier_candidate');assert.equal(s.frontierWatch.highest,101);
 assert.equal(s.records[102],undefined);
 assert.equal(s.frontierWatch.probes[102].lastUnavailableAt,now);
});
test('Second look skips unprobed, recent and disqualified IDs and requires the control row',async()=>{
 const s=state(),before=structuredClone(s);
 assert.ok((await rescanFrontier(s,async()=>[row],()=>now)).interrupted);
 assert.deepEqual(s,before);
 assert.ok((await rescanFrontier(s,async()=>{throw Error('offline')},()=>now)).interrupted);
 assert.deepEqual(s,before);
 s.frontierWatch.probes[101].disqualified=true;
 s.frontierWatch.probes[102].lastUnavailableAt=now-300;
 let calls=0;
 const r=await rescanFrontier(s,async()=>{calls++},()=>now);
 assert.equal(r.checked,0);assert.equal(calls,0);
});
test('Provisional names receive fresh slots in both hourly buckets without starving older renames',()=>{
 const make=(id,age,delay)=>({id,group:{id,name:'Листочек',verifiedAt:now-delay*min},appearance:{kind:'frontier_candidate',from:now-age*min,to:now-(age-1)*min}});
 const list=[make(1,20,6),make(2,80,11),make(3,60,2),make(4,160,6),...Array.from({length:20},(_,i)=>make(5+i,300,120))];
 const ordered=qualificationQueue(list,now,5).map(x=>x.id);
 assert.deepEqual(ordered,[1,2,5,6,7]);
});
test('Business categories are only a reason to check a brand, never a sufficient reason to publish',()=>{
 const brand={id:10,name:'Листочек',category:'Home and Garden',members:1,cover:false,avatar:false,description:'Авторские проекты для вашего дома и любимого сада'};
 assert.equal(isLeadFitGroup(brand),false);
 const r={group:brand,available:true,appearance:{kind:'frontier_candidate',from:now-50*min,to:now-48*min},brandCheckedAt:now-16*min};
 assert.equal(brandChecks([r],now).length,1);r.brandCheckedAt=now-14*min;
 assert.equal(brandChecks([r],now).length,0);
});
test('Business intent in profiles and niche names survives without matching unrelated diaries or resellers',()=>{
 for(const [name,description] of [
  ['Точка обзора','Автошкола «Точка обзора». Помогаем сдать экзамен.'],
  ['РемПрофи','Ремонт ходовой. Замена технических жидкостей. Ремонт моторов.'],
  ['Мягкая радость','Игрушки ручной работы из пряжи. Свяжу на ваше желание.'],
  ['Familia Real Estate','Агентство недвижимости в Анталии.'],
  ['Дед Мороз и Снегурочка в Мурино',''],['Подушки и бельё | Студия Luna',''],
  ['МатГид | Математика | ЕГЭ ОГЭ','']
 ])assert.ok(isLeadFitGroup({id:42,name,description}),name);
 for(const [name,description] of [['Саша','Ищу мастера. Нужен ремонт ходовой и замена масла.'],['Продать товар 123456','Изделия ручной работы. Сумки'],['Анна','Мой блог. Игрушки ручной работы своими руками для себя'],['Мама','Автошкола в Омске'],['Путь','Мысли про ремонт ходовой'],['Милана','Как сдать ЕГЭ без репетитора']])assert.equal(isLeadFitGroup({id:42,name,description}),false,name);
});
test('Real businesses behind short names qualify while fan pages, bets and requests do not',()=>{
 const fit=(name,description)=>isLeadFitGroup({id:53,name,description});
 assert.ok(fit('Лида, подшей!','Меня зовут Лида. У меня маленькое ателье между аптекой и булочной.'));
 assert.ok(fit('Медный Капер','Специалист по кофейному оборудованию. Диагностика кофемашин и обслуживание.'));
 assert.ok(fit('Alkii','Alkii - собственное производство женской одежды.'));
 assert.ok(fit('Янтарь','Профессиональная ароматизация коммерческих пространств.'));
 assert.equal(fit('Даша','Ищу собственное производство женской одежды для сотрудничества'),false);
 assert.equal(fit('TLTBets','Сообщество не принимает ставки и не рекламирует азартные игры'),false);
 assert.equal(fit('Никита и создатель пиццерии Фредди','Я создатель пиццерия Фредди'),false);
 assert.equal(fit('хоррор арты обучение (покет пеинт)',''),false);
});
