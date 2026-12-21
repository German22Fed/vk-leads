import test from 'node:test';
import assert from 'node:assert/strict';
import {recorder} from '../dist/team-recorder.js';
import {syncEngine} from '../dist/team-sync.js';
function setup(user=9){
 const store=new Map(),storage=new Map();let now=Date.now();
 const win={location:{search:'?vk_app_id=54829568&vk_ts='+Math.floor(now/1000)+'&sign=test&vk_user_id='+user},navigator:{userAgent:'Android'},localStorage:{getItem:k=>store.get(k)||null,setItem:(k,v)=>store.set(k,v),removeItem:k=>store.delete(k),get length(){return store.size},key:i=>[...store.keys()][i]}};
 const clock=()=>now,log=recorder(win,clock);
 let offline=false;
 const sync=syncEngine(log,async(k,v)=>{if(offline)throw Error();storage.set(k,v);},()=>{},clock);
 return {log,sync,storage,advance:t=>now+=t,network:b=>offline=!b};
}
test('Closed storage writes only with explicit employee opt in and retries unsaved batches',async()=>{
 const {log,sync,storage,advance,network}=setup();
 log.visit();log.record('manual',44);advance(2000);await sync.flush();
 assert.equal(storage.size,0);
 sync.toggle(true);network(false);await sync.flush();sync.stop();
 assert.equal(storage.size,0);assert.equal(log.get('outbox'),null);
 network(true);await sync.flush();
 assert.equal(storage.size,1);assert.equal(log.get('outbox').first,log.events()[0].eid);
 assert.equal(log.get('outbox').last,log.events()[0].eid);
 const first=[...storage.values()][0];assert.ok(first.length<3851);assert(!first.includes('vk_user_id'));
 sync.toggle(false);log.record('manual',66);await sync.flush();assert.equal([...storage.values()][0],first);
});
test('Owner proof is separate. Batches capped and reconnect reuses slots',async()=>{
 const {log,sync,storage}=setup(577137197);
 log.visit();sync.toggle(true);
 for(let i=1;i<=21;i++)log.record('draft',i);
 await sync.flush();sync.stop();
 assert.equal(storage.size,3);assert.ok(storage.has('vl59_owner'));
 sync.reconnect();await sync.flush();sync.stop();assert.equal(storage.size,3);
 assert.equal(log.get('outbox').last,log.events().at(-1).eid);
});
