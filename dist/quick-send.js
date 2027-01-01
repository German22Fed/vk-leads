import {deadline} from './vk-connection.js?v=11.56';
import {showPreparedMessage} from './message-flow.js?v=11.79';
import {isUsableGroup,isAdultGroup} from './vk-data.js?v=11.56';

async function canSend(auth){
 if(!auth?.connected||!auth.token)return false;
 const rights=await auth.call('account.getAppPermissions',{});
 return Number.isSafeInteger(rights)&&rights>=0&&(rights&4096)===4096;
}
export async function messageMode(auth,bridge){
 const token=auth?.token;
 if(token&&await canSend(auth).catch(()=>false)&&auth.connected&&auth.token===token)return 'direct';
 try{
  if(bridge?.send&&bridge.supportsAsync&&await deadline(bridge.supportsAsync('VKWebAppShowMessageBox'),4000,'VK'))return 'box';
 }catch{}
 return 'manual';
}

// Native compose still requires a VK confirmation for the selected peer.
export function boxEligible(g,now=Date.now()){
 return g?.collectorFeed===true&&g.available===true&&!g.demo&&!g.handledDuplicate&&
  g.status==='new'&&g.canMessage!==false&&isUsableGroup(g)&&Number.isSafeInteger(g.id)&&g.id>0&&!isAdultGroup(g)&&
  Number.isFinite(g.verifiedAt)&&g.verifiedAt<=now&&now-g.verifiedAt<=3600000;
}
export function quickEligible(g,now=Date.now()){
 return g?.collectorFeed===true&&g.available===true&&!g.demo&&!g.handledDuplicate&&
  g.status==='new'&&g.canMessage!==false&&isUsableGroup(g)&&g.id>0&&!isAdultGroup(g)&&
  [g.verifiedAt,g.observation?.wallCheckedAt].every(t=>Number.isFinite(t)&&t<=now&&now-t<=3600000)&&
  g.wallUnavailable===false&&!g.observation?.wallError;
}

// Exactly one deliberate action for one card. Never retry or switch transports on error.
export function makeQuickAction(){
 let pending=false;
 const uncertain=new Set(),done=new Set();
 const locked=id=>uncertain.has(id)||done.has(id);
 async function send({mode,auth,bridge,g,text,current,onLateSuccess,random=()=>crypto.getRandomValues(new Uint32Array(1))[0]}){
  if(pending||locked(g?.id))return 'locked';
  if(!(mode==='box'?boxEligible(g):quickEligible(g))||typeof text!=='string'||!text.trim()||text.length>9000||!current())return 'blocked';
  pending=true;
  let requested=false;
  try{
   if(mode==='box'){
    requested=true;
    const {status}=await showPreparedMessage(bridge,g.id,text,{onLateSuccess:()=>{
      if(done.has(g.id))return;
      done.add(g.id);onLateSuccess?.();
    }});
    if(status==='confirmed')done.add(g.id);
    return status;
   }
   if(mode!=='direct'||!auth?.connected||!auth.token)return 'unsupported';
   const token=auth.token;
   if(!await canSend(auth)||token!==auth.token||!auth.connected)return 'unsupported';
   const result=await auth.call('groups.getById',{group_ids:String(g.id),fields:'name,can_message,deactivated,description,is_closed'});
   const rows=Array.isArray(result)?result:result?.groups;
   const row=Array.isArray(rows)&&rows.find(r=>r.id===g.id);
   if(!row||!isUsableGroup(row)||row.name.trim()!==g.name.trim()||isAdultGroup(row)||
      ![1,true].includes(row.can_message)||![0,false,undefined].includes(row.is_closed)||
      !auth.connected||auth.token!==token||!quickEligible(g)||!current())return 'blocked';
   const random_id=(random()&0x7fffffff)||1;
   requested=true;
   const messageId=await auth.call('messages.send',{peer_id:-g.id,random_id,message:text});
   if(Number.isSafeInteger(messageId)&&messageId>0){
    done.add(g.id);return 'sent';
   }
   uncertain.add(g.id);return 'unknown';
  }catch(error){
   if(!requested)return 'blocked';
   if(mode==='direct'&&[5,7,15,27,917].includes(error?.code))return 'denied';
   uncertain.add(g.id);return 'unknown';
  }finally{pending=false;}
 }
 return {send,locked,get pending(){return pending;}};
}
