import {businessProfile} from './business-profile.js?v=11.60';
import {offerFlags} from './lead-priority.js?v=11.60';
export const cleanGroupName = row => typeof row?.name === 'string' ? row.name.trim() : '';
export const hasGroupName = row => cleanGroupName(row).length > 0;

// Text screening is shared by the collector and the UI. It deliberately does
// not claim to classify photos/videos, or treat a medical topic as pornography.
export const CONTENT_FILTER_VERSION = 2;
const normalizeContent = text => String(text || '').normalize('NFKC').toLowerCase()
  .replace(/[\u200b-\u200f\u2060\ufeff]/g, '').replace(/ё/g, 'е');
const adultPatterns = [
  /(?:йони|yoni|лингам|lingam)[\s\S]{0,40}(?:массаж|massage)|(?:массаж|massage)[\s\S]{0,40}(?:йони|yoni|лингам|lingam)/u,
  /порн|эрот|хентай|хент(?:а|э)й|порнуха|онлифанс|онлифа(?:н|нс)/u,
  /(?:^|[^\p{L}])(?:porn\w*|erotic\w*|adult|hentai|xxx|nsfw|onlyfans|xvideos|pornhub|xhamster|redtube)(?=$|[^\p{L}])/u,
  /(?:^|[^\p{L}])(?:секс(?:а|ом)?|sex)(?=$|[^\p{L}])|(?:секс|sex)[_-]?(?:видео|video|chat|чат|услуг|знакомств|фото|онлайн|online|шоп|shop)/u,
  /интим[\s_-]*(?:услуг|знакомств|массаж|встреч|фото|видео)|эскорт|проститут|нюдс|обнажен|голые\s+(?:девуш|женщ|парн)|слив[ыа]?\s+(?:девуш|интим|модел)|вебкам|webcam\s*(?:model|girl|sex)/u,
  /(?:^|[^\p{L}])(?:bdsm|бдсм|разврат|похоть|фетиш)(?=$|[^\p{L}])/u
];
export function hasAdultText(text) {
  const value = normalizeContent(text)
    .replace(/сексолог[а-я]*|сексопатолог[а-я]*|сексуальн[а-я]*\s+(?:здоров[а-я]*|образован[а-я]*)/gu, '');
  if(adultPatterns.some(pattern => pattern.test(value)))return true;
  // Common mixed alphabet and spaced spellings, with boundaries to avoid
  // matching fragments in normal business names.
  return /(?:^|[^\p{L}])(?:[пn][^\p{L}\p{N}]*[оo0][^\p{L}\p{N}]*[рp][^\p{L}\p{N}]*[нh][^\p{L}\p{N}]*[оo0]|p[^\p{L}\p{N}]*[оo0][^\p{L}\p{N}]*r[^\p{L}\p{N}]*n|[эe][^\p{L}\p{N}]*[рp][^\p{L}\p{N}]*[оo0][^\p{L}\p{N}]*[тt])(?=$|[^\p{L}])/u.test(value);
}
const adultCache=new WeakMap();
export function isAdultGroup(row) {
  if(!row||typeof row!=='object')return false;
  const values=[row.name,row.description,row.activity,row.category,row.status_text,row.contentSafety?.blocked,row.contentSafety?.version];
  const cached=adultCache.get(row);
  if(cached&&values.every((v,i)=>v===cached.values[i]))return cached.result;
  const result=(row.contentSafety?.blocked===true&&(row.contentSafety.version===undefined||row.contentSafety.version===CONTENT_FILTER_VERSION))||values.slice(0,5).some(hasAdultText);
  adultCache.set(row,{values,result});return result;
}
export function inspectContent(row, items = []) {
  const texts=[];
  const visit=(post,depth=0)=>{
    if(!post||depth>2)return;
    texts.push(post.text);
    for(const a of post.attachments||[]) {
      const media=a[a.type];texts.push(media?.title,media?.description,media?.text);
    }
    for(const original of post.copy_history||[])visit(original,depth+1);
  };
  items.forEach(post=>visit(post));
  const metadata=[row?.name,row?.description,row?.activity,row?.category].some(hasAdultText);
  const posts=texts.some(hasAdultText);
  return {version:CONTENT_FILTER_VERSION,blocked:metadata||posts,reason:metadata?'adult_metadata':posts?'adult_posts':null};
}

