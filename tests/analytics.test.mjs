import test from 'node:test';
import assert from 'node:assert/strict';
import {report,activity,pct,nicheOf} from '../dist/analytics.js';
import {selectHistory} from '../dist/contact-history.js';
const now=Date.UTC(2026,11,26,21,5),day=86400000,start=now-300000;
const contacts=['client','declined','replied','interested','sent','hidden'].map((status,i)=>({status,id:i+1,name:'Маникюр',at:now-i*1000}));
test('one recipient per contact, nested response and order metrics match history',()=>{
 const book=Object.fromEntries(contacts.map(x=>[x.id,x]));
 const {totals,byNiche}=report([...contacts,...contacts,{id:20,status:'opened',at:now},{...contacts[0],demo:true,id:99}],7,now);
 assert.deepEqual(totals,{total:6,answers:4,interest:2,clients:1,declined:1,pending:1,hidden:1});
 assert.equal(byNiche.length,1);
 for(const [stage,key] of Object.entries({answers:'answers',engaged:'interest',client:'clients',declined:'declined',sent:'pending'}))
  assert.equal(selectHistory(book,'',7,stage,now).length,totals[key]);
});
test('Moscow midnight boundaries, missing dates and future marks',()=>{
 const rows=[start,start-1,start-6*day,start-6*day-1,0,now+1].map((at,i)=>({...contacts[0],at,id:i+1}));
 assert.equal(report(rows,1,now).totals.total,1);
 const week=report(rows,7,now);
 assert.equal(week.totals.total,3);
 assert.equal(week.daily.length,7);
 assert.equal(week.daily[0][1].clients,1);
 assert.equal(week.daily[6][1].total,1);
 const full=report(rows,0,now);
 assert.equal(full.totals.total,5);
 assert.equal(full.unknown,1);
 assert.equal(full.daily.reduce((sum,[,t])=>sum+t.total,0),4);
});
test('orders are credited to the first-contact niche and date',()=>{
 const x={...contacts[0],at:now-day,niche:'Цветы и букеты'};
 assert.equal(nicheOf(x),x.niche);
 assert.equal(report([x],1,now).totals.clients,0);
 assert.equal(report([x,...contacts.slice(1)],7,now).byNiche[0].name,x.niche);
});
test('usage and drafts are separate from contact results',()=>{
 const a=activity(['visit','search','draft','draft','api','manual','client','visit'].map((kind,i)=>({kind,at:i===7?start-1:start})),1,now);
 assert.deepEqual(a,{visit:1,search:1,draft:2});
 assert.equal(report([],7,now).totals.total,0);
 assert.equal(pct(0,0),'—');
 assert.match(pct(1,4),/25/);
});