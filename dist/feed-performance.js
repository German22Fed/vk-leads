import {outcomeFields} from './personal-fit.js?v=11.62';
import {leadIdentity,uniqueLeads} from './lead-identity.js';
export const PAGE_SIZE = 36;
export function reconcileProgress(target,incoming) {
 if(!incoming||typeof incoming!=='object'||Array.isArray(incoming))return target;
 for(const [id,p] of Object.entries(incoming))if(/^\d+$/.test(id)&&p&&typeof p==='object'&&
   (!target[id]||(p.statusUpdatedAt||0)>(target[id].statusUpdatedAt||0)))target[id]=p;
 return target;
}
export function currentSnapshotRows(rows,ids,updatedAt,now=Date.now()) {
  if(!Number.isFinite(updatedAt)||updatedAt<=0||updatedAt>now+60000||now-updatedAt>6*3600000)return [];
  return rows.filter(g=>ids.has(g.id)&&g.collectorFeed===true&&g.available===true);
}
export function pageSlice(rows, requested = 1) {
  const pages = Math.max(1, Math.ceil(rows.length / PAGE_SIZE));
  const page = Math.max(1, Math.min(pages, Number(requested) || 1));
  return {page,pages,rows:rows.slice((page-1)*PAGE_SIZE,page*PAGE_SIZE),total:rows.length};
}
export function rememberProgress(progress, rows) {
  for(const g of rows) {
    if(!Number.isSafeInteger(g.id))continue;
    const saved=progress[g.id];
    if(saved&&(saved.statusUpdatedAt||0)>(g.statusUpdatedAt||0)){
      Object.assign(g,{declined:!!saved.declined,seen:!!saved.seen,saved:!!saved.saved,status:saved.status,statusUpdatedAt:saved.statusUpdatedAt,contactTier:saved.contactTier});
      if(!saved.niche)Object.assign(saved,outcomeFields(g,saved));
      continue;
    }
    if(g.seen || g.saved || (g.status && g.status!=='new') || progress[g.id])
      progress[g.id]={seen:!!g.seen,saved:!!g.saved,status:g.status||'new',statusUpdatedAt:g.statusUpdatedAt||0,firstSeen:g.firstSeen,identity:leadIdentity(g),contactTier:g.contactTier,...outcomeFields(g,saved)};
  }
  flagHandledDuplicates(progress,rows);
  return progress;
}
function flagHandledDuplicates(progress,rows) {
  const handled=new Set();
  for(const p of Object.values(progress))if(p?.identity&&['hidden','opened','sent','replied','interested','client'].includes(p.status))handled.add(p.identity);
  for(const g of rows)if(g.status==='new')g.handledDuplicate=handled.size>0&&handled.has(leadIdentity(g));
}
export function personalArchive(rows) {
  // The server feed is reloadable. Keep only user work and manual imports;
  // omit growing collector diagnostics from the local archive.
  return rows.filter(g=>!g.collectorFeed||g.saved||g.status&&g.status!=='new').map(g=>{
    const {observation,...rest}=g;
    return {...rest,...(observation?{observation:{...observation,events:[]}}:{})};
  });
}
export function mergeHostedSnapshot(existing,incoming,progress,now=Date.now()) {
  rememberProgress(progress,existing);
  const old=new Map(existing.map(g=>[g.id,g]));
  const incomingIds=new Set(incoming.map(g=>g.id));
  const kept=personalArchive(existing).filter(g=>!incomingIds.has(g.id))
    .map(g=>g.collectorFeed?{...g,available:false}:g);
  for(const g of uniqueLeads(incoming,{byIdOnly:true})){
    const previous=old.get(g.id),local=progress[g.id];
    kept.push({...g,firstSeen:local?.firstSeen??previous?.firstSeen??g.firstSeen??now,
      declined:!!local?.declined,seen:local?.seen??previous?.seen??false,saved:local?.saved??previous?.saved??false,
      status:local?.status??previous?.status??'new',statusUpdatedAt:local?.statusUpdatedAt??previous?.statusUpdatedAt??0,contactTier:local?local.contactTier:previous?.contactTier});
  }
  flagHandledDuplicates(progress,kept);
  return kept;
}
