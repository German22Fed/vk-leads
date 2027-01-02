import {businessProfile} from '../dist/business-profile.js';
import {possibleBrand} from '../dist/vk-data.js';
import {FRESHNESS_VERSION} from '../dist/freshness.js';
import {Collector, publicRecord, verdict, recordBatch} from '../dist/collector-engine.js';
import {findIdFrontier} from '../dist/id-discovery.js';
import {groupRows, isUsableGroup, isLeadFitGroup, isAdultGroup, CONTENT_FILTER_VERSION} from '../dist/vk-data.js';
import {normalizeGroup} from '../dist/core.js';
import {beginFrontierCycle,observeFrontierBatch,compactFrontierWatch} from './frontier-watch.mjs';

const DAY=86400000, HOUR=3600000;
// Keep a wider moving window and a larger verification queue so one delayed
// GitHub run does not leave the UI with a tiny handful of cards. The public
// feed still publishes only verified, deduplicated candidates.
export const RECHECK_LIMIT=1000;
export const SCAN_WIDTH=24000;
const candidate=r=>['candidate','frontier_candidate'].includes(r.appearance?.kind);
const fields='name,screen_name,photo_200,deactivated,members_count,city,activity,description,has_photo,crop_photo,cover,can_message';
export function selectRechecks(records,now,limit=RECHECK_LIMIT){
  const day=Math.floor((now+10800000)/DAY)*DAY-10800000;
  const bucket=r=>r.appearance.from>=now-HOUR?0:r.appearance.from>=now-3*HOUR?1:r.appearance.from>=day?2:3;
  const pending=Object.values(records).filter(r=>candidate(r)&&!r.frontierWithdrawn&&r.appearance.from>=now-DAY&&
    r.group&&isLeadFitGroup(r.group)&&Number.isFinite(r.group.members)&&r.group.members<=500&&verdict(r,now)!=='older'&&
    !(r.available&&r.group.contentSafety?.version===CONTENT_FILTER_VERSION&&r.group.freshnessCheckedVersion===FRESHNESS_VERSION&&r.group.wallUnavailable!==true&&r.group.verifiedAt>now-40*60000&&r.wallCheckedAt>now-(r.group.posts===0&&bucket(r)<=1?(bucket(r)===0?10:18):40)*60000&&!r.wallError));
  // Reserve work for each time bucket, then give unused capacity back. A surge
  // in the last hour must not starve the 1–3h or today's queue indefinitely.
  const complete=r=>Number(r.group.avatar===true&&r.group.cover===true);
  const queues=Array.from({length:4},(_,b)=>pending.filter(r=>bucket(r)===b).sort((a,b)=>complete(a)-complete(b)||(a.wallCheckedAt||0)-(b.wallCheckedAt||0)));
  const selected=[];
  for(let b=0;b<4;b++)selected.push(...queues[b].splice(0,Math.floor(limit*[.375,.375,.2,.05][b])));
  for(const q of queues)selected.push(...q.splice(0,Math.max(0,limit-selected.length)));
  return selected;
}
export function scanIds(state){
  const start=state.config.startId,end=Math.min(2147483647,start+SCAN_WIDTH-1);
  return Array.from({length:end-start+1},(_,i)=>start+i);
}
export async function probeAhead(state,api,now){
  const start=state.config.startId;
  let highest=state.frontierWatch.highest,checked=0;
  for(const distance of [SCAN_WIDTH,SCAN_WIDTH*2,SCAN_WIDTH*4]){
    const end=Math.min(2147479999,start+distance-1);
    const ids=Array.from({length:99},(_,i)=>end-98+i);
    const rows=groupRows(await api('groups.getById',{group_ids:[1,...ids].join(','),fields:'name,deactivated,is_closed'}),[1,...ids],{allowIncomplete:true});
    if(!rows.some(r=>r.id===1&&isUsableGroup(r)))throw Error('Не пройдена контрольная проверка границы ID.');
    const real=rows.filter(r=>r.id!==1&&isUsableGroup(r));checked+=ids.length;
    if(real.length)highest=Math.max(highest,...real.map(r=>r.id));
  }
  const advanced=highest>=start+SCAN_WIDTH;
  if(advanced){
    state.config.startId=highest+1;
    state.frontierWatch.highest=highest;
    // Newly discovered existing IDs are a baseline, never fresh registrations.
    state.frontierWatch.floorId=Math.max(state.frontierWatch.floorId,highest);
  }
  state.aheadCheck={at:now,checked,highest,advanced};return state.aheadCheck;
}
export function compactState(state,now){
  const rows=Object.values(state.records),keep=new Set(rows.filter(r=>r.id>=state.config.startId).map(r=>r.id));
  const leads=new Set(rows.filter(r=>isLeadFitGroup(r.group)).map(r=>r.id));
  const recent=rows.filter(r=>candidate(r)&&r.appearance.to>=now-(leads.has(r.id)?7*DAY:DAY));
  const retained=recent.sort((a,b)=>Number(leads.has(b.id))-Number(leads.has(a.id))||b.appearance.to-a.appearance.to).slice(0,20000);
  const retainedIds=new Set(retained.map(r=>r.id));
  state.retentionDropped=(state.retentionDropped||0)+recent.filter(r=>!retainedIds.has(r.id)&&!keep.has(r.id)).length;
  for(const r of retained)keep.add(r.id);
  for(const r of rows.filter(r=>!r.everReturned&&r.firstChecked>=now-DAY).sort((a,b)=>b.firstChecked-a.firstChecked).slice(0,500))keep.add(r.id);
  for(const id of Object.keys(state.records))if(!keep.has(Number(id)))delete state.records[id];
  compactFrontierWatch(state);
}
export const eligible=(r, now)=>r.available===true && candidate(r) && !r.frontierWithdrawn &&
  r.group && isLeadFitGroup(r.group) && Number.isFinite(r.group.members) && r.group.members<=500 &&
  r.group.contentSafety?.version===CONTENT_FILTER_VERSION &&
  r.group.freshnessCheckedVersion===FRESHNESS_VERSION && r.wallCheckedAt>=now-HOUR && !r.wallError && r.group.wallUnavailable===false &&
  r.group.verifiedAt>=now-HOUR && verdict(r,now)!=='older' && r.appearance.from>=now-DAY;

