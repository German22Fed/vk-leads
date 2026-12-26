import {test} from 'node:test';
import assert from 'node:assert/strict';
import {showPreparedMessage,prepareConversation} from '../dist/message-flow.js';
import {DEFAULT_TEMPLATE,migratePortfolio} from '../dist/core.js';
import {readFile} from 'node:fs/promises';
import vm from 'node:vm';

const app=await readFile(new URL('../dist/app.js',import.meta.url),'utf8');
const controller=app.slice(app.indexOf('let messagePending=false;'),app.indexOf('function compose(g)'));
function harness(verifyGroup,showPreparedMessage){
 const elements={messageStatus:{isConnected:true},prepareMessage:{isConnected:true},openDialog:{isConnected:true}};
 const context=vm.createContext({live:[],statuses:{new:"",opened:""},navigator:{clipboard:null},$:id=>elements[id],verifyGroup,prepareConversation:args=>prepareConversation({...args,bridge:{supportsAsync:async()=>true,send:async()=>{const result=await showPreparedMessage();return {result:result.status==='confirmed'};}}}),copyDraftText:async()=>({status:'copied'}),copyPreparedText:async()=>({status:'copied'}),reserveDialogWindow:()=>null,openDialogTarget:async()=>assert.fail('Unexpected fallback'),toast:()=>{},auth:{bridge:{},token:''},errorText:e=>e.message,persist:()=>{},render:()=>{}});
 vm.runInContext(controller,context);
 return {context,elements};
}
test('Repeated clicks share one pending verification and one native request',async()=>{
 let resolve,checks=0,requests=0;
 const wait=new Promise(r=>{resolve=r;});
 const {context,elements}=harness(async()=>{checks++;await wait;return {ok:true};},async()=>{requests++;return {status:'confirmed'};});
 const g={id:123,status:'new'};
 const first=context.prepareNativeMessage(g,'Text');
 await context.prepareNativeMessage(g,'Text');
 assert.equal(checks,1);assert.equal(elements.prepareMessage.disabled,true);
 resolve();await first;
 assert.equal(requests,1);assert.equal(g.status,'new');assert.equal(elements.prepareMessage.disabled,false);
});
test('Closed or unverified community never reaches the native message request',async()=>{
 const {context,elements}=harness(async()=>({ok:false,reason:'Сообщения закрыты'}),async()=>assert.fail('Must not open'));
 await context.prepareNativeMessage({id:123,status:'new'},'Text');
 assert.equal(elements.messageStatus.textContent,'Сообщения закрыты');
 assert.equal(elements.prepareMessage.disabled,false);
});

test('Native message box receives the complete GRM Studio letter and the community as recipient', async () => {
  let payload;
  const bridge = {supportsAsync:async method => method === 'VKWebAppShowMessageBox', send:async (method, data) => {
    assert.equal(method, 'VKWebAppShowMessageBox'); payload=data; return {result:true};
  }};
  assert.deepEqual(await showPreparedMessage(bridge,123,DEFAULT_TEMPLATE), {status:'confirmed'});
  assert.equal(payload.peer_id,-123);
  assert.equal(payload.message,DEFAULT_TEMPLATE);
  assert.match(payload.message,/GRM Studio/);
  assert.deepEqual(payload.message.match(/https:\/\/vk\.ru\/\S+/g),[
    'https://vk.ru/club244382038',
    'https://vk.ru/club244359981',
    'https://vk.ru/club244244514',
    'https://vk.ru/club244555165'
  ]);
});
test('Unsupported client does not attempt an API send or a native message', async () => {
  const bridge={supportsAsync:async()=>false,send:async()=>assert.fail('Must not send')};
  assert.deepEqual(await showPreparedMessage(bridge,123,'Текст'),{status:'unsupported'});
  assert.deepEqual(await showPreparedMessage(null,123,'Текст'),{status:'unsupported'});
});
test('Cancellation and unknown result never claim confirmed delivery', async () => {
  for(const result of [{result:false},{}]) {
    const bridge={supportsAsync:async()=>true,send:async()=>result};
    assert.deepEqual(await showPreparedMessage(bridge,123,'Текст'),{status:'cancelled'});
  }
});
test('Native errors are not retried or replaced with another send', async () => {
  let calls=0;
  const error=Error('User cancelled');
  const bridge={supportsAsync:async()=>true,send:async()=>{calls++;throw error;}};
  await assert.rejects(showPreparedMessage(bridge,123,'Текст'),error);
  assert.equal(calls,1);
});
test('Empty messages and invalid community IDs fail before contacting VK', async () => {
  const bridge={supportsAsync:async()=>assert.fail('Must not call VK')};
  await assert.rejects(showPreparedMessage(bridge,-123,'Текст'));
  await assert.rejects(showPreparedMessage(bridge,123,'  '));
});

