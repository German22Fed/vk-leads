// Compare like with like. Keep only the first-contact feature codes, never post text.
import {offerFlags} from './lead-priority.js?v=11.60';
const DAY=86400000;
export function clientSignals(g,now=Date.now()){
 const text=(g.name||'')+'\n'+(g.description||'');
 const f=offerFlags(text);
 const w=g.businessPosts;
 const own=w?.latest>0&&w.latest<=now&&now-w.latest<=DAY;
 const has=k=>f[k]||!!(own&&w[k]===true&&(k!=='booking'||w.version===2));
 const sale=has('booking')?'booking':has('orders')?'orders':has('services')||has('price')&&has('contact')?'services':'unknown';
 const art=g.cover===false&&g.avatar===false?'both':g.cover===false?'cover':g.avatar===false?'avatar':'unknown';
 const active=own||g.latestPost>0&&g.latestPost*1000<=now&&now-g.latestPost*1000<=DAY;
 const a=g.observation?.appearance;
 const recent=a&&a.from<=a.to&&a.to<=now&&a.to-a.from<=3600000&&now-a.from<=10800000;
 const launch=!!(recent&&has('launch'));
 const segment=sale+':'+art;
 const reachable=g.canMessage===true;
 // Reward concrete opportunities and a way to reply. Missing information alone is weak.
 const competitor=!has('request')&&/(?:аниме[- ]?эдит|заказы на эдиты|дизайнер (?:вк|сообществ)|оформляю (?:группы|сообщества)|дизайн (?:для )?(?:сообществ|групп вк)|продвижение треков)/iu.test(text);
 const started=recent&&art!=='unknown'&&sale!=='unknown';
 const score=(competitor?-65:0)+(started?13:0)+(reachable?15:0)+(launch?14:0)+(art!=='unknown'&&sale!=='unknown'?10:0)+
   (active&&sale!=='unknown'?6:0)+(has('price')&&has('contact')?6:0)+(recent&&art==='both'?5:0);
 return {segment,score,reachable,launch,active,started,competitor};
}
export function learnSegments(progress,now=Date.now()){
 const groups=new Map();
 let total=0,sum=0;
 for(const [id,p] of Object.entries(progress)){
  if(!/^[1-9]\d*$/.test(id)||!p?.segment||p.demo||!['sent','replied','interested','client'].includes(p.status))continue;
  if(p.status==='sent'&&(!p.contactAt||p.contactAt>now-DAY))continue;
  const utility=p.declined?-1:({sent:0,replied:1,interested:3,client:7})[p.status];
  const b=groups.get(p.segment)||{count:0,sum:0,wins:0};
  b.count++;b.sum+=utility;if(utility>0)b.wins++;
  groups.set(p.segment,b);total++;sum+=utility;
 }
 const baseline=(sum+4)/(total+16);
 for(const b of groups.values()){
  const lift=(b.sum-baseline*b.count)/(b.count+12);
  b.adjust=b.count<5?0:Math.max(-15,Math.min(b.wins>=2?20:0,Math.round(lift*32)));
 }
 return groups;
}
