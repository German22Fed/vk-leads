import test from 'node:test';
import assert from 'node:assert/strict';
import {note,recover,selectHistory} from '../dist/contact-history.js';
import {learnSegments,clientSignals} from '../dist/client-model.js';
import {learnNiches,personalize} from '../dist/personal-fit.js';
import {rememberProgress} from '../dist/feed-performance.js';
const now=Date.UTC(2026,11,26,21,5),day=86400000;
const business={id:123,name:'Маникюр Казань',status:'sent',statusUpdatedAt:now-day,description:'Открыта запись. Для записи пишите в сообщения. Прайс 990 ₽',cover:false,avatar:false};
test('draft, open and save do not count as messages; only one row for repeated confirmations',()=>{
 const events=['draft','opened','saved','api','manual','client'].map((kind,i)=>({kind,at:now-50+i,gid:123}));
 const a=recover(events.slice(0,3),[business],{},false);
 assert.deepEqual(a,{});
 const b=recover(events,[business],{},false);
 assert.deepEqual(Object.values(b),[{id:123,name:business.name,at:now-47,status:'client',source:'api'}]);
 assert.equal(JSON.stringify(b).includes('Прайс'),false);
 note(b,123,'reset',now);
 note(b,123,'hidden',now);
 note(b,12,'api',now,{demo:true});
 assert.deepEqual(b,{});
});
test('does not import unscoped contacts for a VK launch, only local records on desktop',()=>{
 const progress=rememberProgress({},[business]);
 assert.deepEqual(recover([],[business],progress,false),{});
 const a=recover([],[business],progress,true);
 assert.equal(a[123].source,'archive');
 assert.equal(a[123].at,now-day);
 note(a,123,'declined',now,business);
 assert.equal(a[123].status,'declined');
 assert.equal(a[123].at,now-day);
});
test('MSK boundaries, search, outcomes and intentionally unknown date',()=>{
 const a={};
 note(a,1,'api',now-301000);
 note(a,2,'manual',now-300000,business);
 note(a,3,'replied',0);
 assert.deepEqual(selectHistory(a,'',1,'',now).map(x=>x.id),[2]);
 assert.equal(selectHistory(a,'МАНИ',7,'sent',now).length,1);
 assert.equal(selectHistory(a,'https://vk.ru/club2')[0].name,business.name);
 assert.equal(selectHistory(a,'',0,'replied',now)[0].id,3);
});
test('first-contact segment survives redesign and no rejection improves niche priority',()=>{
 const progress={},g={...business,declined:true,status:'replied'};
 rememberProgress(progress,[g]);
 const segment=progress[123].segment;
 assert.equal(segment,'booking:both');
 rememberProgress(progress,[{...g,avatar:true,cover:true}]);
 assert.equal(progress[123].segment,segment);
 const model=learnNiches({1:progress[123],2:progress[123],3:progress[123]},now);
 assert.equal(model.stats[0].declined,3);
 assert.equal(model.leaders.length,0);
});
test('similar profiles need five outcomes and exclude recent unanswered offers',()=>{
 const p={};for(let id=1;id<=5;id++)p[id]={status:'client',segment:'booking:cover'};
 p[5]={...p[5],status:'sent',contactAt:now-1000};
 assert.equal(learnSegments(p,now).get('booking:cover').adjust,0);
 assert.ok(learnSegments(p,now+day).get('booking:cover').adjust>0);
 for(const x of Object.values(p)){x.declined=true;x.status='replied';}
 assert.ok(learnSegments(p,now).get('booking:cover').adjust<0);
});
test('confirmed messaging outranks unknown within a tier, no lead discarded or injected',()=>{
 const g={...business,status:'new'},other={...g,id:456,canMessage:true};
 const rows=personalize([g,other],learnNiches({},now),now).rows;
 assert.deepEqual(rows,[other,g]);
 assert.equal(clientSignals({...g,description:'Принимаю заказы на эдиты'},now).competitor,true);
});