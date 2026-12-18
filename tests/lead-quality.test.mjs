import test from 'node:test';
import assert from 'node:assert/strict';
import {isLeadFitGroup,isAdultGroup,hasAdultText,CONTENT_FILTER_VERSION} from '../dist/vk-data.js';
import {DEFAULT_TEMPLATE,migrateOfferPrice,messageFor,dialogUrl,filterGroups} from '../dist/core.js';
import {mergeHostedSnapshot,rememberProgress,reconcileProgress} from '../dist/feed-performance.js';
import {uniqueLeads} from '../dist/lead-identity.js';

test('Price migration preserves custom text and links; every message path uses 1500',()=>{
 for(const price of ['2 000 ₽','2000 рублей','2\u00a0000 руб.','2\u202f000 р.']){
  const text=migrateOfferPrice('Здравствуйте {name}! Стоимость '+price+'\nhttps://vk.ru/grm_studio');
  assert.ok(text.includes('1 500 ₽'));assert.ok(text.endsWith('https://vk.ru/grm_studio'));
  assert.equal(new URL(dialogUrl({id:42},messageFor({name:'Анна'},text))).searchParams.get('msg'),text.replace('{name}','Анна'));
 }
 assert.ok(DEFAULT_TEMPLATE.includes('1 500 ₽'));assert.ok(!DEFAULT_TEMPLATE.includes('2 000'));
 assert.equal(migrateOfferPrice('Особый текст: 1500 ₽'), 'Особый текст: 1500 ₽');
 assert.equal(migrateOfferPrice('Сайт 12 000 ₽'),'Сайт 12 000 ₽');
});

test('Observed irrelevant names and competing designers do not pass through descriptions',()=>{
 for(const name of ['Тёплый свет в окне твоего дома','Уютная кухня с запахом ванили','Звонкий смех подруги по телефону','Пряный запах свежемолотого кофе','Проверь подарок к завтра','Подарок уже готов к проверке','Учебный проект_n8n','Разно (поездки, путешествия и т.п.)','Ева| Дизайн','Дизайн | СММ | Логотипы | Вывески | ПЛАТИМА','Детские песни','FREE BIRD Официальное сообщество','Заметки на кухне','я и мои детские куклы','б вин рам','Ольга Голякова. Метод мягких изменений']){
  assert.equal(isLeadFitGroup({id:1,name}),false,name);
 }
 for(const name of ['Учебный проект_n8n','Ева| Дизайн','Проверь подарок к завтра'])assert.equal(isLeadFitGroup({id:1,name,description:'Мебель на заказ, услуги по изготовлению кухни'}),false,name);
 for(const name of ['Йони массаж | Краснодар','Lingam massage'])assert.equal(isAdultGroup({name}),true,name);
});

test('Commercial niches survive contextual noise and descriptions recover real brands',()=>{
 for(const name of ['Ресницы Анны','Психолог Мария','Мебель на заказ','Дизайн интерьера Мария','Дизайн ногтей Анна','Музыкальная школа Гармония','Уроки музыки и вокала','Игрушки из фетра Калуга','Вязаные игрушки крючком','Мыло ручной работы','Свечевар Екатерина','Металлические изделия на заказ','Памятники на заказ','Секонд хенд Бренд Зона','Air Beauty','Груминг кошек','Картины на заказ'])assert.equal(isLeadFitGroup({id:1,name}),true,name);
 for(const description of ['Изготавливаем металлические изделия на заказ','Печать на холсте. Стоимость от 500 рублей','Грузоперевозки. Заказать доставку','Игрушки из фетра, прайс в закрепе'])assert.equal(isLeadFitGroup({id:1,name:'Алина',description}),true,description);
 assert.equal(isLeadFitGroup({id:1,name:'Мама',description:'Мебель на заказ'}),false);
 assert.equal(isLeadFitGroup({id:1,name:'Магазин игры'}),false);
});

