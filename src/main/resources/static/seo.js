'use strict';
// 网址规则、着陆页和搜索文案。浏览器和服务端渲染共用这个文件，改网址只改这里。
// 数组顺序与 LANGS 相同：中文、英语、西班牙语、法语。中文页沿用英文网址。
const SLUG = {
  home: ['', '', '', ''],
  operators: ['betting-sites', 'betting-sites', 'casas-de-apuestas', 'sites-de-paris'],
  compare: ['compare', 'compare', 'comparar', 'comparer'],
  complaints: ['complaints', 'complaints', 'reclamaciones', 'reclamations'],
  file: ['complaints/new', 'complaints/new', 'reclamaciones/nueva', 'reclamations/nouvelle'],
  forum: ['forum', 'forum', 'foro', 'forum'],
  new: ['forum/new', 'forum/new', 'foro/nuevo', 'forum/nouveau'],
  guides: ['guides', 'guides', 'guias', 'guides'],
  country: ['betting-laws', 'betting-laws', 'apuestas-legales', 'paris-legaux'],
  protect: ['responsible-gambling', 'responsible-gambling', 'juego-responsable', 'jeu-responsable'],
  method: ['how-we-rate', 'how-we-rate', 'metodologia', 'methodologie'],
  odds: ['odds-calculator', 'odds-calculator', 'calculadora-de-cuotas', 'calculateur-de-cotes'],
  calcs: ['betting-calculators', 'betting-calculators', 'calculadoras-de-apuestas', 'calculateurs-de-paris'],
  fines: ['fines', 'fines', 'sanciones', 'sanctions'],
  promo: ['advertise', 'advertise', 'publicidad', 'publicite'],
  search: ['search', 'search', 'buscar', 'recherche'],
  mine: ['account', 'account', 'cuenta', 'compte'],
  signin: ['sign-in', 'sign-in', 'entrar', 'connexion'],
  signup: ['sign-up', 'sign-up', 'registro', 'inscription'],
  admin: ['admin', 'admin', 'admin', 'admin'],
  biz: ['admin/business', 'admin/business', 'admin/business', 'admin/business']
};
// 带编号的页面，网址是「前缀/编号」
const PREFIX = {
  op: ['reviews', 'reviews', 'opiniones', 'avis'], best: SLUG.operators, case: SLUG.complaints, board: SLUG.forum, t: SLUG.forum, g: SLUG.guides, calc: SLUG.calcs,
  edit: ['admin/edit', 'admin/edit', 'admin/edit', 'admin/edit'], sim: ['demo-signup', 'demo-signup', 'demo-signup', 'demo-signup']
};
const BOARD_SLUG = { bRate: ['reviews', 'reviews', 'opiniones', 'avis'], bHelp: ['help', 'help', 'ayuda', 'aide'], bPolicy: ['laws', 'laws', 'leyes', 'lois'], bSafe: ['safer-gambling', 'safer-gambling', 'juego-seguro', 'jeu-sur'], bSite: ['site', 'site', 'sitio', 'site'] };
const LAND_SLUG = {
  sports: ['sports', 'sports', 'deportes', 'sport'], casino: ['casino', 'casino', 'casino', 'casino'], racing: ['horse-racing', 'horse-racing', 'hipica', 'hippique'], poker: ['poker', 'poker', 'poker', 'poker'],
  new: ['new', 'new', 'nuevas', 'nouveaux'], apps: ['apps', 'apps', 'apps', 'applications'], live: ['live-streaming', 'live-streaming', 'en-vivo', 'en-direct'], fast: ['fast-withdrawal', 'fast-withdrawal', 'retiro-rapido', 'retrait-rapide'],
  applepay: ['apple-pay', 'apple-pay', 'apple-pay', 'apple-pay'], googlepay: ['google-pay', 'google-pay', 'google-pay', 'google-pay'], bank: ['bank-transfer', 'bank-transfer', 'transferencia', 'virement']
};
const NL = lang => LANGS.findIndex(l => l[0] === lang);
const ascii = s => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 60).replace(/-$/, '');