// Work on an isolated copy: a failed network cycle must not replace the checkpoint.
// Re-sample the busiest part of the window after the full sweep. Only
// previously probed IDs can be considered here. This does not turn a first
// sighting into proof, or replace a missing control response with a zero.
export async function rescanFrontier(state,api,clock=Date.now){
  const watch=state.frontierWatch;
  const start=watch.highest+1,first=watch.probes[start],at=clock();
  const stats={checked:0,transitions:0,interrupted:false};
  if(!first||!Number.isFinite(first.lastUnavailableAt)||at-first.lastUnavailableAt<30000)return stats;
  const floor=watch.highest;
  for(let offset=0;offset<1980;offset+=99){
    const from=clock(),ids=[];
    for(let i=0;i<99;i++){
      const id=start+offset+i,p=watch.probes[id];
      if(!p||id>2147483647)break;
      if(!p.disqualified&&!p.everUsable&&Number.isFinite(p.lastUnavailableAt)&&from-p.lastUnavailableAt>=30000)ids.push(id);
    }
    if(!ids.length)break;
    const requested=[1,...ids];
    let rows;
    try{
      rows=groupRows(await api('groups.getById',{group_ids:requested.join(','),fields}),requested,{allowIncomplete:true});
      if(!rows.some(r=>r.id===1&&isUsableGroup(r)))throw Error('control');
    }catch{stats.interrupted=true;break;}
    const batch=rows.filter(g=>g.id!==1),to=clock();
    watch.cycleFloor=floor;
    recordBatch(state,ids,batch,to,from);
    observeFrontierBatch({state,ids,rows:batch,from,to});
    stats.checked+=ids.length;
    stats.transitions+=ids.filter(id=>state.records[id]?.firstReturned===to&&candidate(state.records[id])).length;
  }
  return stats;
}
export function qualificationQueue(records,now,limit=2400){
  const queues=[[],[],[]],last=r=>r.qualificationCheckedAt||r.group.verifiedAt||0;
  for(const r of Object.values(records)){
    if(!candidate(r)||r.frontierWithdrawn||!r.group||r.appearance.from<now-DAY||r.appearance.to>now||
       isLeadFitGroup(r.group)||isAdultGroup(r.group))continue;
    const age=now-r.appearance.from,b=age<=HOUR?0:age<=3*HOUR?1:2;
    if(last(r)<=now-[5,10,20][b]*60000)queues[b].push(r);
  }
  const picked=[];
  queues.forEach((q,b)=>{
    q.sort((a,b)=>last(a)-last(b));
    picked.push(...q.splice(0,Math.floor(limit*[.4,.4,.2][b])));
  });
  for(const q of queues)picked.push(...q.slice(0,limit-picked.length));
  return picked;
}
export async function collectOnce({previous=null,api,clock=Date.now,discover=findIdFrontier}){
  const startedAt=clock();
  const engine=new Collector({api,clock,onBatch:observeFrontierBatch,storage:{load:async()=>previous?structuredClone(previous):null,save:async()=>{}}});
  await engine.load();
  if(!engine.state.config || !engine.state.frontierWatch){
    const frontier=await discover({api});
    await engine.configure({startId:frontier.id+1,width:2000,intervalSeconds:900,advance:true});
    engine.state.bootstrap={id:frontier.id,at:clock()};
    engine.state.lastFrontierCheck=clock();
    engine.state.frontierWatch={version:1,floorId:frontier.id,highest:frontier.id,startedAt:clock(),probes:{}};
  }
  // Recover after long downtime or a wrongly estimated early gap. Newly skipped
  // IDs remain unknown/baseline, never retroactively labelled as appeared.
  if(startedAt-(engine.state.lastFrontierCheck||0)>6*HOUR){
    const frontier=await discover({api});
    // The server observes 24,000 IDs, not the browser's 2,000-ID config width.
    // Keep prior probes when the frontier is still inside that observed window.
    if(frontier.id>=engine.state.config.startId+SCAN_WIDTH){
      await engine.configure({...engine.state.config,startId:frontier.id+1});
      engine.state.resyncs=(engine.state.resyncs||0)+1;
      engine.state.frontierWatch={version:1,floorId:frontier.id,highest:frontier.id,startedAt:clock(),probes:{}};
    }
    engine.state.lastFrontierCheck=clock();
  }
  compactState(engine.state,startedAt);
  beginFrontierCycle(engine.state);
  engine.idsForCycle=()=>scanIds(engine.state);
  const scanStart=engine.state.config.startId;
  const previousRun=engine.state.runs[0];
  const run=await engine.cycle();
  if(run.status!=='ok')throw Error('Цикл VK не завершён. Предыдущая база сохранена.');
  await probeAhead(engine.state,api,clock());
  // Revisit provisional names after the scan window has moved on. Keep the
  // original appearance evidence; renaming never resets a group's age.
  const renames=qualificationQueue(engine.state.records,clock());
  for(let offset=0;offset<renames.length;offset+=99){
    const batch=renames.slice(offset,offset+99),ids=[1,...batch.map(r=>r.id)];
    const rows=groupRows(await api('groups.getById',{group_ids:ids.join(','),fields}),ids,{allowIncomplete:true});
    if(!rows.some(r=>r.id===1&&isUsableGroup(r)))throw Error('Контрольная группа недоступна. База не изменена.');
    const map=new Map(rows.map(r=>[r.id,r]));
    for(const rec of batch){const row=map.get(rec.id);rec.qualificationCheckedAt=clock();rec.available=isUsableGroup(row)&&!row.is_closed;
      if(rec.available){const normalized=normalizeGroup(row);rec.group={...rec.group,...normalized,oldestOwnedPhotoAt:Math.min(rec.group.oldestOwnedPhotoAt??Infinity,normalized.oldestOwnedPhotoAt??Infinity)===Infinity?null:Math.min(rec.group.oldestOwnedPhotoAt??Infinity,normalized.oldestOwnedPhotoAt??Infinity),verifiedAt:clock(),verification:'groups.getById'};}
    }
  }
  const secondLook=await rescanFrontier(engine.state,api,clock);
  const candidates=selectRechecks(engine.state.records,clock());
  const extras=brandChecks(engine.state.records,clock(),Math.min(96,RECHECK_LIMIT-candidates.length),24);
  candidates.push(...extras);
  // Bound slow wall requests. Unchecked candidates stay queued, never
  // substitute missing responses for completed VK verifications.
  let attempted=0,wallFailures=0;
  if(candidates.length){
    checks:for(let offset=0;offset<candidates.length;offset+=99){
    if(clock()-startedAt>11*60000)break;
    const batch=candidates.slice(offset,offset+99);
    const ids=batch.map(r=>r.id), requested=[1,...ids];
    const rows=groupRows(await api('groups.getById',{group_ids:requested.join(','),fields}),requested,{allowIncomplete:true});
    if(!rows.some(r=>r.id===1&&isUsableGroup(r)))throw Error('Контрольная группа недоступна. База не изменена.');
    const map=new Map(rows.map(r=>[r.id,r]));
    for(const rec of batch){
      const row=map.get(rec.id);
      rec.available=isLeadFitGroup(row)||possibleBrand(row);
      if(!rec.available)continue;
      const normalized=normalizeGroup(row);rec.group={...rec.group,...normalized,oldestOwnedPhotoAt:Math.min(rec.group.oldestOwnedPhotoAt??Infinity,normalized.oldestOwnedPhotoAt??Infinity)===Infinity?null:Math.min(rec.group.oldestOwnedPhotoAt??Infinity,normalized.oldestOwnedPhotoAt??Infinity),verifiedAt:clock(),verification:'groups.getById'};
      if(clock()-startedAt>11*60000)break checks;
      await engine.inspectWall(rec);
      attempted++;
      if(rec.wallError)wallFailures++;
      if(!rec.wallError)rec.brandCheckedAt=rec.wallCheckedAt;
    }
    }
  }
  const artwork=await refreshArtwork(engine.state.records,api,clock);
  const now=clock();
  compactState(engine.state,now);
  const groups=Object.values(engine.state.records).filter(r=>eligible(r,now)).map(r=>({
    ...publicRecord(r,now),collectorFeed:true,source:r.appearance.kind==='frontier_candidate'?'Рост ID · кандидат, создание не подтверждено':'Постоянный сборщик VK',
  })).sort((a,b)=>b.observation.appearance.to-a.observation.appearance.to);
  const diagnostics=coverageReport(engine.state,now,groups);
  // Errors can contain transport details. Only structured observation data is persisted.
  for(const r of Object.values(engine.state.records))if(r.wallError)r.wallError='Стена недоступна';
  engine.state.runs=engine.state.runs.slice(0,10).map(({error,...r})=>r);
  return {state:engine.state,feed:{version:1,status:'ok',updatedAt:now,startedAt:engine.state.bootstrap.at,
    observation:{checked:run.checked,returned:run.returned,deleted:run.deleted,usable:run.usable,omitted:run.omitted,incomplete:run.incomplete,tracked:Object.keys(engine.state.records).length,frontierProbes:Object.keys(engine.state.frontierWatch.probes).length,frontierCandidates:groups.filter(g=>g.observation.appearance.kind==='frontier_candidate').length},
    verification:{artwork,limit:RECHECK_LIMIT,attempted,wallFailures,queued:candidates.length,published:groups.length,brandChecks:extras.length,
      brandMatches:extras.filter(r=>eligible(r,now)).length},
    coverage:{...diagnostics,secondLook,requalified:renames.length,scanStart,scanEnd:scanStart+run.checked-1,checkedThisPass:run.checked,aheadCheck:engine.state.aheadCheck,
      gapSeconds:previousRun?Math.round((run.startedAt-previousRun.finishedAt)/1000):null,
      retentionDropped:engine.state.retentionDropped||0,allVkCovered:false},
    cycles:engine.state.cycles,checkedIds:Object.keys(engine.state.records).length,groups,
    note:'Кандидаты по росту ID и переходу из недоступного ответа в существующее сообщество. Время регистрации не подтверждено; восстановленные или ранее скрытые группы полностью исключить нельзя.'}};
}

