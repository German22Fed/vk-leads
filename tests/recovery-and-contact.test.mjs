import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
import {createFeedLoader,validateFeed} from '../dist/hosted-feed.js';
import {LIVE_FEED_URL,CONTENTS_URL,hostedCheckpoint,fetchCheckpoint} from '../dist/feed-transport.js';
import {DEFAULT_TEMPLATE,dialogUrl,messageFor} from '../dist/core.js';
import {isLeadFitGroup} from '../dist/vk-data.js';
import {publishPagesBackup} from '../server/continue-collector.mjs';
const now=Date.now();
const pinned=LIVE_FEED_URL.replace('/main/','/'+'c'.repeat(40)+'/');
const pages='https://example.org/community-feed.json';
const group={id:51,name:'Мебель на заказ',status:'new',collectorFeed:true,available:true,members:2,verifiedAt:now,wallUnavailable:false,
 observation:{verdict:'candidate_today',appearance:{kind:'candidate',from:now-600000,to:now-400000},wallCheckedAt:now,wallError:null}};
const feed={version:1,status:'ok',updatedAt:now,groups:[group]};
const response=value=>({ok:true,json:async()=>value});
const resolveLive=async()=>pinned;
const request=fetchImpl=>hostedCheckpoint({resolveLive,pages:[pages],clock:()=>now,fetchImpl,validate:validateFeed,timeoutMs:1000,hedgeMs:5});
test('Interrupted JSON download remains a timeout, not a bad collector file',async()=>{
 await assert.rejects(fetchCheckpoint({url:pages,fetchImpl:async()=>({ok:true,json:()=>new Promise(()=>{})}),timeoutMs:12,now,validate:validateFeed}),{name:'TimeoutError'});
 await assert.rejects(fetchCheckpoint({url:pages,fetchImpl:async()=>({ok:true,json:async()=>{throw new DOMException('timeout','TimeoutError')}}),timeoutMs:1000,now,validate:validateFeed}),{name:'TimeoutError'});
});
test('An unavailable pinned commit and malformed main response are recovered through the contents API',async()=>{
 const log=[];
 const result=await request(async(url,config)=>{
   log.push(url.href);
   if(url.href.startsWith(CONTENTS_URL)){
     assert.equal(config.headers.Accept,'application/vnd.github.raw+json');return response(feed);
   }
   if(url.href.includes('/main/'))return {ok:true,json:async()=>{throw new SyntaxError('end of JSON')}};
   throw Error('offline');
 });
 assert.equal(result.feedSource,CONTENTS_URL);assert.equal(log.length,3);
});
test('Same-origin backup survives HTML errors, malformed data and unavailable API',async()=>{
 const got=await request(async url=>{
   if(url.hostname==='example.org')return response(feed);
   if(url.href.startsWith(CONTENTS_URL))return {ok:false,status:403};
   if(url.href.includes('/main/'))return response({...feed,groups:[null,{}]});
   return {ok:true,headers:{get:()=> 'text/html'}};
 });
 assert.equal(got.feedSource,pages);assert.equal(got.groups.length,1);
});
test('A partial body cannot hold a healthy fallback hostage, and is cancelled after recovery',async()=>{
 let slow;
 const got=await request(async(url,{signal})=>{
   if(url.href===pinned){slow=signal;return {ok:true,json:()=>new Promise(()=>{})};}
   return response(feed);
 });
 assert.equal(got.feedSource,LIVE_FEED_URL);assert.equal(slow.aborted,true);
});
test('A valid pinned result is returned without requesting Pages or a redundant API copy',async()=>{
 let calls=0;
 const got=await request(async()=>{calls++;return response(feed)});
 assert.equal(calls,1);assert.equal(got.feedSource,pinned);
});
test('Recovery keeps fresh cards after restart, rolls forward, and expires old data',async()=>{
 const views=[];let current=now+5000,online=false;
 let cacheValue=feed;
 const load=createFeedLoader({clock:()=>current,url:pages,onState:()=>{},onData:d=>{views.push(d);return d.groups.length;},
  cache:async v=>{if(v)cacheValue=v;return cacheValue;},
  fetchImpl:async()=>{if(!online)throw TypeError('network');return response({...feed,updatedAt:current});}});
 assert.equal((await load()).kind,'warning');assert.equal(views.at(-1).groups.length,1);
 online=true;assert.equal((await load()).kind,'ready');assert.equal(cacheValue.updatedAt,current);
 online=false;current+=7*3600000;
 assert.equal((await load()).kind,'error');assert.equal(views.at(-1).groups.length,0);
});
test('An empty or inaccessible device cache never blocks a subsequent good refresh',async()=>{
 const load=createFeedLoader({clock:()=>now,url:pages,onState:()=>{},onData:d=>d.groups.length,
   cache:async()=>{throw Error('disabled')},fetchImpl:async()=>response(feed)});
 assert.equal((await load()).kind,'ready');
});
test('Backup deployment is independent of collection and dispatches the Pages workflow only',async()=>{
 const config={repository:'owner/repo',token:'example-only'};
 let endpoint,options;
 assert.equal(await publishPagesBackup({...config,fetcher:async(url,params)=>{endpoint=url;options=params;return {ok:true};}}),true);
 assert.match(endpoint,/vk-leads-pages.yml\/dispatches$/);assert.equal(options.method,'POST');
 assert.equal(JSON.parse(options.body).ref,'main');
 assert.equal(await publishPagesBackup({...config,fetcher:async()=>{throw Error('offline');}}),false);
});
test('Niche shops and self-employed specialists accepted, resellers and generic ads blocked',()=>{
 for(const [name,description] of [
  ['HAIR. BY. GRRZINA','Меня зовут Александра, я мастер по реконструкции волос.'],
  ['Smart Bedside Table','Серийная мебель для спальни.'],
  ['Людмила | Мила оптика','Я владелица салона «Мила Оптика».'],
  ['ПОЖАРНАЯ БЕЗОПАСНОСТЬ РОССИИ','Консультации и документы. Помогаю предпринимателям.'],
  ['Яблоко','Техника, аксессуары, выгодные цены и быстрая доставка. Пишите, поможем с выбором!']
 ])assert.equal(isLeadFitGroup({id:40,name,description}),true,name);
 for(const name of ['Подписка TradingView plus premium essentials','TradingView premium аккаунт купить','Маркет акции','Яблоко','Работа в медицине | Казань и РТ']){
  assert.equal(isLeadFitGroup({id:40,name,description:''}),false,name);
 }
});
test('The manual action prepares exactly the selected VK dialog and copies the full letter without marking a contact',()=>{
 const app=readFileSync('dist/app.js','utf8');
 const block=app.slice(app.indexOf('function contactButtons('),app.indexOf('async function runQuickLetter('));
 let copied;
 const ctx=vm.createContext({mode:'live',view:'discover',quickMode:'manual',template:DEFAULT_TEMPLATE,auth:{},navigator:{},window:{},
  isVkHost:()=>true,quick:{pending:false,locked:()=>false},dialogUrl,messageFor,toast(){},esc:s=>s,copyPreparedText:async text=>{copied=text;return {status:'copied'}}});
 vm.runInContext(block,ctx);
 const row=structuredClone(group),link={};
 assert.match(ctx.contactButtons(row),/data-action="draft".*sel=-51.*target="_top"/);
 ctx.startDraft({preventDefault:()=>assert.fail('navigation lost')},link,row);
 const target=new URL(link.href);
 assert.equal(target.host,'vk.ru');assert.equal(target.searchParams.get('sel'),'-51');
 assert.equal(target.searchParams.get('msg'),DEFAULT_TEMPLATE);assert.equal(copied,DEFAULT_TEMPLATE);
 assert.equal(row.status,'new');assert.doesNotMatch(ctx.contactButtons({...row,canMessage:false}),/href/);
});