// 路由写法：home、op-编号、best-类别……。extra 是帖子标题，用来生成可读网址
function pathOf(route, lang, c, extra = '') {
  const l = NL(lang), root = `/${lang}/${c === 'XX' ? 'intl' : c.toLowerCase()}`, i = route.indexOf('-');
  if (route === 'none') return root;
  if (SLUG[route]) return SLUG[route][l] ? `${root}/${SLUG[route][l]}` : root;
  const v = route.slice(0, i), a = route.slice(i + 1);
  const tail = v === 'best' ? LAND_SLUG[a]?.[l] || a : v === 'calc' ? CALC_SLUG[a]?.[l] || a : v === 'g' ? GUIDE_SLUG[a]?.[l] || a : v === 'board' ? BOARD_SLUG[a]?.[l] || a : v === 't' && ascii(extra) ? `${a}-${ascii(extra)}` : a;
  return `${root}/${PREFIX[v][l]}/${tail}`;
}
// 返回 { lang, c, route }；认得出其他语言的网址片段，由服务端转到正确地址。不认识的页面 route 为 none
function parsePath(path) {
  const m = /^\/(zh|en|es|fr)\/(intl|[a-z]{2})(?:\/(.*?))?\/*$/.exec(path); if (!m) return null;
  const out = r => ({ lang: m[1], c: m[2] === 'intl' ? 'XX' : m[2].toUpperCase(), route: r }), l = NL(m[1]), rest = m[3] || '', order = [l, 0, 1, 2, 3];
  for (const k of order) for (const r in SLUG) if (SLUG[r][k] === rest) return out(r);
  const i = rest.lastIndexOf('/'), pre = rest.slice(0, i), tail = rest.slice(i + 1); if (i < 0 || !/^[\w-]+$/.test(tail)) return out('none');
  const named = (map, k) => Object.keys(map).find(x => map[x][k] === tail) || Object.keys(map).find(x => map[x].includes(tail));
  for (const k of order) for (const v in PREFIX) if (PREFIX[v][k] === pre) {
    if (v === 'best') return out('best-' + (named(LAND_SLUG, k) || tail));
    if (v === 'calc') return out('calc-' + (named(CALC_SLUG, k) || tail));
    if (v === 'g') return out('g-' + (named(GUIDE_SLUG, k) || tail));
    if (pre === SLUG.forum[k]) { const n = /^\d+/.exec(tail), b = named(BOARD_SLUG, k); return out(n ? 't-' + n[0] : b ? 'board-' + b : 'none'); }
    return out(`${v}-${tail}`);
  }
  return out('none');
}

// 「在某国」的说法和标题里用的国家简称；没有列出的国家用完整国名
const IN = {
  GB: ['英国', 'in the UK', 'en el Reino Unido', 'au Royaume-Uni'], IE: ['爱尔兰', 'in Ireland', 'en Irlanda', 'en Irlande'], FR: ['法国', 'in France', 'en Francia', 'en France'], MX: ['墨西哥', 'in Mexico', 'en México', 'au Mexique'],
  PE: ['秘鲁', 'in Peru', 'en Perú', 'au Pérou'], CO: ['哥伦比亚', 'in Colombia', 'en Colombia', 'en Colombie'], BR: ['巴西', 'in Brazil', 'en Brasil', 'au Brésil'], XX: ['', '', '', '']
};
const LAND = {
  sports: ['{in}体育博彩网站', 'Sports betting sites {in}', 'Casas de apuestas deportivas {in}', 'Sites de paris sportifs {in}'],
  casino: ['{in}持牌线上赌场', 'Licensed online casinos {in}', 'Casinos online con licencia {in}', 'Casinos en ligne agréés {in}'],
  racing: ['{in}赛马投注网站', 'Horse racing betting sites {in}', 'Casas de apuestas hípicas {in}', 'Sites de paris hippiques {in}'],
  poker: ['{in}线上扑克网站', 'Online poker sites {in}', 'Salas de póker online {in}', 'Sites de poker en ligne {in}'],
  new: ['{in}新博彩网站', 'New betting sites {in}', 'Nuevas casas de apuestas {in}', 'Nouveaux sites de paris sportifs {in}'],
  apps: ['{in}博彩应用', 'Betting apps {in}', 'Apps de apuestas deportivas {in}', 'Applications de paris sportifs {in}'],
  live: ['{in}可看赛事直播的博彩网站', 'Betting sites with live streaming {in}', 'Casas de apuestas con transmisión en vivo {in}', 'Sites de paris avec streaming en direct {in}'],
  fast: ['{in}出款快的博彩网站', 'Fast withdrawal betting sites {in}', 'Casas de apuestas con retiro rápido {in}', 'Sites de paris sportifs à retrait rapide {in}'],
  pay: ['{in}支持 {p} 的博彩网站', '{p} betting sites {in}', 'Casas de apuestas con {p} {in}', 'Sites de paris acceptant {p} {in}']
};
const LAND_TIP = {
  sports: ['先看你常投的赛事有没有开盘，再比较赔率。同一场比赛，各家赔率会不同。', 'Check that your sport is covered, then compare prices. Odds for the same match differ between operators.', 'Mira primero si cubre tu deporte y luego compara cuotas. El mismo partido no paga igual en todas.', 'Vérifiez d’abord que votre sport est couvert, puis comparez les cotes. Elles varient d’un site à l’autre pour un même match.'],
  casino: ['赌场游戏长期看一定是平台占优。先设存款限额，再开始玩。', 'Casino games favour the house over time. Set a deposit limit before you start.', 'A la larga, los juegos de casino favorecen a la casa. Fija un límite de depósito antes de empezar.', 'À long terme, les jeux de casino avantagent l’opérateur. Fixez une limite de dépôt avant de commencer.'],
  racing: ['留意是否按起步价结算，以及退赛后的扣减规则。', 'Look at how the starting price is used and what is deducted when a horse is withdrawn.', 'Fíjate en cómo se usa el precio de salida y qué se descuenta si se retira un caballo.', 'Regardez comment le prix de départ est utilisé et ce qui est déduit en cas de non-partant.'],
  poker: ['先看抽水比例和活跃时段，桌子太少会等很久。', 'Compare the rake and the busy hours. Too few tables means long waits.', 'Compara la comisión y las horas con más mesas. Con pocas mesas se espera mucho.', 'Comparez la commission et les heures d’affluence. Trop peu de tables, c’est beaucoup d’attente.'],
  new: ['新平台的出款记录少。第一次只存小额，并尽早试一次提现。', 'New sites have a short payout record. Deposit a small amount first and test a withdrawal early.', 'Las nuevas tienen poco historial de pagos. Empieza con poco y prueba pronto un retiro.', 'Les nouveaux sites ont peu d’historique de paiement. Commencez par un petit dépôt et testez vite un retrait.'],
  apps: ['只从平台官网或官方应用商店下载。', 'Install only from the operator’s own site or the official app store.', 'Instala solo desde la web del operador o la tienda oficial.', 'Installez uniquement depuis le site de l’opérateur ou la boutique officielle.'],
  live: ['直播通常要求账户有余额或已下注，画面也会有几秒延迟。', 'Streams often need a funded account or a bet, and the picture runs a few seconds late.', 'Suelen pedir saldo o una apuesta, y la imagen llega con unos segundos de retraso.', 'Il faut souvent un compte approvisionné ou un pari, et l’image a quelques secondes de retard.'],
  fast: ['提前完成身份验证，是避免出款延误最有效的办法。', 'Finishing identity checks early is the best way to avoid a delayed withdrawal.', 'Verificar tu identidad cuanto antes es la mejor forma de evitar retrasos.', 'Faire vérifier votre identité au plus tôt est le meilleur moyen d’éviter un retard.'],
  pay: ['存款和提现支持的方式可能不同，优惠也可能排除部分支付方式。存款前看清收银台说明。', 'Deposits and withdrawals may not accept the same methods, and some offers exclude certain ones. Read the cashier notes first.', 'Depósitos y retiros pueden no admitir los mismos métodos, y algunas ofertas excluyen ciertos. Lee antes las notas de caja.', 'Dépôts et retraits n’acceptent pas toujours les mêmes moyens, et certaines offres en excluent. Lisez d’abord les conditions de caisse.']
};
Object.assign(STR, {
  heroTitle: ['下注前，先查清楚{in}博彩网站', 'Check betting sites {in} before you bet', 'Comprueba las casas de apuestas {in} antes de apostar', 'Vérifiez les sites de paris {in} avant de miser'],
  topT: ['{in}博彩网站排行', 'Top betting sites {in}', 'Casas de apuestas con licencia {in}', 'Sites de paris agréés {in}'],
  popD: ['热门程度', 'Popularity', 'Popularidad', 'Popularité'],
  popT: ['前 {n}', 'Top {n}', 'Top {n}', 'Top {n}'],
  popP: ['按本国网站热度分档排名，数据来自 {d} 的 Chrome 用户体验报告。同一档名次相同，按名称排列。付费位置单独标注「广告」，不占名次。', 'Ranked by popularity tier among all websites in this country, from the Chrome UX Report for {d}. Operators in the same tier share a rank and are listed by name. Paid positions are marked “Ad” and take no rank.', 'Ordenadas por nivel de popularidad entre todas las webs del país, según el Chrome UX Report de {d}. Las del mismo nivel comparten puesto y van por nombre. Los espacios pagados llevan la etiqueta «Publicidad» y no ocupan puesto.', 'Classés par niveau de popularité parmi tous les sites du pays, selon le Chrome UX Report de {d}. Un même niveau partage le même rang, par ordre alphabétique. Les emplacements payés portent la mention « Publicité » et ne comptent pas dans le rang.'],
  updated: ['核验日期：{d}', 'Checked {d}', 'Revisado el {d}', 'Vérifié le {d}'],
  since: ['牌照起始', 'Licensed since', 'Con licencia desde', 'Agréé depuis'],
  byTopic: ['按需求查找', 'Find a betting site by need', 'Busca por necesidad', 'Chercher par besoin'],
  byCountry: ['各国博彩网站', 'Betting sites by country', 'Casas de apuestas por país', 'Sites de paris par pays'],
  sitesIn: ['{in}博彩网站', 'Betting sites {in}', 'Casas de apuestas {in}', 'Sites de paris {in}'],
  nLic: ['{n} 家持牌', '{n} licensed', '{n} con licencia', '{n} agréés'],
  faq: ['常见问题', 'Common questions', 'Preguntas frecuentes', 'Questions fréquentes'],
  landP: ['名单里 {m} 家持牌平台中有 {n} 家符合。我们只计入监管名册、平台官网或 App Store 能查到的信息，没列出的平台也可能支持。', '{n} of the {m} licensed operators on our list match. We only count what a regulator, the operator’s own site or the App Store confirms, so others may qualify too.', 'Cumplen {n} de los {m} operadores con licencia de nuestra lista. Solo contamos lo que confirma el regulador, la web del operador o la App Store, así que puede haber más.', '{n} des {m} opérateurs agréés de notre liste correspondent. Nous ne retenons que ce que confirme le régulateur, le site de l’opérateur ou l’App Store : d’autres peuvent convenir.'],
  landNone: ['还没有核实到符合的平台。', 'We have not confirmed any operator for this yet.', 'Aún no hemos confirmado ningún operador.', 'Nous n’avons encore confirmé aucun opérateur.'],
  andMore: ['、', ', ', ', ', ', '],
  fLegalQ: ['哪些博彩网站在{in}合法？', 'Which betting sites are legal {in}?', '¿Qué casas de apuestas son legales {in}?', 'Quels sites de paris sont légaux {in} ?'],
  fLegalA: ['由 {reg} 发牌的平台。本站收录 {n} 家，均在 {d} 与公开名册核对过。访问量较高的有：{names}。', 'Those licensed by {reg}. Our list has {n}, all matched to the public register on {d}. The most visited include {names}.', 'Las que tienen licencia de {reg}. Nuestra lista reúne {n}, todas cotejadas con el registro público el {d}. Entre las más visitadas están {names}.', 'Ceux agréés par {reg}. Notre liste en compte {n}, tous vérifiés dans le registre public le {d}. Parmi les plus visités : {names}.'],
  fBestQ: ['{in}最好的博彩网站是哪家？', 'What is the best betting site {in}?', '¿Cuál es la mejor casa de apuestas {in}?', 'Quel est le meilleur site de paris {in} ?'],
  fBestA: ['没有一家适合所有人。先确认有本国牌照，再比较支付方式、提现限额和保护工具。', 'No single site suits everyone. Start with a valid local licence, then compare payment methods, withdrawal limits and protection tools.', 'Ninguna es la mejor para todos. Empieza por una licencia local vigente y compara métodos de pago, límites de retiro y herramientas de protección.', 'Aucun ne convient à tous. Partez d’un agrément local valide, puis comparez moyens de paiement, limites de retrait et outils de protection.'],
  fCheckQ: ['怎么自己核对牌照？', 'How do I check a licence myself?', '¿Cómo compruebo una licencia?', 'Comment vérifier un agrément ?'],
  fCheckA: ['在网站页脚找到公司全称和牌照编号，再自己打开 {reg} 的官网查询。不要点页脚的徽章链接，它可能是假的。', 'Find the company name and licence number in the site footer, then look them up on the website of {reg}. Do not trust the badge link in the footer, as it can be faked.', 'Busca la razón social y el número de licencia al pie de la web y consúltalos en el sitio de {reg}. No te fíes del enlace del sello: puede ser falso.', 'Relevez la raison sociale et le numéro en bas du site, puis cherchez-les sur le site de {reg}. Ne vous fiez pas au lien du badge : il peut être faux.'],
  fAgeQ: ['在{in}多大年龄可以投注？', 'How old do you have to be to bet {in}?', '¿Qué edad hay que tener para apostar {in}?', 'Quel âge faut-il avoir pour parier {in} ?'],
  fAgeA: ['至少 {a} 岁。开户时要做好提交身份证明的准备。', 'At least {a}. Expect an identity check when you open an account.', 'Al menos {a} años. Te pedirán verificar tu identidad al abrir la cuenta.', 'Au moins {a} ans. Attendez-vous à une vérification d’identité à l’ouverture du compte.'],
  oLegalQ: ['{o} 在{in}合法吗？', 'Is {o} legal {in}?', '¿Es legal {o} {in}?', '{o} est-il légal {in} ?'],
  oLegalA: ['合法。{e} 持有 {reg} 的许可（{lic}），登记网址是 {dom}。我们在 {d} 核对过名册。', 'Yes. {e} is licensed by {reg} ({lic}) and its registered address is {dom}. We checked the register on {d}.', 'Sí. {e} tiene autorización de {reg} ({lic}) y su dirección registrada es {dom}. Revisamos el registro el {d}.', 'Oui. {e} est autorisé par {reg} ({lic}) et son adresse enregistrée est {dom}. Registre vérifié le {d}.'],
  oPayQ: ['{o} 支持哪些支付方式？', 'Which payment methods does {o} accept?', '¿Qué métodos de pago acepta {o}?', 'Quels moyens de paiement {o} accepte-t-il ?'],
  oPayA: ['平台官网写明的有：{p}。', 'Its own site lists {p}.', 'Su web indica: {p}.', 'Son site indique : {p}.'],
  oPayN: ['我们还没有核实。存款前请看平台收银台的说明。', 'We have not confirmed them yet. Check the cashier page before you deposit.', 'Aún no los hemos confirmado. Mira la página de caja antes de depositar.', 'Nous ne les avons pas encore confirmés. Consultez la page de caisse avant de déposer.'],
  oProdQ: ['{o} 持牌的品类有哪些？', 'What is {o} licensed to offer {in}?', '¿Qué juegos tiene autorizados {o} {in}?', 'Quels jeux {o} est-il autorisé à proposer {in} ?'],
  moreSites: ['{in}其他持牌平台', 'Other licensed betting sites {in}', 'Otras casas de apuestas con licencia {in}', 'Autres sites agréés {in}'],
  pOld: ['成立于 {n} 年，经营时间长', 'Trading since {n}', 'En activo desde {n}', 'En activité depuis {n}'],
  pPop: ['在本国访问量很高', 'Among the most visited sites in the country', 'Entre las webs más visitadas del país', 'Parmi les sites les plus visités du pays'],
  noData: ['还没有核查到足够的资料，暂不打分。', 'We do not have enough verified data to score this operator yet.', 'Aún no hay datos verificados suficientes para puntuar.', 'Pas encore assez de données vérifiées pour noter cet opérateur.'],
  payUnk: ['承诺时间和用户出款记录都还没有核实。', 'Promised times and real payouts are not confirmed yet.', 'Plazos prometidos y pagos reales aún sin confirmar.', 'Délais annoncés et paiements réels non confirmés.'],
  dataT: ['数据来源', 'Data sources', 'Fuentes de datos', 'Sources des données'],
  dataP: ['牌照、主体和网址来自各国监管机构的公开名册。热度分档来自 Chrome 用户体验报告（CC BY-SA 4.0），不是访问人数。成立年份来自 Wikidata（CC0）。支付方式只写平台官网写明的。iPhone 应用和评分来自各国 App Store，英国处罚记录来自 Gambling Commission。查不到的一律写「未确认」。', 'Licences, entities and web addresses come from each regulator’s public register. Popularity tiers come from the Chrome UX Report (CC BY-SA 4.0) and are not visitor numbers. Founding years come from Wikidata (CC0). Payment methods are listed only if the operator’s own site states them. iPhone apps and their ratings come from each country’s App Store, and UK penalties from the Gambling Commission. Anything we cannot trace reads “Not confirmed”.', 'Licencias, titulares y direcciones salen del registro público de cada regulador. Los niveles de popularidad salen del Chrome UX Report (CC BY-SA 4.0) y no son cifras de visitas. Los años de fundación, de Wikidata (CC0). Los métodos de pago solo figuran si los indica la web del operador. Las apps de iPhone y sus notas salen de la App Store de cada país, y las sanciones británicas, de la Gambling Commission. Lo que no podemos comprobar aparece como «Sin confirmar».', 'Licences, titulaires et adresses proviennent du registre public de chaque régulateur. Les niveaux de popularité viennent du Chrome UX Report (CC BY-SA 4.0) et ne sont pas des nombres de visites. Les années de création viennent de Wikidata (CC0). Les moyens de paiement ne figurent que si le site de l’opérateur les indique. Les applications iPhone et leurs notes viennent de l’App Store de chaque pays, et les sanctions britanniques de la Gambling Commission. Ce que nous ne pouvons pas vérifier est noté « Non confirmé ».'],
  register: ['官方名册', 'Official register', 'Registro oficial', 'Registre officiel'],
  crumbHome: ['首页', 'Home', 'Inicio', 'Accueil'],
  odds: ['赔率计算器', 'Odds calculator', 'Calculadora de cuotas', 'Calculateur de cotes'],
  oddsP: ['换算小数、分数和美式赔率，算出隐含概率、派彩和庄家抽水。', 'Convert decimal, fractional and American odds, and see implied probability, returns and the bookmaker’s margin.', 'Convierte cuotas decimales, fraccionarias y americanas, y calcula probabilidad implícita, premio y margen de la casa.', 'Convertissez les cotes décimales, fractionnaires et américaines, et calculez probabilité implicite, gain et marge du bookmaker.'],
  oddsV: ['赔率（2.50、6/4 或 +150）', 'Odds (2.50, 6/4 or +150)', 'Cuota (2.50, 6/4 o +150)', 'Cote (2.50, 6/4 ou +150)'],
  oddsS: ['投注额', 'Stake', 'Importe apostado', 'Mise'],
  oDec: ['小数赔率', 'Decimal', 'Decimal', 'Décimale'], oFrac: ['分数赔率', 'Fractional', 'Fraccionaria', 'Fractionnaire'], oUs: ['美式赔率', 'American', 'Americana', 'Américaine'],
  oProb: ['隐含概率', 'Implied probability', 'Probabilidad implícita', 'Probabilité implicite'], oRet: ['总派彩（含本金）', 'Total return, stake included', 'Cobro total, con lo apostado', 'Retour total, mise comprise'], oWin: ['净赢', 'Profit', 'Ganancia', 'Gain net'],
  marginT: ['算庄家抽水', 'Bookmaker margin', 'Margen de la casa', 'Marge du bookmaker'],
  marginP: ['填入同一场比赛的全部赔率。隐含概率相加超过 100% 的部分就是抽水，越低对你越有利。', 'Enter the price of every outcome in one market. The implied probabilities add up to more than 100%, and the excess is the margin. Lower is better for you.', 'Introduce la cuota de cada resultado de un mercado. Las probabilidades suman más de 100 % y el exceso es el margen. Cuanto más bajo, mejor para ti.', 'Saisissez la cote de chaque issue d’un marché. Les probabilités dépassent 100 % et l’excédent est la marge. Plus elle est basse, mieux c’est.'],
  margin: ['抽水', 'Margin', 'Margen', 'Marge'], outcome1: ['结果 {n}', 'Outcome {n}', 'Resultado {n}', 'Issue {n}'],
  badOdds: ['请输入有效赔率', 'Enter valid odds', 'Introduce una cuota válida', 'Saisissez une cote valide'],
  // 搜索结果里的标题和摘要
  tHome: ['{s}持牌博彩网站：评测、投诉与论坛', 'Licensed Betting Sites {in}: Reviews, Complaints, Forum', 'Casas de apuestas {in}: opiniones, reclamaciones y foro', 'Sites de paris {in} : avis, réclamations et forum'],
  dHome: ['查{s}博彩网站的牌照、主体、支付方式和用户评价，提交投诉，和其他玩家交流。每条资料都有来源。', 'Check licences, owners, payment methods and user reviews for betting sites {in}. File a complaint or ask other players. Every fact has a source.', 'Consulta licencias, titulares, métodos de pago y opiniones de las casas de apuestas {in}. Presenta una reclamación o pregunta en el foro. Cada dato tiene fuente.', 'Consultez licences, titulaires, moyens de paiement et avis sur les sites de paris {in}. Déposez une réclamation ou posez vos questions. Chaque donnée a sa source.'],
  tIntl: ['各国持牌博彩网站导航、评测与论坛', 'Licensed Betting Sites by Country: Reviews and Forum', 'Casas de apuestas con licencia por país: opiniones y foro', 'Sites de paris agréés par pays : avis et forum'],
  tOps: ['{s}博彩网站排行 {y}：{n} 家持牌平台', 'Top Betting Sites {in} {y}: {n} Licensed Bookmakers', 'Casas de apuestas {in} {y}: {n} con licencia', 'Sites de paris sportifs {in} {y} : {n} agréés'],
  dOps: ['比较{s} {n} 家持牌博彩网站的牌照、热度、支付方式和用户评价。{d} 与 {rs} 名册核对。', 'Compare {n} licensed betting sites {in} by popularity, payment methods and user reviews. Checked against the {rs} register on {d}.', 'Compara {n} casas de apuestas con licencia {in}: popularidad, métodos de pago y opiniones. Cotejadas con el registro de {rs} el {d}.', 'Comparez {n} sites de paris agréés {in} : popularité, moyens de paiement et avis. Vérifiés dans le registre de {rs} le {d}.'],
  dLand: ['{h}：{n} 家持牌平台，附牌照、热度和用户评价。{d} 核对。', '{h}: {n} licensed operators with licence details, popularity and user reviews. Checked {d}.', '{h}: {n} operadores con licencia, popularidad y opiniones. Revisado el {d}.', '{h} : {n} opérateurs agréés, avec licence, popularité et avis. Vérifié le {d}.'],
  tOp: ['{o} 评测（{s}）：牌照、支付与投诉', '{o} Review {in}: Licence, Payments, Complaints', '{o} {in}: opiniones, licencia y pagos', 'Avis {o} {in} : agrément, paiements, réclamations'],
  dOp: ['{o} 在{s}是否合法？持牌主体 {e}，许可 {lic}，登记网址 {dom}。查看支付方式、用户评价和投诉。', 'Is {o} legal {in}? Licensed entity {e}, licence {lic}, registered address {dom}. See payment methods, user reviews and complaints.', '¿Es legal {o} {in}? Titular {e}, licencia {lic}, dirección registrada {dom}. Métodos de pago, opiniones y reclamaciones.', '{o} est-il légal {in} ? Titulaire {e}, licence {lic}, adresse enregistrée {dom}. Moyens de paiement, avis et réclamations.'],
  hOp: ['{o} 评测', '{o} review', '{o}: opiniones', 'Avis {o}'],
  tCases: ['{s}博彩网站投诉：不给提款怎么办', 'Betting Site Complaints {in}: What to Do', 'Quejas y reclamaciones a casas de apuestas {in}', 'Réclamation contre un site de paris {in}'],
  tBoard: ['{b} - {s}博彩论坛', '{b}: Betting Forum {in}', '{b}: foro de apuestas {in}', '{b} : forum de paris {in}'],
  tProt: ['{s}戒赌求助与负责任博彩', 'Responsible Gambling: Free Help {in}', 'Juego responsable: ayuda gratuita {in}', 'Jeu responsable : aide gratuite {in}'],
  tGuides: ['博彩入门指南', 'Betting Guides for Beginners', 'Guías de apuestas para principiantes', 'Guides de paris pour débutants'],
  tLaw: ['{s}博彩合法吗？监管机构、年龄与持牌品类', 'Is Online Betting Legal {in}? Rules and Regulator', '¿Es legal apostar en línea {in}? Reglas y regulador', 'Les paris en ligne sont-ils légaux {in} ? Règles et autorité'],
  dLaw: ['{s}的博彩监管机构、最低年龄、持牌线上品类，以及怎么核对牌照。', 'Who regulates betting {in}, the minimum age, which online products are licensed and how to check a licence.', 'Quién regula las apuestas {in}, la edad mínima, qué juegos en línea tienen licencia y cómo comprobarla.', 'Qui régule les paris {in}, l’âge minimum, les jeux en ligne autorisés et comment vérifier un agrément.'],
  dCases: ['{s}的博彩网站不给提款或封号怎么办：官方投诉步骤、时限，以及玩家公开的投诉和处理结果。', 'A betting site {in} won’t pay out or closed your account? See the official complaint steps, time limits and public cases.', '¿Una casa de apuestas {in} no paga o cerró tu cuenta? Pasos oficiales para reclamar, plazos y casos públicos.', 'Un site de paris {in} refuse de payer ou bloque votre compte ? Démarches officielles, délais et cas publics.'],
  dForum: ['博彩玩家论坛：求助、各国政策、玩家保护和平台经验。内容经审核，不含推广码。', 'A moderated betting forum: help, national rules, safer gambling and operator experiences. No promo codes.', 'Foro de apuestas moderado: ayuda, normas por país, juego seguro y experiencias. Sin códigos promocionales.', 'Forum de paris modéré : aide, règles par pays, jeu responsable et expériences. Sans codes promo.'],
  tFines: ['被英国博彩委员会处罚的博彩网站（{y}）', 'Betting Sites Fined by the UK Gambling Commission ({y})', 'Casas de apuestas sancionadas por la UKGC ({y})', 'Sites de paris sanctionnés par la UKGC ({y})'],
  dFines: ['2024 年以来被 UKGC 罚款或和解的英国博彩网站：金额、日期、原因和官方记录链接。', 'UKGC fines and settlements for UK betting sites since 2024: amount, date, reason and a link to each official record.', 'Multas y acuerdos de la UKGC con casas de apuestas británicas desde 2024: importe, fecha, motivo y enlace oficial.', 'Amendes et accords de la UKGC avec des sites britanniques depuis 2024 : montant, date, motif et lien officiel.'],
  tPartner: ['博彩网站广告位与联盟合作', 'Advertise Your Betting Site: Ads and Affiliate Deals', 'Publicidad y afiliación para casas de apuestas', 'Publicité et affiliation pour sites de paris'],
  dPartner: ['持牌博彩公司可以在这里订广告位、谈佣金合作或更正资料。付费不影响排名和评分。', 'Licensed bookmakers can book ads, agree affiliate terms or correct their data here. Payment never changes rank or score.', 'Los operadores con licencia pueden contratar anuncios, acordar comisiones o corregir datos. Pagar no cambia el puesto ni la nota.', 'Les opérateurs agréés peuvent réserver une publicité, convenir d’une commission ou corriger leurs données. Payer ne change ni rang ni note.'],
  dGuides: ['博彩入门指南：核对牌照、读懂奖金条款、提现、身份验证和识别骗局。', 'Plain betting guides: check a licence, read bonus terms, withdraw money, pass identity checks and spot scams.', 'Guías claras de apuestas: comprobar licencias, leer bonos, retirar dinero, verificar identidad y detectar estafas.', 'Guides de paris clairs : vérifier un agrément, lire un bonus, retirer son argent, vérifier son identité, repérer les arnaques.']
});
