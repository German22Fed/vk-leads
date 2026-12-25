import test from 'node:test';
import assert from 'node:assert/strict';
import {learnNiches,nicheFor,personalize} from '../dist/personal-fit.js';
import {filterGroups} from '../dist/core.js';
import {rememberProgress,mergeHostedSnapshot,reconcileProgress} from '../dist/feed-performance.js';
const now=Date.UTC(2026,11,25,11),day=86400000;
function lead(id,name,status='new'){
 return {id,name,status,seen:status!=='new',statusUpdatedAt:now-2*day,avatar:false,cover:false,members:2,posts:0,available:true,
 observation:{appearance:{kind:'candidate',from:now-600000,to:now-300000},verdict:'candidate_today'}};
}
const contacts=(name,statuses,start=1)=>statuses.map((status,i)=>lead(start+i,name,status));
const model=rows=>learnNiches(rememberProgress({},rows),now);
const pref={view:'discover',sort:'score',businessOnly:true,period:'1h',dateBasis:'appeared',needsDesign:true};
test('Related terms are grouped without pooling unrelated trades',()=>{
 assert.equal(nicheFor({name:'Nail Studio'}),nicheFor({name:'Маникюр Казань'}));
 assert.notEqual(nicheFor({name:'Наращивание ресниц'}),nicheFor({name:'Ногти'}));
 assert.equal(nicheFor({name:'Bella',description:'Делаю торты на заказ'}),'Кондитеры и выпечка');
 assert.equal(nicheFor({name:'Мебель под заказ',description:'Торт в подарок'}),'Мебель и кухни');
});
test('History uses one outcome per community, even across a rename, refresh or correction',()=>{
 const progress={},g=lead(404,'Маникюр','sent');
 rememberProgress(progress,[g]);
 const [fresh]=mergeHostedSnapshot([g],[lead(404,'Шторы')],progress,now);
 fresh.status='client';fresh.statusUpdatedAt=now;
 rememberProgress(progress,[fresh,fresh]);
 const m=learnNiches(progress,now);
 assert.equal(m.stats.length,1);
 assert.equal(m.stats[0].name,'Маникюр и педикюр');
 assert.equal(m.stats[0].clients,1);
 assert.equal(m.stats[0].sent,1);
 assert.equal(m.stats[0].replies,1);
 assert.equal(m.leaders.length,0);
 fresh.status='new';fresh.statusUpdatedAt++;
 rememberProgress(progress,[fresh]);
 assert.equal(learnNiches(progress,now).stats.length,0);
});
test('No signal from opened, hidden, demo, or recent unanswered contacts',()=>{
 const waiting=lead(10,'Мебель','sent');waiting.statusUpdatedAt=now-day+1;
 const history=rememberProgress({},[...contacts('Ногти',['opened','hidden','new']),{...lead(8,'Мебель','client'),demo:true},waiting]);
 const m=learnNiches(history,now);
 assert.equal(m.waiting,1);assert.equal(m.completed,0);
 assert.equal(learnNiches(history,now+1).completed,1);
 assert.equal(model(contacts('Ногти',['sent','replied','sent'])).leaders.length,0);
});
test('A sale outweighs multiple replies and mass sending cannot win by volume',()=>{
 const m=model([...contacts('Маникюр',['client','sent','sent','sent']),...contacts('Цветы',['replied','replied','replied','sent'],21),
 ...contacts('Мебель',['replied','replied','replied',...Array(55).fill('sent')],31)]);
 assert.equal(m.leaders[0].name,'Маникюр и педикюр');
 assert.ok(m.buckets.get('Цветы и букеты').boost>0);
 assert.equal(m.buckets.get('Мебель и кухни').boost,0);
});
test('Personalization is a permutation of the eligible list with room for exploration',()=>{
 const m=model(contacts('Ногти',['client','interested','sent']));
 const rows=[...Array.from({length:6},(_,i)=>lead(i+10,'Маникюр '+i)),lead(30,'Зоопсихолог'),lead(31,'Мастер на час'),
 lead(34,'Маникюр','sent'),{...lead(40,'Педикюр'),avatar:true,cover:true},{...lead(41,'Ногти'),available:false}];
 const ranked=filterGroups(rows,pref,now);
 assert.equal(ranked.length,8);
 const original=ranked.map(g=>g.id);
 const result=personalize(ranked,m,now);
 assert.equal(result.matches.size,6);
 assert.equal(original[0],31);
 assert.equal(result.rows[0].id,15);
 assert.equal(result.rows[3].id,31);
 assert.deepEqual(new Set(result.rows),new Set(ranked));
 assert.deepEqual(ranked.map(g=>g.id),original);
 assert.deepEqual(personalize(ranked,model([]),now).rows,ranked);
});
test('Commercial evidence outranks a preferred but empty project; replies in another tab apply',()=>{
 const progress=rememberProgress({},contacts('Педикюр',['sent','sent','sent']));
 const change=rememberProgress({},[{...lead(3,'Педикюр','client'),statusUpdatedAt:now}]);
 reconcileProgress(progress,change);
 const m=learnNiches(progress,now);
 assert.equal(m.leaders.length,1);
 const salon=lead(9,'Ногти');
 const active={...lead(12,'Цветы'),description:'Заказать в сообщениях. Прайс 750 ₽.',posts:1,latestPost:now/1000-60};
 assert.equal(personalize(filterGroups([salon,active],pref,now),m,now).rows[0],active);
});

test('Earlier installations recover a niche from a saved card even when local status is newer',()=>{
 const progress={42:{status:'client',statusUpdatedAt:now}};
 const g=lead(42,'Ресницы Казань');
 rememberProgress(progress,[g]);
 assert.equal(progress[42].niche,'Ресницы и брови');
 assert.equal(learnNiches(progress,now).stats[0].clients,1);
});
