import test from 'node:test';
import assert from 'node:assert/strict';
import {localReport,DAY,dayStart,deviceLabel} from '../dist/team-stats.js';
import {recorder,launchParams} from '../dist/team-recorder.js';
test('Visits count sessions in MSK and separate local VK profiles',async()=>{
 const data=new Map(),localStorage={get length(){return data.size},key:i=>[...data.keys()][i],removeItem:k=>data.delete(k),getItem:k=>data.get(k)||null,setItem:(k,v)=>data.set(k,v)};
 let now=Date.parse('2026-01-01T20:59:59Z');
 const win={localStorage,navigator:{userAgent:'iPhone'},location:{search:'?vk_app_id=54829568&vk_user_id=15&vk_platform=mobile_iphone&sign=sample&vk_ts='+now/1000+'&access_token=ignored'}};
 const a=recorder(win,()=>now);
 a.visit();a.visit();now+=1000;a.visit();now+=1800000;a.visit();
 a.record('draft',22);a.record('manual',22);a.record('manual',22);
 assert.equal(a.events().filter(e=>e.kind==='visit').length,3);
 assert.equal(localReport(a.events(),1,now).totals.sent,1);
 assert.equal(launchParams(win.location).has('access_token'),false);
 const f=await a.exportFile();assert.deepEqual(Object.keys(JSON.parse(await f.text())),['version','wrapped','iv','cipher']);
 win.location.search=win.location.search.replace('id=15','id=91');
 assert.equal(recorder(win,()=>now).events().length,0);
 a.clear();assert.equal(a.events().length,0);
 assert.equal(deviceLabel('Macintosh','mobile_ipad',5),'iPad · VK');
});
test('Unique recipients, API vs manual, clicks, yesterday, account scoped corrections',()=>{
 const now=Date.now(),from=dayStart(now);
 const rows=['manual','manual','reset','draft','api','replied','client'].map((kind,i)=>({kind,person:i===2?2:1,at:from,gid:i===3?5:1}));
 rows.push({kind:'visit',at:from-1,gid:0});
 const t=localReport(rows,1,now).totals;
 assert.deepEqual([t.sent,t.api,t.manual,t.drafts,t.replied,t.clients,t.visits],[1,1,1,1,1,1,0]);
 assert.equal(localReport(rows,-1,now).totals.visits,1);
 assert.equal(localReport(rows,30,now+31*DAY).totals.sent,0);
 assert.equal(localReport([{kind:'draft',gid:98,at:now}],1,now).totals.sent,0);
});
test('Blocked local storage keeps session data in memory only',()=>{
 const a=recorder({get localStorage(){throw Error()},navigator:{userAgent:'Android'},location:{}});
 a.visit();a.record('draft',23);assert.equal(a.events().length,2);assert.equal(a.durable,false);assert.equal(a.signed,false);
 a.clear();assert.equal(a.events().length,0);
});