// VK can return a lightweight placeholder for a removed or unavailable public
// page. It may have no `deactivated` flag and a literal name such as
// "delete", so checking only for a non-empty name would create fake cards.
const deletedNames = new Set([
  'delete', 'deleted', 'removed', 'blocked',
  'удалено', 'удалён', 'удаленная страница', 'удалённая страница',
  'страница удалена', 'сообщество удалено'
]);
export const isDeletedMarker = row => {
  const name = cleanGroupName(row).toLowerCase().replace(/\s+/g, ' ');
  const rawStatus = row?.deactivated;
  const deactivated = typeof rawStatus === 'string' ? rawStatus.trim().toLowerCase() : '';
  return (typeof rawStatus === 'string' ? deactivated.length > 0 : rawStatus === true || (Number.isFinite(rawStatus) && rawStatus !== 0)) || deletedNames.has(name);
};
export const isUsableGroup = row => Number.isSafeInteger(row?.id) && !isDeletedMarker(row) && hasGroupName(row);
const unsupportedScripts = /[\u3040-\u30ff\u3400-\u9fff\uac00-\ud7af]/u;
const supportedLetters = /[A-Za-zА-Яа-яЁё]/u;
export const isClientFitName = row => {
  const name = cleanGroupName(row);
  if (!name || unsupportedScripts.test(name)) return false;
  const letters = [...name].filter(ch => /\p{L}/u.test(ch));
  if (letters.length < 2) return false;
  return letters.filter(ch => supportedLetters.test(ch)).length / letters.length >= 0.7;
};
// Broad commercial vocabulary used for the lead feed. It intentionally covers
// local businesses, experts and personal brands while keeping technical,
// gaming and meaningless names out of the sales queue.
const leadMarkers = [
  'садовые растения','питомник растений','магазин растений','ириски ручной работы','сладости ручной работы','откачка септиков','откачка ям','откачка канализации','откачка выгребных','ассенизатор',
  'постельное белье','белье для сна','пошив белья','подушки и белье','ортопедические подушки','домашний текстиль','текстиль для сна','ателье штор','перетяжка диванов','кухни под ключ','кухни по размерам','мебельщик','столешниц','распил лдсп','корпусная мебель','изделия из фанеры','изделия из гипса','изделия из кожи','кожевенная мастерская','вязаные игрушки','интерьерные свечи','вещи ручной работы','игрушки ручной работы',
  'автошкол','автоинструктор','инструктор по вождению','выездной механик','обслуживание авто','ремонт ходовой','автоэлектрик','сход развал','выездной шиномонтаж','эвакуатор','демонтажные работы','демонтаж под ключ','укладка плитки','плиточник','мелкий ремонт','бурение скважин','установка котлов','промывка отопления','гаражные ворота','заборы и навесы','обшивка балконов','остекление','аренда спецтехники','прокат инструмента',
  'real estate','подбор квартир','продажа квартир','сдаю квартиру','квартиры посуточно','домик посуточно','домики в аренду','баня в аренду','база отдыха','загородный комплекс','бронь домиков','глэмпинг','глемпинг','бизнес-клуб','подготовка к егэ','подготовка к огэ','егэ огэ','уроки английского','учитель английского','педагог по вокалу','занятия по вокалу','детские квесты','дед мороз и снегурочка','дед мороз на дом','новогодние поздравления на дому','фотозон','фотобудк','шары с доставкой','воздушные шары','сладкие боксы','торты на заказ','домашние полуфабрикаты','домашние пельмени','бенто-торт','шоколад ручной работы','клубника в шоколаде',
  'лешмейк','lashmaker','lash studio','ламинирование ресниц','долговременная укладка','брови и ресницы','окрашивание и стрижки','выпрямление волос','восстановление волос','афроплетение','плетение кос','перманентный макияж','прокол ушей','восковая депиляция','лазерная эпиляция','косметолог-эстетист','лимфодренаж','массаж лица','груминг','груммер','стрижка собак','одежда для собак','зоотовар','кинолог','зоонян',
  'стрижк','окрашивание волос','окрашивания волос','окрашивание бровей','окрашивание ресниц','сладости от','бенто торты','чизкейки на заказ','изделия из эпоксидной смолы','изделия из смолы','авторские вещи для дома','мастерская декора',
  'мойка самообслуживания','мойка автомобилей','покраска авто','покраска кузова','автокраск','авто краски','авто с гарантией','выкуп битых авто','продажа авто','авто под заказ','автоподбор','ремонт коробок передач',
  'гастробокс','изделия из меха','шубы из','химическая завивка','выездные фуршеты','банкетный зал','прикорневой объем','наращивание волос','завивка волос','холодное восстановление','визажист','косметич','парфюмер','парфюм','леш мастер','ламинирование бровей','бровист','лэшмейк','мастер депиляции','бьюти коворкинг',
  'бюро переводов','конные прогулки','верховая езда','передержка животных','выгул собак','зоогостиниц','грумер','прокат костюмов','пошив на заказ','плетение из ротанга','изделия из ротанга','мастер ротанга','выпечк','пироги','пирожки','моти на заказ','фуршет','домашняя кулинария','сыровар','авторские украшения','подарочные корзины','портреты на заказ',
  'оконные конструкции','окна под ключ','промывка','прочистка канализации','откачка септиков','промышленный альпинизм','механизированная штукатурка','перетяжка мебели','погрузчик','штабелер','развал схождение','автозапчаст','выездная диагностика','выкуп авто','малярные работы','изготовление ключей','сборка мебели','пескоструй','порошковая покраска','мотосервис','проектирование домов','строим дома','заборы под ключ',
  'террасная доска','пиломатериал','столяр','металлоконструкц','изделия из дерева','окна пвх','оконн','дверн','двери','огражден','заборы','турфирм','турагент','авторские туры','организация праздников','праздники под ключ','аниматор','праздничное агентство','фотоуслуг','фото на документы','фотосесс','юридическ','шиномонтаж','спецодежд','автомеханик','мягкая мебель','лэш','лешмейкер','наращивание','студия загара','моментальный загар','прическ','электромонтаж','авто-школа','частный детский сад','частного детского сада','уроки музыки','сувенир','подарочные боксы','трикотаж','одежда на заказ',
  'металлоиздел','металлические изделия','памятник','мемориальн','гранит','ритуальн','секонд хенд','second hand','мыло ручной работы','свечевар','вязан','игрушки из фетра','картины на заказ','портрет на заказ','пасек','мед на продажу','сухой туман','апартамент','посуточно','продюсер','мониторинг транспорта',
  'реснич','ресенниц','лешмейкер','лэшмейкер','lash','nails','ногт','нейл','шугаринг','колорист','кератин','ботокс волос','афрокос','косоплет','трихолог','брадобрей',
  'мыловар','свечи','аромасвеч','керамик','гончар','ювелир','бижутер','handmade','hand made','хендмейд','хэндмейд','швея','вышивк','подарочные наборы',
  'автокондиционер','автостекл','автозвук','кузовной','диагностика авто','ремонт обуви','ремонт часов','ремонт телефонов','чистка ковров','дезинсекц','дезинфекц','прачеч','заточка',
  'садовник','саженц','рассад','питомник растений','теплиц','газон','брусчат','тротуарн','земляные работы','спецтехник','вывоз мусора','алмазное бурение',
  'психиатр','нейропсихолог','арт-терап','семейный психолог','медиатор','страхован','оценщик','кадастр','геодез','сертификац','таможенн','логист','сметчик','архитектор',
  'печенье','пряник','зефир','чизкейк','бенто','капкейк','шоколад','пастила','полуфабрикат','пельмен','вареник','рыбный магазин','сухофрукт','орехи','мед на заказ',
  'студия растяжки','стретчинг','аквааэробик','студия вокала','уроки гитары','уроки фортепиано','уроки рисования','художественная студия','школа вокала','школа танцев',
  // Additional specific services and common English business names.
  'груминг','зоосалон','зоомагазин','передержк','кинолог','автоэлектрик','автоподбор','детейлинг','детейлинг-центр','эвакуатор','автошкол','тонировк','полировк','грузоперевоз','грузчик','переезд','ателье','пошив','вязание на заказ','гравировк','типограф','полиграф','флорист','букет','шарик','аэродизайн','баня','сауна','глэмпинг','кемпинг','печи','забор','ворота','роллет','жалюзи','бурение','скважин','септик','каменщик','плиточник','муж на час','печать','оцифровк','реставрац','перетяжк','обивк','подиатр','подолог','нутрициолог','остеопат','йога','студия вокала','школа музыки','музыкальная школа','beauty','nail','lashes','brow','barbershop','salon','bakery','florist','furniture','cleaning','detailing','photography','tattoo',
  // Beauty, lashes, nails and body care
  'салон','парикмахер','барбершоп','бьюти','красот','косметолог','косметик','визаж','макияж','бров','ресниц','наращив','ламинирован','маникюр','педикюр','массаж','спа','стилист','эпиляц','депиляц','лазер','солярий','перманент','тату','пирсинг',
  // Furniture, interiors and made-to-order home goods
  'мебел','кухн','шкаф','диван','матрас','кроват','кресл','стол','стул','интерьер','дизайн','декор','текстиль','штор','светильник','мебельный','кухонный','гардероб','корпусн','мебель на заказ','кухни на заказ',
  // Construction, renovation and installation
  'ремонт','строител','отделк','отделоч','монтаж','электрик','сантех','окн','двер','потолк','натяжн','кровл','фасад','кирпич','бетон','сварк','кондиционер','вентиляц','клининг','уборк','химчист','утеплен','благоустрой','ландшафт','дизайн-проект',
  // Experts, education and professional services
  'агентство','студия','центр','школа','курс','обучен','репетитор','садик','логопед','дефектолог','психолог','психотерап','коуч','тренер','консульт','юрист','адвокат','нотариус','бухгалтер','аудитор','риэлтор','недвижим','ипотек','маркетинг','реклам','продвижен','таргет','копирайт','дизайнер','фриланс','эксперт','консалтинг','seo',
  // Retail, local shops, automotive and delivery
  'цветы','цветоч','детский центр','детский клуб','подарочные','подарки на заказ','магазин','маркет','бутик','шоурум','одежд','обув','сумк','аксессуар','ювелир','игруш','канцеляр','книг','техник','электроник','телефон','компьютер','автосервис','автомойк','шиномонтаж','запчаст','такси','прокат','аренд','доставк','пункт выдачи','производств','фабрик','завод','опт','поставщик','дистрибьют',
  // Food and hospitality
  'кафе','ресторан','бар','кофейн','пекар','кондитер','торт','десерт','фастфуд','суши','пицц','шашлык','кейтеринг','ферм','продукт','мясн','сыр','чай','кофе','доставка еды',
  // Sports, events and travel
  'фитнес','спорт','йог','пилатес','танц','хореограф','бассейн','бокс','кроссфит','туризм','отель','гостиниц','баз отдыха','экскурс','фотограф','фотостуд','видеограф','свадьб','ведущ','музык','ивент','праздник','прокат авто',
  // Health and care
  'клиник','медицин','стоматолог','врач','реабилитац','ветеринар','аптек','диагностик','лаборатор','беремен','детокс','нутрициолог','диетолог','роддом','медцентр',
  // Commercial identity signals. These are accepted only when the name has
  // another meaningful word, so a lone “Студия” or “Компания” is rejected.
  'сервис','услуг','мастерская','мастер','компани'
];
const leadNoise = [
  'казино','ставк','букмекер','крипт','форекс','трейдинг','инвест','ммм','сетевой','реферал','накрут','подписчик','слив','пробив','хак','чит','бот','парсер','гейм','игры','игровой сервер','геймер','киберспорт','аниме','мем','фан-клуб','музыкальная группа','паблик мемов','новости','политик','религ','знакомств','чат знакомств','эрот','18+','adult','xxx','vpn','торрент','скачив','продаж аккаунт',
  // Non-commercial projects and competitor/creator communities are not
  // outreach leads for a design studio.
  'православ','подростк','декрет','нейрокоррекц','нейро','креатор','creator','ai','искусственный интеллект','лагер','летний лагерь','квн','техникум','университет','институт','вуз','гбдоу','детский сад','родитель','семья читает','фан-клуб','сообщество дизайнер','сообщество дизайнеров',
  // Hobby, editorial and generic public pages are not paid-service leads.
  'книжн','читател','читаю','ведическ','некоммерч','волшебств','музык','танцевальн коллектив','клуб любител','официальная группа','дневник','орнитолог','спасен','птиц','кошк',
  // Large marketplaces and generic platforms are not individual design leads.
  'ozon','озон','wildberries','вайлдберриз','алиэкспресс','aliexpress','авито','яндекс маркет','сбермаркет','маркетплейс'
];
const shortLeadMarkers = new Set(['бар','spa','спа','seo','опт','стол','тату','йог','сыр','чай','кофе']);
const genericLeadNames = new Set([
  'бокс','школа','танцы','подарок на новый год','спорт','музыка','свадьба','бар','стол','магазин','маркет','центр','студия','сервис','услуги','мастер','команда','компания',
  'подарки','туризм','путешествия','цветы','техника','обувь','одежда','здоровье','организация','организации','союз организаций'
]);
const markerPatterns = new Map();
const markerMatches = (name, term) => {
  if(!name.includes(term))return false;
  if(term.includes(' '))return true;
  if(!markerPatterns.has(term))markerPatterns.set(term,shortLeadMarkers.has(term)
    ?new RegExp(`(?:^|[^\\p{L}\\p{N}])${term}(?=$|[^\\p{L}\\p{N}])`, 'u')
    :new RegExp(`(?:^|[^\\p{L}\\p{N}])${term}`, 'u'));
  // A commercial stem starts a word: матизаводов is not a завод, and
  // an incidental substring inside a personal name is not a niche.
  return markerPatterns.get(term).test(name);
};
// Common words (and stems such as 'курс' in 'Курск') need business context.
const weakMarkers=new Set(['курс','праздник','книг','реклам','маркетинг','продвижен','фриланс','спорт','фотограф','танц','телефон','красот','компьютер','компани','школа','печи','окн','двер','чай','кофе','забор','ферм','гардероб','шарик','кухн']);
const concreteWeak=/(?:^|[^\p{L}])(?:фотограф(?:ы|а)?|кухн[ия]|окн[ао]|двер[ьи]|забор(?:ы|ов)?|печ[ьи]|ферм(?:а|ер[а-я]*)|курсы?|школа|спортивн[а-я]+ (?:клуб|зал|секци[яи])|бальные танцы|клуб танцев|танцевальная студия|танцы для|компьютерн[а-я]+ (?:клуб|мастер|сервис)|кофе с собой|чайная|гардеробные|мастер красоты|компания)(?=$|[^\p{L}])/u;
const ambiguousNoise={
  'ai':'ai',
  'игры':'игр(?:ы|а|у|е|ой|ами|ах)',
  'бот':'бот(?:ы|ов|а|у|ом|ами|ах)?',
  'чит':'чит(?:ы|ов|ами|ах|ер[а-яё]*)?',
  'слив':'слив(?:ы|ов|а|у|ом|ами|ах)?',
  'мем':'мем(?:ы|ов|а|у|ом|ами|ах|чик[а-яё]*)?'
};
const noisePatterns=new Map();
const noiseMatches=(name,term)=>{
  if(!ambiguousNoise[term]&&!name.includes(term))return false;
  if(noisePatterns.has(term))return noisePatterns.get(term).test(name);
  const pattern=ambiguousNoise[term];
  const regex=pattern?new RegExp(`(?:^|[^\\p{L}\\p{N}])${pattern}(?=$|[^\\p{L}\\p{N}])`,'u'):
  // Match a word/phrase prefix, not characters inside доставка, работы, Тигр.
    new RegExp(`(?:^|[^\\p{L}\\p{N}])${term.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')}`,'u');
  noisePatterns.set(term,regex);return regex.test(name);
};
const commercialOffer = text => /(?:^|[^\p{L}])(?:записаться|запись|записи|запишитесь|заказ|заказать|стоимость|прайс|цен[аы]|услуги|доставк|прода[еёю]|в наличии|изготов|оказыва[ею]|принима[ею]|аренда|руб(?:\W|$)|₽)/u.test(text);
const competitor = name => /(?:дизайн|дизайнер|design|smm|смм|таргетолог|логотип|веб[ -]?студия|digital)/u.test(name)&&
 !/интерьер|ландшафт|мебел|кухн|ногт|маникюр|одежд|украшен|флорист|дизайнерские игруш|архитектур|аэродизайн|(?:ремонт и дизайн|дизайн и ремонт|дизайн-проект) (?:ваших |вашей )?(?:квартир|дом[ао])|мастерская дизайна и декора/u.test(name);
