import test from 'node:test';
import assert from 'node:assert/strict';
import {quickEligible,makeQuickAction,messageMode} from '../dist/quick-send.js';
import {DEFAULT_TEMPLATE} from '../dist/core.js';

const g={id:316,name:'Студия маникюра',status:'new',collectorFeed:true,available:true,
 verifiedAt:Date.now(),wallUnavailable:false,observation:{wallCheckedAt:Date.now()}};
const text=DEFAULT_TEMPLATE;
const bridge={supportsAsync:async m=>m==='VKWebAppShowMessageBox',send:async()=>({result:true})};
function fixture(overrides={}){
 const log=[];
 const auth={connected:true,token:'fake',
  call:async(method,params)=>{
   log.push({method,params});
   if(overrides[method])return overrides[method](params);
   if(method==='account.getAppPermissions')return 4096;
   if(method==='groups.getById')return {groups:[{id:g.id,name:g.name,can_message:1,is_closed:0}]};
   if(method==='messages.send')return 811;
   throw Error('unexpected');
  }};
 const args={mode:'direct',auth,bridge,g,text,current:()=>true,random:()=>45};
 return {log,args,auth,quick:makeQuickAction()};
}
test('Permission checks never send anything and only expose modes supported by VK',async()=>{
 const {log,auth}=fixture();
 assert.equal(await messageMode(auth,bridge),'direct');
 assert.deepEqual(log.map(r=>r.method),['account.getAppPermissions']);
 const limited=fixture({'account.getAppPermissions':()=>262144}).auth;
 assert.equal(await messageMode(limited,bridge),'box');
 assert.equal(await messageMode(limited,null),'manual');
 assert.equal(await messageMode(null,{supportsAsync:async()=>{throw Error()},send(){}}),'manual');
 assert.equal(await messageMode(null,bridge),'box');
});
test('One targeted full offer, with no second click, no duplicate and no navigation',async()=>{
 const {quick,args,log}=fixture();
 const a=quick.send(args),b=quick.send(args);
 assert.equal(await a,'sent');assert.equal(await b,'locked');
 assert.equal(await quick.send(args),'locked');
 assert.deepEqual(log.map(x=>x.method),['account.getAppPermissions','groups.getById','messages.send']);
 assert.deepEqual(log[2].params,{peer_id:-316,message:text,random_id:45});
 assert.match(text,/1 500 ₽/);assert.match(text,/GRM Studio/);
});
test('Changed permission, recipient or session prevents a send',async()=>{
 for(const r of [{id:316,name:'Другая группа',can_message:1},{id:316,name:g.name,can_message:0},
  {id:316,name:g.name},{id:317,name:g.name,can_message:true},{id:316,name:g.name,can_message:true,deactivated:'deleted'}]){
  const {quick,args,log}=fixture({'groups.getById':()=>[r]});
  assert.equal(await quick.send(args),'blocked');assert.equal(log.length,2);
 }
 const {quick,args,log}=fixture({'account.getAppPermissions':()=>0});
 assert.equal(await quick.send(args),'unsupported');assert.equal(log.length,1);
 const switched=fixture({'account.getAppPermissions':()=>{switched.auth.token='other';return 4096;}});
 assert.equal(await switched.quick.send(switched.args),'unsupported');assert.equal(switched.log.length,1);
 const revoked=fixture();let active=true;
 assert.equal(await revoked.quick.send({...revoked.args,current:()=>{const v=active;active=false;return v;}}),'blocked');
 assert.equal(revoked.log.length,2);
});
test('No direct action for a demo, stale, unavailable, contacted or duplicate card',()=>{
 assert.ok(quickEligible(g));
 for(const patch of [{demo:true},{verifiedAt:Date.now()-3700000},{available:false},{status:'sent'},{handledDuplicate:true},{canMessage:false},{wallUnavailable:true},{id:-10},{observation:{}}]){
  assert.equal(quickEligible({...g,...patch}),false);
 }
});
test('Timeout and invalid responses never retry or open another transport',async()=>{
 for(const response of [()=>{throw Error('offline')},()=>0,()=>null,()=>({result:true})]){
  const {args,quick,log}=fixture({'messages.send':response});
  assert.equal(await quick.send(args),'unknown');
  assert.equal(await quick.send(args),'locked');
  assert.equal(log.length,3);assert.equal(quick.pending,false);
 }
});
test('Native VK dialog requires confirmation and never reports delivery or triggers a second operation',async()=>{
 for(const result of [false,true]){
  const {args,quick,log}=fixture();let calls=0;
  const native={...bridge,send:async(method,data)=>{
   assert.equal(method,'VKWebAppShowMessageBox');
   assert.deepEqual(data,{peer_id:-316,message:text});calls++;return {result};
  }};
  assert.equal(await quick.send({...args,bridge:native,mode:'box'}),result?'confirmed':'cancelled');
  assert.equal(calls,1);assert.equal(log.length,0);
 }
});
