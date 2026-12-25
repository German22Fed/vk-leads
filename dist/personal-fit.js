import {businessProfile} from './business-profile.js?v=11.60';
import {priority} from './lead-priority.js?v=11.60';

// Narrower than the collector's sectors: a sale to a nail artist is not
// evidence that every beauty salon is equally likely to buy.
const niches=[
 ['Ресницы и брови',/ресниц|бров(?:и|ей|ист|ки)|лэшмейк|lash|brows?/u],
 ['Маникюр и педикюр',/маникюр|педикюр|ногт(?:и|ев|ей)|nails?/u],
 ['Парикмахерские',/парикмахер|барбершоп|стрижк|колорист|кератин|(?:окрашивание|наращивание|реконструкция) волос/u],
 ['Косметология и эпиляция',/косметолог|эпиляци|шугаринг|депиляц/u],
 ['Макияж и перманент',/визаж|макияж|перманент|татуаж/u],
 ['Массаж',/массаж/u],
 ['Психология',/психолог|психотерап/u],
 ['Фитнес и танцы',/фитнес|пилатес|йог[аи]|тренер|школа танцев|танцевальная/u],
 ['Ветеринария и уход за животными',/ветеринар|зоопсихолог|грум(?:ер|инг)|кинолог|зоосалон|передержка/u],
 ['Обучение',/репетитор|логопед|языковая школа|онлайн школа|онлайн курсы|школа английского/u],
 ['Недвижимость',/ри[еэ]лтор|недвижимост|ипотек/u],
 ['Право и бухгалтерия',/юрист|адвокат|бухгалтер|юридическ/u],
 ['Съёмка',/фотограф(?: |$)|фотосесси|фотостуд|видеограф/u],
 ['Праздники',/ведущ(?:ий|ая) (?:свадеб|мероприятий)|аниматор|воздушные шары|организация праздников/u],
 ['Мебель и кухни',/мебел|кухн[ия] (?:на заказ|под ключ|от производителя)|шкаф|диван|столешниц|гардеробн/u],
 ['Стройка и отделка',/строительств|ремонт квартир|отделочн|демонтаж|стройматериал|каркасные дома|натяжные потолки|кровельн/u],
 ['Монтаж и бытовые услуги',/электрик|электромонтаж|сантехни|видеонаблюдени|мастер на час|слаботоч|муж на час/u],
 ['Клининг',/клининг|химчистк|уборка квартир|чистка ковр/u],
 ['Автосервис',/авто(?:ремонт|сервис|электрик|мойк|отогрев)|детейлинг|шиномонтаж|тонировк/u],
 ['Перевозки',/грузоперевоз|грузчик|такси|переезды|эвакуатор|перевозк[аи] (?:пассажир|груз)/u],
 ['Кондитеры и выпечка',/торт(?:ы|ик| на|ы на|$)|бенто|кондитер|выпечк|пекарн|десерт|пряник|зефир|cakes?/u],
 ['Кафе и доставка еды',/кофейн|кафе|coffee|ресторан|суши|пицц|доставка (?:еды|роллов)|кейтеринг|шаурм/u],
 ['Цветы и букеты',/цветы|цветочн|флорист|букет/u],
 ['Одежда и пошив',/одежд|шоурум|пошив|ателье|школьная форма|обувь|текстил/u],
 ['Подарки и изделия',/подарк|ручной работы|украшения|свечи|сувенир|изделия из|3d печать/u],
 ['Компьютеры и техника',/сборка пк|компьютер|ремонт (?:телефон|ноутбук|техник)|оргтехник/u],
 ['Туризм и проживание',/турагент|туроператор|экскурси|глэмпинг|база отдыха|гостевой дом|посуточно|отель|гостиниц/u]
].map(([label,re])=>[label,new RegExp('(?:^| )(?:'+re.source+')','u')]);
const norm=value=>String(value||'').toLowerCase().replace(/ё/g,'е').replace(/[^\p{L}\d]+/gu,' ').trim();
const cache=new WeakMap();
export function nicheFor(g){
 const saved=cache.get(g);
 if(saved&&saved.name===g.name&&saved.description===g.description)return saved.label;
 const profile=businessProfile(g);
 const match=s=>niches.find(([,re])=>re.test(s))?.[0];
 const label=match(norm(g.name))||profile.title||match(norm(g.description).slice(0,400))||profile.trade||'Другие';
 cache.set(g,{name:g.name,description:g.description,label});
 return label;
}
const stages=new Set(['sent','replied','interested','client']);
const DAY=86400000;
// Keep the niche at first contact across renames and refreshed snapshots.
// An explicit reset discards the previous outcome.
export function outcomeFields(g,previous){
 if(!stages.has(g.status)||g.demo)return {};
 return {niche:previous?.niche||nicheFor(g),contactAt:previous?.contactAt||g.statusUpdatedAt||0};
}
export function learnNiches(progress,now=Date.now()){
 const buckets=new Map();
 let completed=0,points=0,waiting=0;
 for(const [id,p] of Object.entries(progress)){
  if(!/^[1-9]\d*$/.test(id)||!stages.has(p?.status)||!p.niche||p.demo)continue;
  const name=p.niche;
  if(!buckets.has(name))buckets.set(name,{name,sent:0,pending:0,replies:0,interest:0,clients:0,boost:0});
  const b=buckets.get(name);
  b.sent++;
  if(p.status==='sent'&&p.contactAt>now-DAY){b.pending++;waiting++;continue;}
  if(p.status!=='sent')b.replies++;
  if(p.status==='interested'||p.status==='client')b.interest++;
  if(p.status==='client')b.clients++;
 }
 // Mutually exclusive utility: reply 1, interest 2, order 6.
 const utility=b=>b.replies+b.interest+4*b.clients;
 for(const b of buckets.values()){
  b.sample=b.sent-b.pending;
  if(b.name==='Другие')continue;
  completed+=b.sample;points+=utility(b);
 }
 // Shrink small samples toward the user's baseline. The weak prior also
 // allows learning when all recorded conversations are from a single niche.
 const baseline=(points+4)/(completed+16);
 for(const b of buckets.values()){
  if(b.name==='Другие'||b.sample<3||(!b.clients&&b.replies<2))continue;
  const lift=(utility(b)-b.sample*baseline)/(b.sample+8);
  b.boost=Math.max(0,Math.min(42,Math.round(85*lift)));
 }
 const stats=[...buckets.values()].sort((a,b)=>b.boost-a.boost||b.clients-a.clients||b.replies-a.replies||b.sent-a.sent);
 return {stats,waiting,completed,leaders:stats.filter(b=>b.boost>0),buckets};
}

// The input has already passed time, design, safety and duplicate checks.
// Never mix priority tiers or change the list of selected communities.
export function personalize(ranked,model,now=Date.now()){
 const matches=new Map();
 if(!model.leaders.length)return {rows:ranked,matches};
 const rows=[];
 let segment=[],last='';
 function flush(){
  if(!segment.length)return;
  const original=segment.filter(x=>!x.bonus);
  const preferred=segment.filter(x=>x.bonus).sort((a,b)=>b.rank-a.rank);
  let i=0,j=0;
  while(i<original.length||j<preferred.length){
   // Reserve every fourth slot for discovery when other niches are available.
   const ordinary=i<original.length&&(j===preferred.length||rows.length%4===3||original[i].rank>=preferred[j].rank);
   rows.push((ordinary?original[i++]:preferred[j++]).g);
  }
  segment=[];
 }
 for(const g of ranked){
  const s=priority(g,now),key=s.business+'-'+s.tier;
  if(key!==last){flush();last=key;}
  const b=s.business&&model.buckets.get(nicheFor(g));
  const bonus=b?.boost||0;
  if(bonus)matches.set(g.id,b);
  segment.push({g,rank:s.rank+bonus,bonus});
 }
 flush();
 return {rows,matches};
}