const description='Собственная мастерская. Изготавливаем мебель по вашим размерам, доставка и установка. Запись на замер по телефону.';
test('Spaced adult-word detection cannot swallow Cyrillic sentences; obsolete false positives are rechecked',()=>{
 assert.equal(hasAdultText(description),false);
 assert.equal(hasAdultText('п о р н о'),true);
 assert.equal(isLeadFitGroup({id:1,name:'Мебель на заказ',description,contentSafety:{version:1,blocked:true}}),true);
 assert.equal(isLeadFitGroup({id:1,name:'Мебель на заказ',description,contentSafety:{version:CONTENT_FILTER_VERSION,blocked:true}}),false);
});
const row=(id,extra={})=>({id,name:'Мебель «Уют»',city:'Москва',description,status:'new',collectorFeed:true,...extra});
test('Duplicates with different IDs collapse only with matching name, city and detailed description',()=>{
 const rows=[row(1),row(1),row(2),row(3,{city:'Тула'}),row(4,{description:'Другая компания'}),row(5,{description:''}),row(6,{description:''})];
 assert.deepEqual(uniqueLeads(rows).map(g=>g.id),[1,3,4,5,6]);
 assert.equal(filterGroups(rows,{view:'discover'}).length,5);
});
test('Handled duplicate remains handled after absence, reload and a new ID',()=>{
 const progress=rememberProgress({},[row(1,{status:'sent',seen:true})]);
 const refreshed=mergeHostedSnapshot([], [row(2),row(2),row(3,{city:'Тула'})],JSON.parse(JSON.stringify(progress)));
 assert.equal(refreshed.length,2);assert.equal(refreshed[0].status,'new');assert.equal(refreshed[0].handledDuplicate,true);
 assert.deepEqual(filterGroups(refreshed,{view:'discover'}).map(g=>g.id),[3]);
});
test('Name grouping applies after filtering, keeps distinct cities and can be turned off',()=>{
 const a=row(11,{description:'',canMessage:false}),b=row(12,{description:'',canMessage:true}),c=row(13,{city:'Тула',canMessage:true});
 const f={view:'discover',groupNames:true,sort:'new'};
 a.firstSeen=30;b.firstSeen=20;c.firstSeen=10;
 assert.deepEqual(filterGroups([a,b,c],f).map(g=>g.id),[11,13]);
 assert.deepEqual(filterGroups([a,b,c],{...f,canMessage:true}).map(g=>g.id),[12,13]);
 assert.equal(filterGroups([a,b,c],{...f,groupNames:false}).length,3);
 assert.equal(filterGroups([row(1,{avatar:true,cover:true,posts:2})],{...f,exact:true,needsDesign:true}).length,1);
});
test('A stale tab cannot overwrite a newer handled status; an explicit newer reset can',()=>{
 const progress={},stale=row(1,{statusUpdatedAt:10});
 reconcileProgress(progress,{1:{status:'sent',seen:true,saved:false,statusUpdatedAt:20}});
 rememberProgress(progress,[stale]);assert.equal(stale.status,'sent');assert.equal(progress[1].status,'sent');
 stale.status='new';stale.seen=false;stale.statusUpdatedAt=30;rememberProgress(progress,[stale]);
 reconcileProgress(progress,{1:{status:'sent',statusUpdatedAt:20}});assert.equal(progress[1].status,'new');
});

test('Handling a lead immediately hides its clone without inventing a sent message for it',()=>{
 const rows=[row(1),row(2,{seen:true})],progress={};
 rows[0].status='sent';rememberProgress(progress,rows);
 assert.equal(filterGroups(rows,{view:'discover'}).length,0);
 assert.deepEqual(filterGroups(rows,{view:'pipeline'}).map(g=>g.id),[1]);
 rows[0].status='new';rememberProgress(progress,rows);
 assert.equal(filterGroups(rows,{view:'discover'}).length,1);
});

test('Place names, school pages, gift bait and photo archives do not qualify on weak words alone',()=>{
 for(const name of ['Встречи | Курск','Наша Екатериновка: история села в фотографиях','Род. Комитет. Школа','Тверь в курсе','Завтра твой праздник, и сумма уже ждёт','2,4 класс заборье','Всё про компьютеры','Книга к чаю','Утренний чай с душистой лесной мятой'])assert.equal(isLeadFitGroup({id:1,name}),false,name);
 for(const name of ['Фотограф Анна','Кухни Эконом','Клуб танцев','Организация праздников','Окна в Туле','Курсы английского','Турагентство Ветер','Праздники под ключ'])assert.equal(isLeadFitGroup({id:1,name}),true,name);
});