function businessNoise(name, description='') {
 const text=name+' '+description;
 const exceptions=new Set();
 if(/(?:уроки|обучение|школа|студия|репетитор).{0,30}(?:музык|вокал)|музыкальн[а-я]*\s+школ/u.test(text))exceptions.add('музык');
 if(/груминг|зоосалон|ветеринар|передержк|зоомагазин|корм.{0,25}(?:продаж|магазин)|доктор.{0,60}(?:собак|кошек)/u.test(text)){exceptions.add('кошк');exceptions.add('птиц');}
 if(/книжн[а-я]*\s+(?:магазин|лавк)|магазин\s+книг/u.test(text))exceptions.add('книжн');
 if(/нейропсихолог|нейрологопед/u.test(text))exceptions.add('нейро');
 if(/частн[а-я]*\s+детский сад/u.test(text))exceptions.add('детский сад');
 return leadNoise.some(term=>!exceptions.has(term)&&noiseMatches(name,term));
}
function disqualifyingContext(row) {
 if(businessProfile(row).hardNoise)return true;
 const name=normalizeContent(cleanGroupName(row)),description=normalizeContent(row.description||'');
 const category=normalizeContent(row.category||row.activity).trim();
 // Sparse new profiles should still have business context.
 if(!commercialOffer(name+' '+description)&&(
    /(?:^|\s)\d{1,2}\s*[-«"]?[а-яa-z][»"]?\s+класс(?:\s|$)|^болталка(?:\s|$)|^(?:(?:сын|дочь|дети|мама) и школа|школа нет|блогерская кухня|кухня без суеты)$/u.test(name)||
    /кухня.{0,15}рецепты/u.test(name)||/personal blogs|личный блог/u.test(category)&&/(?:дети|семья|материнство).{0,30}и жизнь/u.test(name)))return true;
 // Topic words in sports commentary, role-play worlds and account trading
 // do not indicate real-world furniture, local service or retail businesses.
 if(/диванн[а-я]*\s+(?:аналитик|эксперт|комментатор|критик)|(?:^|\s)на диване(?=$|[^\p{L}])/u.test(name)&&
    !/мебел|перетяжк|обивк|химчист|ремонт диван/u.test(name+' '+description))return true;
 if(/(?:купить|продать|выкуп|скупка|покупка|продажа|продам)\s+(?:лекарств|медикамент)|продаж[аи]\s+аккаунтов|роблокс/u.test(name))return true;
 if(/(?:^|[^\p{L}])(?:rp|рп|role[\s-]?play)(?=$|[^\p{L}])/u.test(name)&&
    (/games and gaming|игры и геймеры/u.test(category)||/округ|онлайн[- ]проект|игровой сервер|ролевая игра/u.test(name+' '+description)))return true;
 if(/^(?:games and gaming|игры и геймеры)$/u.test(category)&&
    /студия игр|мастерская русификаций|аниматоры школы/u.test(name))return true;
 if(/^(?:продать|купить)\s+.+\d{3}|(?:школьный выпускной|советы автомобилистам|ищу (?:работу|мастера)|подборки товаров)/u.test(name))return true;
 if(/(?:начальная|средняя общеобразовательная) школа|находки (?:для|на|с|из) |распаковки|промокоды|оптовые закупки с wb|распродажа аккаунтов|дешевые подписчики|заработок онлайн/u.test(name))return true;
 if(/(?:партнерская ссылка|партнерские ссылки|мои находки|каталог находок|подборки с (?:озон|вб|wb)|заработок без вложений|гарантированный доход)/u.test(description))return true;
 if(/(?:пиццери[а-я]* фредди|фнаф|хоррор арты)/u.test(name))return true;
 if(/(?:^|[^a-z])(?:[a-z]*bets|betting)(?:$|[^a-z])/u.test(name)&&
    /(?:ставк[аиу]|азартны[ех] игр|букмекер|прогнозы на спорт)/u.test(description))return true;
 if(/(?:продаж[аи]|продам|купить|перепродаж[аи]|выкуп|куплю).{0,15}аккаунт|аккаунт.{0,12}(?:купить|продаж)|(?:trading\s*view|spotify|chatgpt|netflix|youtube).{0,30}(?:подписк|премиум|premium)|подписк.{0,30}(?:trading\s*view|spotify|chatgpt|netflix|youtube)/u.test(name))return true;
 if(/^(?:работа в |вакансии |маркет акции$)|(?:проверенные товары|скидки маркетплейсов|обзоры покупок|подборк[аи] находок)/u.test(name)&&
    !/(?:салон красоты|студия маникюра|принимаю заказы|для записи|записаться)/u.test(description))return true;
 if(name==='яблоко'&&!/(?:заказ|доставк|цен[аы]|магазин|в наличии|услуги|ремонт)/u.test(description))return true;
 if(competitor(name))return true;
 if(/заказы на арты|простой монтаж видосов|арты и обры|диджитал-студия|анонимная пиратская радиостанция|графический дизайн на заказ/u.test(description))return true;
 if(/диджитал-студия|сайты и интернет-реклама|рецепты .{0,6}кухня|методы владельцев|начальная школа|^о парфюме$|рецепты на каждый де(?:нь)?$/u.test(name))return true;
 // A district noticeboard can list multiple service words without selling a service.
 if(/барахолк|отдам даром|доска объявлений|куплю продам/u.test(name+' '+description)&&
   /новости (?:города|района)|попутчики|потеряшки|подработка|размещайте объявления|ваши объявления/u.test(description))return true;
 if(/^(?:нажмите (?:для информации|сюда)|продаю свои вещи|распродажа личных вещей|продам личные вещи)(?:$|[^\p{L}])/u.test(name))return true;
 if(/^(?:школа по уму|школа жизни|школа мечты)$/u.test(name)&&!commercialOffer(description))return true;
 if(/род[.]?\s*комитет|история (?:села|города|деревни|района)|(?:^|\s)\d+(?:[,.]\d+)?\s*класс(?:\s|$)|(?:^|\s)в курсе(?:\s|$)|(?:^|\s)дневник|(?:^|\s)записки |^(?:все (?:про|о) |кухня (?:с |рецепт)|девушки в |свадьба .{1,35} и |танцуй |яндекс спорт|танцы минус)|боевой мастер|подключение к яндекс такси|работа яндекс такси|мастерство для жизни|спортивная семья|(?:бьюти|модные)[ -]находки/u.test(name))return true;
 if(/праздник/u.test(name)&&/завтра|сумм|выгод|прибав|бонус|сюрприз|жд[ие]|щедрее/u.test(name)&&!commercialOffer(description))return true;
 if(/^(?:тест|test)(?:$|[\s_])|(?:^|[\s|])(?:обзоры?|фан-клуб|личный блог)(?:$|[\s|])/u.test(name))return true;
 if(!commercialOffer(name+' '+description)&&(
   /(?:^|[^\p{L}])(?:в окн(?:е|ах)|на окн(?:е|ах)|по телефону|на двери|от двери|за .{0,30}дверью|в книге|в старой книге|в хорошей компании|восхищение красотой|красота природы|на старой фотографии|на чашке|запахом ванили|на позитив)(?=$|[^\p{L}])/u.test(name)||
   /^(?:утренн|вечерн|тепл[ыа]|уютн|прян|сладк|ярк|тайн|мягк|легк|искренн|звонк)[а-я]*\s+(?:запах|вкус|луч|свет|чай |аромат|звон|кухня с |смех|узор|голос|смысл|кафетерий на |букет .{0,15}(?:полевых|садовых))/u.test(name)))return true;
 if(/благотворитель|волонтер|контракт\s+сво|маскировочн[а-я]*\s+сет|курс на изобилие|проекты для творческой самореализации/u.test(name))return true;
 if(/black russia|майнкрафт|minecraft|roblox|samp|gta\s*(?:5|v|rp)|продаж[а-я]*\s+звезд\s+телеграм/u.test(name+' '+description))return true;
 if(/^(?:вязание(?: крючком)?|гранит науки)$/u.test(name)&&!commercialOffer(description))return true;
 if(/совместное вязание|рецепты каждый день|выгодные находки|китайские находки|находки с удовольствием|про покупки/u.test(name))return true;
 if(/партнерские ссылки|интересные находки с wildberries|косметика, уход, личный опыт|будни молодой мамы/u.test(description))return true;
 if(/делаем дизайн на заказ|услуги рекламы|оформление сообществ|разработк[а-я]* логотип/u.test(description)&&!offerFlags(description).request&&! /интерьер|ландшафт|мебел/u.test(name+' '+description))return true;
 if(/учебный проект|тестовый проект|школьный|школа\s*(?:№|no\.?\s*\d)|мбоу|мбдоу|гбоу|помощь\s+(?:диванычу|животным)|сбор средств|фанат|воненизм|плейлист|обзор маникюра/u.test(name))return true;
 if(/(?:проверь|забери|получи|проверке).{0,35}(?:подарок|бонус)|(?:подарок|бонус).{0,35}(?:провер|завтра|ждет|теб|готов)/u.test(name))return true;
 if(!commercialOffer(description)&&(/^(?:я и мои|заметки|разно\s*\(|мы [«" ]*любим)|путешествия|триатлон|брендология|архитектор будущего/u.test(name)||
   /делюсь тем, что пробую|советы по уходу за собой|издеваемся над рекламой|вымышленные герои|идеи на каждый день|висит в шкафу|одежда, которая задает настроение/u.test(description)))return true;
 return false;
}
// Reject personal diaries and gift-bait names before both name and description
// matching, so copied commercial descriptions cannot undo this exclusion.
const excludedLeadName = name => /^(?:наша\s+свадьба|\d{1,2}[./-]\d{1,2}[./-]\d{2,4}\s+свадьба)|психологам\s+и\s+клиентам\s+для/u.test(name)||
  /(?:тебя|тебе|твой|для тебя).*(?:подарок|сюрприз|бонус|талон)|(?:подарок|сюрприз|бонус).*(?:ждет|ждёт|приберегли|спешит)|(?:бонус|плюс).{0,25}(?:к празднику|перед праздником)|(?:перед праздником).*(?:бонус|подарок)|завтра\s+проверь\s+свой\s+подарок|затеял[аи]?\s+ремонт/u.test(name)||
  ['красота и здоровье','все о красоте','всё о красоте'].includes(name.trim());
export const isLeadFitName = row => {
  if (!isClientFitName(row) || isAdultGroup(row) || disqualifyingContext(row)) return false;
  const name = normalizeContent(cleanGroupName(row));
  if(excludedLeadName(name))return false;
  if(/^(?:наша\s+свадьба|\d{1,2}[./-]\d{1,2}[./-]\d{2,4}\s+свадьба)|психологам\s+и\s+клиентам\s+для/u.test(name))return false;
  if(/^(?:сладкая\s+)?(?:шоколадка|зефирка|вареник|пельмень|капкейк|пряник)$/u.test(name))return false;
  if(/(?:тебя|тебе|твой|для тебя).*(?:подарок|сюрприз)|(?:подарок|сюрприз).*(?:ждет|ждёт|приберегли)|выживание\s+\d+\s+дней|школьный\s+медиа\s*центр|^вкр\s*\d/u.test(name))return false;
  if(businessNoise(name, normalizeContent(row.description||'')))return false;
  const compactName = name.replace(/[«»"'“”]/g, '').replace(/\s+/g, ' ').trim();
  if (genericLeadNames.has(compactName)||['красота и здоровье','все о красоте','всё о красоте'].includes(compactName)) return false;
  // VK's frontier can return concatenated placeholder-like names. Keep
  // genuine one-word brands and short service names, but reject long runs of
  // letters with no separators (for example магазинпродажиинструментов).
  if (/^[\p{L}\d]+$/u.test(compactName) && compactName.length > 20) return false;
  if (/(?:работа|заработок)\s+(?:с\s+телефона|на\s+дому|без\s+вложений)|пассивный\s+доход|(?:клуб|группа)\s+любителей\s+(?:фотограф|музык|путешеств)/u.test(name)) return false;
  // A name must contain an explicit niche or commercial signal. The old
  // two-word fallback admitted names such as “Мама”, “Ozon” and gibberish.
  // «Центральный округ» or a city district alone is not a service centre.
  const hits = leadMarkers.filter(term => term==='центр'
    ? /(?:^|[^\p{L}\p{N}])центр(?:а|ы|ов)?(?=$|[^\p{L}\p{N}])/u.test(name)
    : markerMatches(name, term));
  if(businessProfile(row).more)return true;
  if (!hits.length) return false;
  if(hits.every(term=>weakMarkers.has(term))&&!concreteWeak.test(name)&&!commercialOffer(name+' '+normalizeContent(row.description)))return false;
  const genericOnly = hits.every(term => ['агентство','студия','центр','сервис','услуг','мастерская','мастер','компани'].includes(term));
  if (genericOnly) {
    const words = name.split(/[^a-zа-яё]+/i).filter(Boolean);
    if (words.length < 2 || words.filter(word => word.length >= 4 && !hits.some(term => word.includes(term))).length < 1) return false;
  }
  return true;
};
export const isClientFitGroup = row => isUsableGroup(row) && isClientFitName(row);
export function businessDescriptionMatch(row){
  const name=normalizeContent(cleanGroupName(row));
  if(excludedLeadName(name)||disqualifyingContext(row))return false;
  if(!isClientFitName(row)||isAdultGroup(row)||name.length>100||/^(мама|папа|брат|сестра|семья|тест|test|привет)$/u.test(name)||businessNoise(name,normalizeContent(row.description||'')))return false;
  const letters=name.replace(/[^a-zа-яё]/gu,'');
  if(letters.length<3||!/[аеёиоуыэюяaeiouy]/u.test(letters)||/(.)\1{3}/u.test(letters))return false;
  const description=normalizeContent(row.description).slice(0,5000);
  // A brand/name alone is insufficient. Require a concrete service and an
  // explicit commercial offer, not simply VK's broad activity category.
  // An explicit specialist profile or a list of concrete jobs can be a
    // real offer even when the owner does not say "price" or "order".
    if(/(?:личный блог|мой блог|лайфхаки|обзоры товаров|подборки товаров|фанат|ищу мастера|своими руками для себя|не принимаю заказ|заказы не принимаю|бесплатные советы)/u.test(description))return false;
    const identifies=/^(?:[^\p{L}]{0,8})(?:(?:мы|я)\s*[-—–]?\s*|наша\s+)?(?:автошкола|агентство недвижимости|мастерская (?:по ремонту|мебели|авторских)|студия (?:красоты|маникюра|педикюра|массажа|танца|вокала)|салон (?:красоты|мебели|цветов)|автосервис|кондитерская|ателье по пошиву|магазин (?:одежды|цветов|обуви|мебели)|груминг-салон|доставка (?:еды|суши|цветов))(?=$|[^\p{L}])/u.test(description);
    const craft=/(?:ручной работы|ручная работа|изготавливаю|создаю|произвожу|сошью|свяжу)/u.test(description)&&/(?:игрушк|сумк|свечи|украшени|мебел|аксессуар|издели[яй]|пряник|мыло|подушк)/u.test(description);
    const jobs=description.match(/(?:ремонт (?:ходовой|мотор|подвеск|двигател|тормозн|автомобил|телефон|ноутбук|квартир|стиральн)|замена (?:масл|жидкост|технических|колодок)|укладка плитки|монтаж (?:электр|ок[он]|двер|отоплен))/gu);
    if(identifies||craft||new Set(jobs).size>=2||businessProfile(row).more)return true;
    // Look for what the proprietor actually offers, not requests for suppliers.
    const direct=description.slice(0,600);
    if(!/(?:ищу|ищем|требуется|нужен|нужна|нужно найти|посоветуйте|мечтаю|планирую открыть|закрыл[аи]? |хочу открыть|как открыть|ваканси|предлагаю работу|есть ли у вас)/u.test(direct)){
      const makes=/(?:собственное производство|свое производство|производим|мы шьем|отшиваем|собственный пошив)\s+(?:(?:женской|мужской|детской|корпусной|мягкой|верхней|спортивной|домашней|школьной|авторской|трикотажной|рабочей)\s+)?(?:одежд|мебел|кух[он]|диван|текстил|спецодежд|сум[ок]|обув|двер|окон|матрас|свеч|бель[яе]|светильник|украшени|плать|купальник)/u;
      const owner=/(?:у меня|у нас|владелец|владелица|основатель|основательница|руковожу|мое|наше)\s+(?:(?:свое|собственное|своя|собственная|свой|собственный|маленькое|небольшое|семейное|швейное|небольшая)\s+)?(?:ателье|швейн[а-я]+ мастерск|салон[а]? красоты|мастерск[а-я]+ по ремонту|парикмахерск[а-я]+|цветочн[а-я]+ магазин|студия (?:ногтевого сервиса|маникюра|красоты|танца)|кондитерск[а-я]+|мебельн[а-я]+ мастерск)/u;
      const technician=/(?:специалист|мастер|сервисный инженер|техник) по (?:обслуживанию|ремонту|кофейному оборудованию|установке)/u.test(direct)&&
        /(?:кофемашин|оборудовани|бытовой техник|кондиционер|холодильник|стиральных машин|телефон|ноутбук|компьютер)/u.test(direct)&&
        /(?:выезжаю|диагностик|обслуживание|гаранти[яю]|ремонтирую|согласовываю ремонт|выполняю|опыт работы)/u.test(direct);
      const scent=/ароматизация (?:бизнеса|коммерческих пространств|помещений)/u.test(name+' '+direct)&&
        /(?:профессиональная ароматизация|создаем индивидуальн|аромамаркетинг|подбираем аромат)/u.test(direct);
      const beauty=/(?:я\s*[-—–]?\s*|работаю |сертифицированн[а-я]+ |ваш )(?:мастер|специалист|технолог)(?:ом)? (?:по )?(?:реконструкции волос|восстановлению волос|кератиновому выпрямлению|окрашиванию волос|наращиванию (?:ногтей|ресниц|волос)|ламинированию (?:ресниц|бровей)|ногтевому сервису|маникюру|педикюру|перманентному макияжу|коррекции фигуры)/u.test(direct);
      const optical=/(?:оптик[аиу]|салон очков)/u.test(name)&&/(?:владелица салона|владелец салона|изготовление очков|подбор (?:линз|очков)|проверка зрения)/u.test(direct);
      const products=/(?:серийная|авторская|корпусная|модульная) мебель для (?:спальни|гостиной|детской|кухни|офиса)/u.test(direct)&&/(?:серийная|изготавливаем|производим|на заказ|каталог|от производителя)/u.test(direct);
      const consulting=/пожарная безопасность/u.test(name)&&/консультации/u.test(direct)&&/(?:помогаю предпринимателям|специалист по пожарной|помогаем компаниям)/u.test(direct);
      if(makes.test(direct)||owner.test(direct)||technician||scent||beauty||optical||products||consulting)return true;
    }
    return (commercialOffer(description)||/продажа квартир|даю уроки|веду прием|индивидуальные занятия|изготавливаем|выезд на дом/u.test(description))&&leadMarkers.some(term=>!['студия','центр','мастер','эксперт','сервис','компани','услуг','школа'].includes(term)&&markerMatches(description,term));
}
// A business category alone can only qualify a profile for a bounded wall
// check. A generic brand needs an actual offer to enter the published feed.
export function possibleBrand(row){
 if(!row)return false;
 const category=normalizeContent(row.category||row.activity).trim();
 if(!businessProfile(row).trade&&!/^(?:other services|другие услуги|transportation|home and garden|business|товары для дома|транспорт|products and stores|professional services|beauty and health|cooking and food|real estate|arts and crafts|fashion and style|товары и магазины|красота и здоровье|профессиональные услуги|кулинария и еда|недвижимость|мода и стиль|рукоделие)$/u.test(category))return false;
 if(!isClientFitGroup(row)||isAdultGroup(row)||row.is_closed||disqualifyingContext(row))return false;
 const name=normalizeContent(cleanGroupName(row)),desc=normalizeContent(row.description||'');
 if(excludedLeadName(name)||genericLeadNames.has(name)||businessNoise(name,desc)||name.length>90||
   !/[аеёиоуыэюяaeiouy]/u.test(name)||/(.)\1{3}/u.test(name)||/^(?:мама|папа|семья|тест|привет|озон|ozon|сестра|брат|группа|сообщество|личный блог)$/u.test(name)||
   /продам лекарств|ставки на|заработок|пассивный доход|faberlic|avon|марафон желаний|подарок для|подписчики|wb\b|маркетплейс/u.test(name+' '+desc))return false;
 return true;
}
function brandMatch(row){
 if(!possibleBrand(row))return false;
 const f=offerFlags(row.description),w=row.businessPosts;
 const realService=w?.latest&&w.services&&(w.price||w.contact||w.orders||w.booking&&w.version===2);
 const hasSale=w?.latest&&(w.orders||w.booking&&w.version===2)&&(f.services||f.launch||businessProfile(row).direct);
 return !!realService||!!hasSale||f.request||((f.orders||f.booking)&&(f.contact||f.price||f.launch))||
   !!(w?.latest&&(w.request||((w.booking&&w.version===2||w.orders)&&(w.contact||w.price||w.launch||f.price||f.contact))));
}
const leadCache=new WeakMap();
export const isLeadFitGroup = row => {
  if(!row||typeof row!=='object')return false;
  const values=[row.id,row.name,row.deactivated,row.description,row.activity,row.category,row.status_text,row.contentSafety?.blocked,row.contentSafety?.version,row.businessPosts,row.is_closed];
  const cached=leadCache.get(row);
  if(cached&&values.every((v,i)=>v===cached.values[i]))return cached.result;
  const result=isUsableGroup(row)&&!row.is_closed&&(isLeadFitName(row)||businessDescriptionMatch(row)||brandMatch(row));
  leadCache.set(row,{values,result});return result;
};
export const isIncompleteGroup = row => !!row && !isDeletedMarker(row) && !hasGroupName(row);

export function groupRows(raw, ids, {allowIncomplete=false} = {}) {
  const rows = Array.isArray(raw) ? raw : raw?.groups;
  if (!Array.isArray(rows)) throw Error('Некорректный ответ groups.getById. Проверка не засчитана.');
  const requested = new Set(ids), found = new Set();
  for (const row of rows) {
    if (!row || !Number.isSafeInteger(row.id) || !requested.has(row.id) || found.has(row.id)) throw Error('Некорректные ID в ответе VK API.');
    if (!allowIncomplete && !isUsableGroup(row)) throw Error('VK API не вернул доступное название сообщества. Проверка не засчитана.');
    found.add(row.id);
  }
  return rows;
}
