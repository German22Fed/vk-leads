import {readFile,writeFile,mkdir,rename,copyFile,mkdtemp,rm} from 'node:fs/promises';
import {vkClient,normalizeAccessToken} from './vk.mjs';
import {collectOnce} from './continuous.mjs';
import {retryVkReads} from './retry-reads.mjs';
import path from 'node:path';
import {tmpdir} from 'node:os';
import {fileURLToPath} from 'node:url';

// CLI emits fixed diagnostics only; never API bodies, tokens or request params.
export async function runContinuous({token=normalizeAccessToken(process.env.VK_SERVICE_TOKEN),dir=process.cwd(),log=console}={}){
const file=name=>path.join(dir,name);
let failure='';
async function publishFailure(errorCode){
  let feed={version:1,status:'waiting',groups:[]};
  try{feed=JSON.parse(await readFile(file('dist/community-feed.json'),'utf8'));}catch(e){if(e.code!=='ENOENT')throw e;}
  feed.collector={status:'error',errorCode,attemptedAt:Date.now()};
  await mkdir(file('dist'),{recursive:true});
  await writeFile(file('dist/community-feed.tmp'),JSON.stringify(feed));
  await rename(file('dist/community-feed.tmp'),file('dist/community-feed.json'));
}
if(!token){await publishFailure('missing_token');log.error('Добавьте VK_SERVICE_TOKEN в GitHub Actions Secrets. Сбор не запущен.');return 1;}
else try{
  let previous=null;
  try{previous=JSON.parse(await readFile(file('collector-data/state.json'),'utf8'));}catch(e){if(e.code!=='ENOENT')throw e;}
  const read=retryVkReads(vkClient({getToken:()=>token,delay:400}));
  let wallsOK=0,wallsDown=0;
  const {state,feed}=await collectOnce({previous,api:async(method,params)=>{
    try{const result=await read(method,params);if(method==='wall.get')wallsOK++;return result;}
    catch(e){
      if(method==='wall.get'&&(e.code===undefined||[6,10].includes(e.code)))wallsDown++;
      if(method==='groups.getById')failure=Number.isInteger(e.code)?'code '+e.code:e.code?'response':'network';
      throw e;
    }
  }});
  if(!feed.groups.length&&!wallsOK&&wallsDown>=3){failure='network';throw Error();}
  await mkdir(file('collector-data'),{recursive:true});
  await writeFile(file('collector-data/state.tmp'),JSON.stringify(state));
  await writeFile(file('dist/community-feed.tmp'),JSON.stringify(feed));
  await rename(file('collector-data/state.tmp'),file('collector-data/state.json'));
  await rename(file('dist/community-feed.tmp'),file('dist/community-feed.json'));
  log.log('Verified: checked='+feed.observation.checked+' cards='+feed.groups.length);
  log.log(`Цикл ${feed.cycles}: проверено ID ${feed.observation.checked}, доступны ${feed.observation.usable}, заглушки ${feed.observation.deleted}, подходящих карточек ${feed.groups.length}.`);return 0;
}catch{if(failure)log.error('VK read: '+failure);await publishFailure('collection_failed');log.error('Сбор не завершён. Проверьте доступ ключа к groups.getById и wall.get. Предыдущие данные сохранены; состояние ошибки опубликовано.');return 1;}
}
export async function refreshVerification(raw){
 const {managerCheck}=await import('./manager-check.mjs');
 const {verifyTeam}=await import('./team-verify.mjs');
 const service=normalizeAccessToken(raw);
 const login=await managerCheck(service,fetch,Date.now(),true);
 login.team=await verifyTeam(service,login.at);
 return login;
}

// Plaintext exists only in a private scratch directory on an ephemeral runner.
// A failed or killed child never modifies the previous pair in the checkout.
export async function hostedCycle({root=process.cwd(),token=process.env.VK_SERVICE_TOKEN,run=runContinuous,verify=refreshVerification}={}){
 const vault=await import('./seal-feed.mjs');
 const tmp=await mkdtemp(path.join(tmpdir(),'vk-cycle-'));
 const state='collector-data/state.json',feed='dist/community-feed.json';
 try{
  for(const name of ['dist','collector-data'])await mkdir(path.join(tmp,name));
  try{await copyFile(path.join(root,state),path.join(tmp,state));}catch(e){if(e.code!=='ENOENT')throw e;}
  await vault.restoreState(tmp,token);
  const result=await run({dir:tmp,token:normalizeAccessToken(token)});
  if(result)return result;
  await vault.sealCheckpoint(tmp,token);
  const box=JSON.parse(await readFile(path.join(tmp,feed),'utf8'));
  const saved=JSON.parse(await readFile(path.join(tmp,state),'utf8'));
  if(box.protected!==1||saved.protected!==1)throw Error('Missing sealed checkpoint');
  let login;
  try{login=await verify(token);}catch{console.warn('Optional account verification unavailable');}
  await mkdir(path.join(root,'collector-data'),{recursive:true});
  for(const [name,value] of [[state,saved],[feed,{login,...box}]]){
   const file=path.join(root,name);
   await writeFile(file+'.tmp',JSON.stringify(value));await rename(file+'.tmp',file);
  }
  return 0;
 }finally{await rm(tmp,{recursive:true,force:true});}
}
if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 process.exitCode=process.env.GITHUB_ACTIONS==='true'?await hostedCycle():await runContinuous();
}