import {feedOutcome,syncFeedCount,suppressEmptyClones} from '../dist/hosted-feed.js';
test('Non-business uses of furniture and centre, role-play and resale noise are not leads',()=>{
 for(const [name,category] of [
   ['Диванная аналитика','Sports'],['Валера на Диване | ВНД','Humor'],['Новый Центральный округ','Public page'],
   ['Cristalick Rp Центральный округ','Games and\u00a0Gaming'],['Магазин услуг RP','Games and Gaming'],
   ['Сервис: продать лекарства','Public page'],['Инди-студия игр','Games and Gaming']
 ])assert.equal(isLeadFitGroup({id:42,name,category}),false,name);
 for(const [name,category] of [
   ['Служба доставки курьером','Public page'],['Аренда игровых приставок и VR','Games and Gaming'],
   ['Центральная Мойка самообслуживания!','Professional Services'],['Ремонт и дизайн ваших квартир и домов','Professional Services'],
   ['Стрижки 500 рублей!!! Окрашивание','Professional Services'],['Сладости от Миланы','Cooking and Food'],
   ['Покраска авто в Пензе','Professional Services'],['Изделия из эпоксидной смолы','Arts and Crafts'],
   ['Мебельный центр','Public page'],['Диваны на заказ','Public page'],
   ['Маникюр | Центральный округ','Beauty and health'],['Одежда для собак, Екатеринбург','Animals'],
   ['Химчистка пятен на диване','Professional services']
 ])assert.equal(isLeadFitGroup({id:42,name,category}),true,name);
});
test('Empty repeated shells are screened across periods while real updates and local shops survive',()=>{
 const group={name:'Служба доставки курьером!',members:1,city:'Город не указан',description:'',posts:0};
 const repeated=Array.from({length:6},(_,id)=>({...group,id:id+1}));
 repeated[3].name='СЛУЖБА ДОСТАВКИ КУРЬЕРОМ';
 assert.equal(suppressEmptyClones(repeated.slice(0,4)).length,4);
 assert.equal(suppressEmptyClones(repeated).length,0);
 repeated[3].posts=1;
 const real=[{...group,id:10,description:'Доставка еды по городу'},{...group,id:11,city:'Пенза'},{...group,id:12,members:14}];
 assert.deepEqual(suppressEmptyClones([...repeated,...real]).map(g=>g.id),[4,10,11,12]);
 assert.equal(suppressEmptyClones(repeated.map(g=>({...g,name:'Маникюр'}))).length,6);
 assert.equal(suppressEmptyClones(repeated.map(g=>({...g,id:3}))).length,6);
});
test('Live count follows period changes before refresh and preserves collector errors',()=>{
 const state=feedOutcome({status:'ok',groups:[{},{}],updatedAt:Date.now()},0);
 const elements={cloudStatus:{textContent:state.message},searchFeedback:{textContent:state.title+'. '+state.message}};
 const root={getElementById:key=>elements[key]};
 for(const count of [28,54,0]){
   syncFeedCount(count,root);
   for(const el of Object.values(elements))assert.ok(el.textContent.includes('фильтрами: '+count+'. Всего в общей ленте: 2.'));
 }
 elements.cloudStatus.textContent='Ошибка 500';
 syncFeedCount(5,root);
 assert.equal(elements.cloudStatus.textContent,'Ошибка 500');
});

test('Neighbourhood listings and one-off personal sales are not business offers',()=>{
 const fit=(name,description)=>isLeadFitGroup({id:42,name,description});
 assert.equal(fit('Гатчина родимая','Новости района. Барахолка. Услуги. Попутчики. Недвижимость.'),false);
 assert.equal(fit('Нажмите для информации','Продается все. Комбинезон, звонить по телефону.'),false);
 assert.equal(fit('Студия Москвы','Заказать изготовление и монтаж пластиковых окон'),true);
 assert.equal(fit('Магазин мебели','Доставка по всему городу. Отдам даром образцы тканей.'),true);
 assert.equal(fit('Школа вокала','Запись на уроки'),true);
});