test('Unsupported host automatically opens one dialog after verification and copy',async()=>{
 const events=[];
 const result=await prepareConversation({bridge:null,groupId:123,text:DEFAULT_TEMPLATE,
  verify:async()=>{events.push('verified');return {ok:true};},copy:Promise.resolve({status:'copied'}),
  openDialog:async()=>{events.push('opened');return true;}});
 assert.deepEqual(events,['verified','opened']);assert.deepEqual(result,{status:'dialog',copied:true});
});
test('Copy failure still allows opening; blocked popup does not claim a dialog opened',async()=>{
 const result=await prepareConversation({bridge:null,groupId:123,text:DEFAULT_TEMPLATE,verify:async()=>({ok:true}),copy:Promise.resolve({status:'manual'}),openDialog:async()=>false});
 assert.deepEqual(result,{status:'link-required',copied:false});
});
test('Cancellation or native error never opens a second dialog',async()=>{
 for(const failure of [false,true]){
  const action=prepareConversation({bridge:{supportsAsync:async()=>true,send:async()=>{if(failure)throw Error('Native rejected');return {result:false};}},groupId:123,text:DEFAULT_TEMPLATE,verify:async()=>({ok:true}),openDialog:async()=>assert.fail('Duplicate action')});
  if(failure)await assert.rejects(action,/Native rejected/);else assert.equal((await action).status,'cancelled');
 }
});
test('Rejected verification cannot invoke either native or link route',async()=>{
 const result=await prepareConversation({bridge:{supportsAsync:async()=>assert.fail('Unverified recipient')},groupId:123,text:DEFAULT_TEMPLATE,verify:async()=>({ok:false,reason:'Closed'}),openDialog:async()=>assert.fail('Unverified recipient')});
 assert.deepEqual(result,{status:'blocked',reason:'Closed'});
});

test('Mini App message action stays inside VK and uses the native route', async () => {
  const controller = app.slice(app.indexOf('async function ensureMessageBridge'), app.indexOf('function openConversationNow'));
  let nativeCalls = 0;
  const bridge = {send: async () => ({result:true})};
  const context = vm.createContext({
    window: {},
    isVkHost: () => true,
    auth: {bridge: null},
    getBridge: async () => bridge,
    prepareNativeMessage: async () => { nativeCalls++; return {status:'confirmed'}; },
    openConversationNow: () => { throw Error('external navigation must not run'); },
    toast: () => {},
    render: () => {},
  });
  vm.runInContext(controller, context);
  context.prepareNativeMessage = async () => { nativeCalls++; return {status:'confirmed'}; };
  assert.equal(await context.startMessageAction({id:42}, 'Текст'), true);
  assert.equal(nativeCalls, 1);
  assert.equal(context.auth.bridge, bridge);
});

test('Unsupported VK open-link stays in the Mini App with copy fallback', async () => {
  const controller = app.slice(app.indexOf('async function openDialogTarget'), app.indexOf('async function ensureMessageBridge'));
  let navigated = '';
  const context = vm.createContext({
    auth: {bridge: {supportsAsync: async () => false, isIframe: () => false, isEmbedded: () => false}},
    isVkHost: () => true,
    window: {location: {assign: url => { navigated = url; }, search:'', hash:''}},
    navigator: {userAgent:'Mozilla/5.0'},
    URLSearchParams,
    dialogUrl: () => 'https://vk.ru/im?sel=-42&msg=Привет',
    deadline: value => value,
  });
  vm.runInContext(controller, context);
  assert.equal(await context.openDialogTarget({id:42}, 'Привет', null), false);
  assert.equal(navigated, '');
});

test('VK unsupported route does not navigate the parent container', async () => {
  const controller = app.slice(app.indexOf('async function openDialogTarget'), app.indexOf('async function ensureMessageBridge'));
  const calls = [];
  const context = vm.createContext({
    auth: {bridge: {supportsAsync: async () => false, send: async (method, payload) => { calls.push([method, payload]); return {result:true}; }}},
    isVkHost: () => true,
    window: {location: {assign: url => calls.push(['location.assign', url]), search:'', hash:''}, top:null},
    navigator: {userAgent:'Mozilla/5.0'},
    URLSearchParams,
    dialogUrl: () => 'https://vk.ru/im?sel=-42&msg=Привет',
    deadline: value => value,
  });
  vm.runInContext(controller, context);
  assert.equal(await context.openDialogTarget({id:42}, 'Привет', null), false);
  assert.equal(calls.length, 0);
});

test('Desktop VK unsupported route stays in the Mini App', async () => {
  const controller = app.slice(app.indexOf('async function openDialogTarget'), app.indexOf('async function ensureMessageBridge'));
  let navigated = '';
  const context = vm.createContext({
    auth: {bridge: {supportsAsync: async () => false, isIframe: () => true, isEmbedded: () => true}},
    isVkHost: () => true,
    window: {location: {assign: url => { navigated = url; }, search:'', hash:''}},
    navigator: {userAgent:'Mozilla/5.0'},
    URLSearchParams,
    dialogUrl: () => 'https://vk.ru/im?sel=-42&msg=Привет',
    deadline: value => value,
  });
  vm.runInContext(controller, context);
  assert.equal(await context.openDialogTarget({id:42}, 'Привет', null), false);
  assert.equal(navigated, '');
});

test('Saved GRM portfolios replace the two legacy examples with a single new link, preserving custom text',()=>{
 const links=ids=>ids.map(id=>'https://vk.ru/'+id);
 const first=links(['club244382038','club244359981','club244244514']);
 const old=links(['club240234680','club239999236','remonthomee','club239566795']);
 const early=links(['talanteliay_saratov','desertschita','grm_studio','club231701229','club238903472']);
 for(const prior of [old,early,[...first,...old.slice(0,2)],[...first,...early.slice(-2)]])for(const sep of ['\n','\r\n\r\n']){
  const offer=entries=>'Мой текст\n'+entries.join(sep)+'\n\nДо встречи!';
  const result=migratePortfolio(offer(prior));
  assert.equal(result,offer([...first,'https://vk.ru/club244555165']));
  assert.equal(migratePortfolio(result),result);
  const own=offer([...prior,'https://vk.ru/other']);
  assert.equal(migratePortfolio(own),own);
 }
 assert.equal(migratePortfolio(DEFAULT_TEMPLATE),DEFAULT_TEMPLATE);
});