// A group often uploads a photo while wall checks for the rest of the batch
// are still running. Recheck graphics in bulk without resetting the group's age
// or extending its wall/profile verification just because a photo was read.
export async function refreshArtwork(records,api,clock=Date.now){
  const now=clock(),stats={checked:0,changed:0,unavailable:0,interrupted:false};
  const pending=Object.values(records).filter(r=>r.group&&candidate(r)&&
    r.appearance.from>=now-3*HOUR&&r.appearance.to<=now&&
    (r.group.avatar!==true||r.group.cover!==true)&&
    Math.max(r.group.verifiedAt||0,r.group.artworkCheckedAt||0)<=now-120000&&eligible(r,now))
    .sort((a,b)=>Number(b.group.avatar===false)-Number(a.group.avatar===false)||
      (a.group.artworkCheckedAt||0)-(b.group.artworkCheckedAt||0)||b.appearance.to-a.appearance.to)
    .slice(0,396);
  for(let i=0;i<pending.length;i+=99){
    const batch=pending.slice(i,i+99),ids=[1,...batch.map(r=>r.id)];
    let rows;
    try{
      rows=groupRows(await api('groups.getById',{group_ids:ids.join(','),fields}),ids,{allowIncomplete:true});
      if(!rows.some(g=>g.id===1&&isUsableGroup(g)))throw Error('control');
    }catch{stats.interrupted=true;break;}
    const byId=new Map(rows.map(g=>[g.id,g]));
    for(const r of batch){
      const row=byId.get(r.id),g=r.group;
      if(!isUsableGroup(row)||row.is_closed||isAdultGroup(row)||row.name!==g.name){
        r.available=false;stats.unavailable++;continue;
      }
      const art=normalizeGroup(row);
      if(g.avatar!==art.avatar||g.cover!==art.cover)stats.changed++;
      Object.assign(g,{avatar:art.avatar,cover:art.cover,photo:art.photo,coverUrl:art.coverUrl,artworkCheckedAt:clock()});
      if(art.oldestOwnedPhotoAt)g.oldestOwnedPhotoAt=Math.min(g.oldestOwnedPhotoAt??Infinity,art.oldestOwnedPhotoAt);
      stats.checked++;
    }
  }
  return stats;
}
function brandEvidence(r){
  const profile=businessProfile(r.group);
  return Number(profile.commercial)+Number(profile.direct)+Number(!!profile.trade);
}
export function brandChecks(records,now,limit=72,sparseLimit=12){
  if(limit<=0)return [];
  const candidates=Object.values(records).filter(r=>r.group&&r.available&&candidate(r)&&!r.frontierWithdrawn&&
    r.appearance.from>=now-DAY&&r.appearance.to<=now&&(r.group.avatar===true||r.group.description?.trim().length>=35||
      r.group.avatar===false&&r.appearance.from>=now-3*HOUR&&r.group.name.trim().length>=5)&&r.group.cover!==true&&
    Number.isFinite(r.group.members)&&r.group.members<=500&&verdict(r,now)!=='older'&&
    (!r.brandCheckedAt||r.brandCheckedAt<now-(r.appearance.from>=now-HOUR?15*60000:r.appearance.from>=now-3*HOUR?30*60000:2*HOUR))&&!isLeadFitGroup(r.group)&&possibleBrand(r.group))
   .sort((a,b)=>Number(b.appearance.from>=now-3*HOUR)-Number(a.appearance.from>=now-3*HOUR)||
     Number(!!a.brandCheckedAt)-Number(!!b.brandCheckedAt)||brandEvidence(b)-brandEvidence(a)||
     (a.brandCheckedAt||0)-(b.brandCheckedAt||0)||b.appearance.to-a.appearance.to);
  // Explore a small sample of sparse brand-like profiles. They must still pass
  // the existing business post, safety, and freshness tests to be published.
  const picked=[];let sparse=0;
  for(const r of candidates){
    if(r.group.avatar===false&&(r.group.description?.trim().length||0)<35){
      if(sparse>=sparseLimit)continue;
      sparse++;
    }
    picked.push(r);
    if(picked.length>=limit)break;
  }
  return picked;
}
export function coverageReport(state,now,groups){
  const rows=Object.values(state.records),counts={withoutInterval:0,olderInterval:0,withdrawn:0,adult:0,irrelevant:0,audience:0,oldPosts:0,unavailable:0,wallError:0,pendingVerification:0,published:0};
  for(const r of rows){
    const reason=!candidate(r)?'withoutInterval':r.appearance.from<now-DAY?'olderInterval':r.frontierWithdrawn?'withdrawn':isAdultGroup(r.group)?'adult':!isLeadFitGroup(r.group)?'irrelevant':
      !Number.isFinite(r.group.members)||r.group.members>500?'audience':verdict(r,now)==='older'?'oldPosts':!r.available?'unavailable':
      r.wallError?'wallError':eligible(r,now)?'published':'pendingVerification';
    counts[reason]++;
  }
  const periods={};
  const day=Math.floor((now+10800000)/DAY)*DAY-10800000;
  for(const [key,from,to] of [['1h',now-HOUR,now],['1-3h',now-3*HOUR,now-HOUR],['today',day,now]]){
    const overlaps=groups.filter(g=>g.observation.appearance.to>=from&&g.observation.appearance.from<=to);
    periods[key]={published:overlaps.filter(g=>g.observation.appearance.from>=from&&g.observation.appearance.to<=to).length,
      uncertainBoundary:overlaps.filter(g=>g.observation.appearance.from<from||g.observation.appearance.to>to).length};
  }
  return {counts,periods,tracked:rows.length};
}
