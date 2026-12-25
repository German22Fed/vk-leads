import {businessProfile} from './business-profile.js?v=11.60';
// Only evidence flags from the group's own recent posts leave the collector.
const HOUR=3600000;
const normalized=text=>String(text||'').normalize('NFKC').toLowerCase().replace(/ё/g,'е').replace(/\s+/g,' ').slice(0,6000);
const askDesign=/(?:ищем|ищу|нужен|нужна|требуется|кто (?:может|сможет)|посоветуйте|нужно|хотим).{0,52}(?:(?:оформить|оформление|дизайн|обложк[ауи]) (?:для )?(?:наш[а-я]* )?(?:вк|групп|паблик|сообществ)|дизайнера? (?:для )?(?:вк|оформления (?:групп|сообществ)))/u;
export function offerFlags(text){
 const t=normalized(text);
 const unavailable=/(?:не принима[ею][а-я]* (?:пред)?заказ|заказы не принима|заказы временно закрыты|запись (?:временно )?закрыта|записи (?:пока )?нет|нет свободных мест|мест нет|не веду запись|закрылись навсегда)/u.test(t);
 return {
  request:askDesign.test(t)&&!/(?:не (?:нуж|ищ|треб)|уже (?:наш|сдел)|закрыт[ао]? вопрос|вопрос закрыт|поиск окончен|больше не актуально|вам нуж|если (?:вы|вам)|как оформить|помогу оформить)/u.test(t),
  booking:!unavailable&&/(?:есть (?:окошки|окна на|свободные даты)|бронируйте|запишитесь|записаться|записывайтес|вед[еу]м? запись|открыта запись|для записи|запись (?:в (?:лс|сообщения|личн|директ)|по |на (?!стен|страниц|канал)|через)|свободн[а-я]* (?:мест|окош)|свободное время для записи|заброниров|бронирован)/u.test(t),
  orders:!unavailable&&/(?:самовывоз|срок изготовления|выполняем заказы|заказы (?:через|в лс|в сообщения)|на заказ|под заказ|принима[ею][а-я]* (?:пред)?заказ|заказать|для заказа|по вопросам заказа|в наличии|предзаказ|оформить заказ|с доставкой|доставка по|изготовление (?:по|на)|в продаже)/u.test(t),
  services:/(?:бесплатный замер|выезд на замер|под ключ|по предварительной брони|прием заявок|мои услуги|наши услуги|предлагаю услуги|оказыва[ею][а-я]* услуги|выезд (?:по|на дом|мастера)|работаем (?:ежедневно|без выходных|круглосуточно)|принимаю (?:на дому|по адресу)|производство изделий|каталог (?:товаров|и сотрудничество)|связаться.{0,8}\+?\d|для связи.{0,8}\+?\d|график работы|по предварительной записи)/u.test(t)||
   (String(text).split(/[\n•]+/u).filter(line=>/^(?:[-–—✓✔]\s*)?(?:замена|установка|ремонт|переустановка|прошивка|маникюр|педикюр|покрытие|ламинирование|наращивание|банкет|фуршет|гастробокс|выездн|укладка|стрижка|окрашивание|макияж|монтаж|доставка|чистка|массаж)/iu.test(line.trim())).length>=2),
  price:/(?:прайс|стоимость (?:услуг|от|за)|цен[аы] (?:от|за)|\d\s*(?:₽|руб(?:л|\.|$|\s)))/u.test(t),
  contact:/(?:пишите|пиши |обращайтесь|связаться|связи|заявк[уи]|заказ[аы]?|запис[ьи]).{0,35}(?:личк|личн[а-я]* сообщен|сообщения|директ|[\s.]лс(?:\s|$|[.,!]))|vk\.me\//u.test(t),
  launch:/(?:открываем запись|старт продаж|начинаю принимать|скидка первым|мы открылись|скоро открытие|скоро открываемся|открытие (?:салона|магазина|студии)|первым клиентам|открываю запись|запуск продаж)/u.test(t)
 };
}
export function inspectBusinessPosts(id,items,now){
 const flags=offerFlags('');
 let latest=0;
 for(const p of items){
  if((p.owner_id??p.to_id)!==-id||p.from_id!==-id||p.copy_history?.length||p.post_type&&p.post_type!=='post'||!Number.isFinite(p.date)||p.date*1000>now||p.date*1000<now-24*HOUR)continue;
  const found=offerFlags(p.text);
  for(const key of Object.keys(flags))flags[key] ||= found[key];
  latest=Math.max(latest,p.date*1000);
 }
 return {...flags,version:2,latest:latest||null};
}
const cache=new WeakMap();
function profile(g){
 const saved=cache.get(g);
 if(saved&&saved.name===g.name&&saved.description===g.description)return saved.data;
 const data=offerFlags((g.name||'')+'\n'+(g.description||''));
 cache.set(g,{name:g.name,description:g.description,data});
 return data;
}
export function priority(g,now=Date.now()){
 const title=profile(g),wall=g.businessPosts,biz=businessProfile(g);
 const own=wall?.latest>0&&wall.latest<=now&&now-wall.latest<=24*HOUR;
 const has=k=>title[k]===true||(own&&wall[k]===true&&(k!=='booking'||wall.version===2));
 const a=g.observation?.appearance;
 const age=now-a?.from,windowSize=a?.to-a?.from;
 const recent=age>=0&&age<=HOUR?24:age>HOUR&&age<=3*HOUR?19:age>3*HOUR&&age<=6*HOUR?11:0;
 const request=has('request'),booking=has('booking'),order=has('orders'),price=has('price'),contact=has('contact');
 const opportunity=g.cover===false||g.avatar===false;
 const active=g.posts>0&&(own||g.latestPost>0&&g.latestPost*1000<=now&&now-g.latestPost*1000<=24*HOUR);
 const ready=!!(g.avatar||booking&&(price||contact)||order&&(price||contact)||g.description?.trim().length>=35||active||request);
 const sale=booking||order||has('services')||price&&contact||has('launch')&&(contact||active);
 const named=!!biz.title||biz.more;
 const specific=named||!!biz.trade&&(biz.direct||biz.commercial||sale||biz.businessId);
 const corroborated=(active||biz.direct||biz.businessId||price||contact||has('launch'))&&sale;
 const business=!!(g.canMessage!==false&&!biz.hardNoise&&(request||
   (!biz.editorial||sale&&(contact||price))&&(specific||corroborated||biz.businessId&&biz.commercial||biz.commercial&&sale)));
 const reasons=[];
 let value=0;
 function add(test,points,reason){if(test){value+=points;reasons.push(reason);}}
 add(request,42,'В тексте есть признаки запроса на оформление');
 add(booking,17,'Есть запись или бронирование');
 add(order,16,'Есть заказы или товары в продаже');
 add(has('services'),12,'Услуги или контакты для связи');
 add(price,9,'Указаны цены или прайс');
 add(contact,9,'Предлагают связаться в сообщениях');
 add(has('launch'),10,'Есть упоминание открытия');
 add(biz.direct&&!has('services'),8,'В описании указаны услуги или производство');
 add(specific,6,biz.trade||'Указана специализация');
 add(active,own?15:10,own?'Есть собственные публикации за сутки':'Есть публикации за сутки');
 add(g.cover===false,15,'Нет обложки');
 add(g.avatar===false,5,'Нет аватара');
 add(g.avatar===true&&!g.cover,5,'Уже установлен аватар');
 add(g.canMessage===true,8,'VK подтверждает доступность сообщений');
 add(g.members>=2&&g.members<=150,4,'Аудитория начала расти');
 add(recent,recent,age<=HOUR?'Переход ID за последний час':'Недавнее появление ID');
 if(age>=12*HOUR)value-=8;
 if(windowSize>HOUR)value-=10;
 if(!ready)value=Math.min(value,19);
 if(!opportunity&&!request)value=Math.min(value,28);
 if(!booking&&!order&&!price&&!contact&&!request&&!has('launch')&&!has('services'))value=Math.min(value,45);
 const strong=request||booking||order||has('services')||price&&(active||contact)||has('launch')&&active;
 const transaction=booking||order||price&&contact;
 const engaged=active||contact||price||biz.direct||has('launch')||g.avatar&&g.description?.trim().length>=35;
 const focus=!!(business&&opportunity&&ready&&(request||strong&&engaged&&(transaction||biz.direct||specific||price&&contact))&&
  (!a||age>=0&&age<=24*HOUR&&a.to<=now&&windowSize>=0&&windowSize<=HOUR));
 if(g.canMessage===false){value=0;reasons.unshift('Сообщения закрыты');}
 // Keep price, contact and independent owner posts useful even when display scores reach 100.
 const intent=(specific?12:0)+(transaction?11:0)+(price?5:0)+(contact?8:0)+(has('launch')?10:0)+(own&&active?8:0);
 const rank=value+intent+(business?15:0)+(age>=0&&age<3*HOUR?15:0);
 const tier=g.canMessage===false?'closed':focus?(request?'request':'focus'):ready?'review':'early';
 const suggestion=g.cover===false&&g.avatar===false?'Обложка и аватар':g.cover===false?'Обложка':g.avatar===false?'Аватар':'Проверьте оформление';
 const angle=booking?'как записаться':order?'как сделать заказ':price?'где посмотреть цены':'как связаться с вами';
 return {tier,focus,business,trade:biz.trade,rank,value:Math.max(0,Math.min(100,value)),reasons,suggestion,angle};
}
const tiers={request:4,focus:3,review:2,early:1,closed:0};
// Prioritise missing artwork without changing the commercial score. A blank
// profile is not itself a sign that the owner accepts orders or wants design.
function launchBand(g,now){
 const a=g.observation?.appearance;
 if(g.canMessage===false)return 4;
 if(g.avatar!==false||!a||!Number.isFinite(a.from)||!Number.isFinite(a.to)||
    a.to>now||a.from>a.to||a.to-a.from>HOUR)return 3;
 if(now-a.from<=HOUR)return 0;
 if(now-a.from<=3*HOUR)return 1;
 return 3;
}
export function sortProspects(rows,now,launchesFirst=false){
 const ranks=new Map(rows.map(g=>[g,priority(g,now)]));
 return rows.sort((a,b)=>{
   const x=ranks.get(a),y=ranks.get(b);
   if(launchesFirst){
     const left=launchBand(a,now),right=launchBand(b,now);
     if(left!==right)return left-right;
     if(left<3)return Number(b.cover===false)-Number(a.cover===false)||
       b.observation.appearance.to-a.observation.appearance.to||b.id-a.id;
   }
   return Number(y.business)-Number(x.business)||tiers[y.tier]-tiers[x.tier]||y.rank-x.rank||y.value-x.value||
     (b.observation?.appearance?.to||0)-(a.observation?.appearance?.to||0)||b.id-a.id;
 });
}
export function shortIntro(g){
 const {angle}=priority(g);
 const offer=g.avatar===false&&g.cover===false?'предложить аватар и обложку в едином стиле, чтобы сразу было видно, '+angle:g.cover===false?'предложить вариант обложки, чтобы сразу было видно, '+angle:g.avatar===false?'подобрать аватар в стиле вашей обложки':'показать идею для оформления страницы';
 return 'Здравствуйте! Я Герман из GRM Studio. Для сообщества «'+String(g.name||'').trim()+'» могу '+offer+'. Оформление стоит 1 500 ₽, оплата после выполнения работы. Показать пример?';
}
export function resultsByTrade(rows){
 const groups=new Map();
 for(const g of rows){
  if(!['sent','replied','interested','client'].includes(g.status))continue;
  const trade=businessProfile(g).trade||'Другие';
  const stats=groups.get(trade)||{trade,sent:0,replied:0,clients:0};
  stats.sent++;
  if(g.status!=='sent')stats.replied++;
  if(g.status==='client')stats.clients++;
  groups.set(trade,stats);
 }
 return [...groups.values()].sort((a,b)=>b.clients-a.clients||b.replied-a.replied||b.sent-a.sent);
}
export function responseStats(rows){
 const result={focus:{sent:0,answers:0,interest:0,clients:0},other:{sent:0,answers:0,interest:0,clients:0}};
 for(const g of rows){
  if(!['sent','replied','interested','client'].includes(g.status)||!['focus','other'].includes(g.contactTier))continue;
  const bucket=result[g.contactTier];
  bucket.sent++;
  if(g.status!=='sent')bucket.answers++;
  if(['interested','client'].includes(g.status))bucket.interest++;
  if(g.status==='client')bucket.clients++;
 }
 return result;
}
