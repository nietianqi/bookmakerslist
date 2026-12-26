'use strict';
{
// 同一份代码在两处运行：浏览器里负责交互，服务器里（GraalJS）输出完整 HTML 供搜索引擎读取。
const WEB = typeof document !== 'undefined';
// ---------- 状态：语言、国家、页面来自网址，业务数据全部来自服务端 ----------
const KEY = 'bml-ui-1', WEIGHTS = { pay: 30, comp: 25, terms: 20, prot: 15, trans: 10 };
let S = { lang: 'en', c: 'XX', cmp: [] }, R = 'home';       // R：当前路由，写法见 seo.js
if (WEB) {
  try { S.cmp = JSON.parse(localStorage.getItem(KEY) || '{}').cmp || []; } catch { /* 无本地存储时用默认值 */ }
  const p = parsePath(location.pathname); if (p) { S.lang = p.lang; S.c = p.c; R = p.route; } else R = 'none';
}
const save = () => { try { localStorage.setItem(KEY, JSON.stringify({ cmp: S.cmp })); } catch { /* 忽略 */ } };
let D = null, look = {}, auth = {}, authErr = '', busy = false;      // D：服务端按当前国家级别返回的数据

const F0 = { prod: '', pay: '', sup: '', cur: '', min: '', free: false, fast: false, stream: false, app: false, offer: false };
const WIDE = WEB ? matchMedia('(min-width:901px)') : { matches: false };       // 宽屏时筛选栏常开
if (WEB) WIDE.addEventListener('change', () => { F.open = undefined; if (D && ['operators', 'best'].includes(route()[0])) render(true); });
const F = { ...F0, sort: 'vis' };       // 目录筛选
let rateDraft = {}, rateErr = '', aux = { key: '', d: null }, bizMonth = new Date().toISOString().slice(0, 7), dealOp = '';
let lead = {}, leadErr = '', leadDone = false, query = '', code = 200, step = 1, draft = {}, postDraft = {}, postErr = '', fileErr = '', dep = null;

// ---------- 工具 ----------
const $ = id => document.getElementById(id);
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const li = () => LANGS.findIndex(l => l[0] === S.lang);
const tag = () => LANGS[li()][2];
// 法语标点前用不换行空格
const fr = s => S.lang === 'fr' ? s.replace(/ ([:;?!»])/g, '\u00a0$1').replace(/« /g, '«\u00a0') : s;
const t = (k, v = {}) => fr(STR[k] ? STR[k][li()] : k).replace(/\{(\w+)\}/g, (_, x) => v[x] ?? '');
const fmts = {}, fmt = (type, opt) => fmts[tag() + type + JSON.stringify(opt)] ??= new Intl[type](tag(), opt);       // 创建格式化对象很慢，缓存起来
const n4 = o => { const x = o[S.lang]; return Array.isArray(x) ? x.map(fr) : fr(x); };
const cn = (c = D.page) => n4(D.countries[c].n);
const C = () => D.countries[D.page];
const inC = (c = D.page) => (IN[c] || [cn(c), cn(c), cn(c), cn(c)])[li()];
const regName = () => { const r = C().reg, s = REG_SHORT[D.page]; return r ? (REG_ART[D.page]?.[li()] || '') + esc(r) + (s ? ` (${s})` : '') : ''; };
const tidy = x => x.replace(/ {2,}/g, ' ').replace(/ ([?:,.]|$)/g, (m, e) => S.lang === 'fr' && /[?:]/.test(e) ? m : e).trim();
// 带国家的文案：{in} 是「在某国」，{s} 是标题里的国家名
const tc = (k, v = {}, c = D.page) => tidy(t(k, { in: inC(c), s: S.lang === 'zh' ? inC(c) : cn(c), y: new Date().getFullYear(), reg: regName(), rs: REG_SHORT[D.page] || esc(C().reg), ...v }));
const url = (r, lang = S.lang, c = S.c) => pathOf(r, lang, c, r.startsWith('t-') ? D?.threads.find(x => x.id === r.slice(2))?.t : '');
const linked = h => h.replace(/href="#([\w-]+)"/g, (_, r) => `href="${url(r)}"`);       // 模板里写 #路由，输出时换成真实网址
const lv = () => D.lv;
const HOUR = 36e5;
const date = ts => fmt('DateTimeFormat', { year: 'numeric', month: 'short', day: 'numeric' }).format(ts);
const cash = (n, c = D.page) => fmt('NumberFormat', { style: 'currency', currency: D.countries[c].cur, maximumFractionDigits: 0 }).format(n);
const cashQ = n => n === null || n === undefined ? t('unknown') : cash(n);
const num = n => fmt('NumberFormat', { maximumFractionDigits: 1 }).format(n);
const byId = id => D.ops.find(o => o.id === id);
const list = () => [...D.ops];
const some = v => v === null || v === undefined || v === '' ? t('unknown') : v;
const mk = o => o.m;
const paid = o => !!mk(o).partner;       // 服务端只在 L3 国家返回合作关系
const staffOnly = () => !!D.admin;

// 请求统一带上语言和页面国家，权限由服务端判断
async function api(path, body) {
  const [p, q = ''] = path.split('?');
  try {
    const r = await fetch(`/api/${p}?${new URLSearchParams({ lang: S.lang, c: S.c })}${q && '&' + q}`, body ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) } : {});
    const j = await r.json(); return r.ok ? j : { error: STR[j.error] ? j.error : 'eServer' };
  } catch { return { error: 'offline' }; }
}
const errTxt = e => e[0] === 'r' && e !== 'required' ? t('blocked', { r: t(e) }) : t(e);
const toast = m => { const e = $('toast'); e.textContent = m; e.classList.add('on'); clearTimeout(toast.t); toast.t = setTimeout(() => e.classList.remove('on'), 3600); };

// 语言：网站首页由服务端按浏览器语言跳转。直接打开某个语言的链接时不强行跳走，只提示有母语版本；手动选过语言后不再提示
const saved = () => /(?:^|; )lang=(zh|en|es|fr)(?:;|$)/.exec(document.cookie)?.[1];
const keepLang = l => { document.cookie = `lang=${l}; path=/; max-age=31536000; samesite=lax${location.protocol === 'https:' ? '; secure' : ''}`; $('hint').hidden = true; };
function hint() {
  const own = (navigator.languages || [navigator.language]).map(l => l.slice(0, 2).toLowerCase()).find(l => LANGS.some(x => x[0] === l)), v = route()[0], e = $('hint');
  e.hidden = !own || own === S.lang || !!saved() || v === 't' || v === 'none' || STAFF.includes(v); if (e.hidden) return;
  const i = LANGS.findIndex(l => l[0] === own); e.lang = LANGS[i][2]; e.setAttribute('role', 'region'); e.setAttribute('aria-label', STR.language[i]);
  e.innerHTML = `<p>${STR.hintHas[i]}</p><div class="row"><a class="btn sm main" href="${url(R, own)}" data-lang="${own}" hreflang="${LANGS[i][2]}">${STR.hintGo[i]}</a><button class="btn sm" id="hint-no" data-a="stay">${STR.hintNo[i]}</button></div>`;
}

// 评分：公式与业务文档第 06 章一致
function score(o) {
  if (!o.s) return { rows: [], few: false, total: null };
  const few = o.nc < 5, keys = Object.keys(WEIGHTS).filter(k => !(few && k === 'comp'));
  const base = keys.reduce((a, k) => a + WEIGHTS[k], 0);
  const rows = keys.map(k => { const w = WEIGHTS[k] * 100 / base; return { k, w, pct: o.s[k], pts: w * o.s[k] / 100 }; });
  const total = Math.max(0, rows.reduce((a, r) => a + r.pts, 0) - (punished(o) ? 10 : 0));
  return { rows, few, total: o.np < 20 ? null : Math.round(total * 10) / 10 };
}
const band = v => v >= 80 ? 'high' : v >= 60 ? 'mid' : 'low';
const scoreBox = o => { const v = score(o).total; return `<div class="score">${v === null ? `<span>${t('noScore')}</span>` : `<b class="num">${num(v)}</b><span>${t(band(v))}</span>`}</div>`; };

// 骑师彩衣：每个平台的识别图案，避免使用任何真实标志
let uid = 0;
function silk([p, a, b, slv]) {
  const id = 'k' + (++uid), body = 'M34 14 L20 20 L4 50 L17 58 L27 44 L27 92 L73 92 L73 44 L83 58 L96 50 L80 20 L66 14 Q50 27 34 14Z';
  const art = {
    hoops: [28, 48, 68].map(y => `<rect x="24" y="${y}" width="52" height="10" fill="${b}"/>`).join(''),
    stripes: [30, 46, 62].map(x => `<rect x="${x}" y="8" width="8" height="90" fill="${b}"/>`).join(''),
    chevron: `<path d="M24 34 50 54 76 34V50L50 70 24 50Z" fill="${b}"/>`,
    spots: [[38, 38], [62, 38], [50, 54], [38, 70], [62, 70], [50, 86]].map(([x, y]) => `<circle cx="${x}" cy="${y}" r="5.5" fill="${b}"/>`).join(''),
    halves: `<rect x="50" y="8" width="26" height="90" fill="${b}"/>`,
    sash: `<path d="M27 24 40 14 76 80 66 94Z" fill="${b}"/>`,
    cross: `<path d="M44 8H56V48H76V60H56V96H44V60H24V48H44Z" fill="${b}"/>`,
    diamond: `<path d="M50 32 68 55 50 78 32 55Z" fill="${b}"/>`, blank: ''
  }[p];
  return `<svg viewBox="0 0 100 100" aria-hidden="true"><clipPath id="${id}"><path d="${body}"/></clipPath><path d="M34 16Q50 2 66 16" fill="none" stroke="#c79a63" stroke-width="3"/><g clip-path="url(#${id})"><rect width="100" height="100" fill="${a}"/>${art}<path d="M4 50 20 20 30 16 27 44 17 58ZM96 50 80 20 70 16 73 44 83 58Z" fill="${slv}"/><path d="M58 0H100V100H64Q70 50 58 0Z" fill="#000" opacity=".13"/></g><path d="${body}" fill="none" stroke="#0a2a1e" stroke-opacity=".35" stroke-width="1.2"/><path d="M34 14Q50 27 66 14" fill="none" stroke="#0a2a1e" stroke-opacity=".5" stroke-width="2.4"/></svg>`;
}

// ---------- 片段 ----------
const head = (h, p = '', extra = '') => `<div class="pagehead"><div class="wrap"><h1>${h}</h1>${p ? `<p>${p}</p>` : ''}${extra}</div></div>`;
const facts = rows => `<dl class="facts">${rows.map(([a, b]) => `<dt>${a}</dt><dd>${b}</dd>`).join('')}</dl>`;
const prods = a => (a || []).map(p => t(p)).join(' · ');
const chText = c => t(c[0], c[0] === 'chLimit' ? { a: cash(c[2]), b: cash(c[3]) } : { a: c[2], b: c[3] });
const chFor = o => o.ch.filter(c => c[0] !== 'chWager' || mk(o).bonus);
const fol = id => !!D.me?.follows.includes(id);
const relTag = o => `<span class="tag ${paid(o) ? 'p' : ''}">${t(paid(o) ? 'partner' : o.com ? 'partnerElse' : 'noCommercial')}</span>`;
const cmpBtn = (o, c = 'sm') => `<button class="btn ${c} ${S.cmp.includes(o.id) ? 'on' : ''}" id="cmp-${o.id}" data-a="cmp" data-v="${o.id}" aria-pressed="${S.cmp.includes(o.id)}">${t(S.cmp.includes(o.id) ? 'inCmp' : 'addCmp')}</button>`;
const findBox = () => `<form class="find" id="find" role="search" action="${url('search')}"><label class="vh" for="q">${t('search')}</label><input id="q" name="q" type="search" autocomplete="off" placeholder="${t('searchPh')}" value="${esc(query)}"><button class="btn main">${t('search')}</button></form>`;
const opt = (v, label, cur) => `<option value="${v}" ${v === cur ? 'selected' : ''}>${label}</option>`;

const PAYS = { visa: 'Visa', mastercard: 'Mastercard', paypal: 'PayPal', applepay: 'Apple Pay', googlepay: 'Google Pay', skrill: 'Skrill', neteller: 'Neteller', trustly: 'Trustly', paysafecard: 'paysafecard', spei: 'SPEI', oxxo: 'OXXO', yape: 'Yape', plin: 'Plin', pagoefectivo: 'PagoEfectivo', pse: 'PSE', nequi: 'Nequi', daviplata: 'DaviPlata', efecty: 'Efecty', astropay: 'AstroPay', bancolombia: 'Bancolombia' };
const payName = k => k === 'bank' ? t('bankT') : PAYS[k] || k;
const langName = l => { try { return fmt('DisplayNames', { type: 'language' }).of(l); } catch { return l; } };
const curName = c => { try { return `${c} · ${fmt('DisplayNames', { type: 'currency' }).of(c)}`; } catch { return c; } };
const stars = v => `<span class="stars" style="--v:${v}" aria-hidden="true"></span>`;
const rated = o => o.r.avg !== undefined;
const userBox = o => rated(o) ? `<b class="num">${num(o.r.avg)}</b> ${stars(o.r.avg)} <span class="small dim">${t('nRates', { n: num(o.r.n) })}</span>` : `<span class="small dim">${t('fewR', { n: o.r.n })}</span>`;
// 外链只在 L3 国家出现，全部经服务端记录后跳转
const params = o => Object.entries(o).map(([k, v]) => k + '=' + encodeURIComponent(v)).join('&');       // 服务端渲染环境没有 URLSearchParams
const goBtn = (o, src, cls = 'sm', ad) => lv() < 3 ? '' : `<a class="btn main ${cls}" href="/go/${o.id}?${esc(params({ c: D.page, lang: S.lang, src, ...(ad ? { ad } : {}) }))}" target="_blank" rel="${paid(o) ? 'sponsored ' : ''}nofollow noopener" aria-label="${t('visitB')} ${o.name}">${t('visitB')}</a>`;
const vis = o => mk(o).vis || 0, byPop = () => D.ops.some(o => mk(o).pop);       // 有热度分档的国家一律按分档排，不和估算访问量混用
const heat = o => byPop() ? -(mk(o).pop || 1e9) : vis(o), byHeat = (a, b) => heat(b) - heat(a) || a.name.localeCompare(b.name);
const heatTxt = o => byPop() ? mk(o).pop ? t('popT', { n: num(mk(o).pop) }) : t('unknown') : vis(o) ? num(vis(o)) : t('unknown'), heatName = () => t(byPop() ? 'popD' : 'visitsD');
// 应用资料来自 App Store 公开接口，m.ios = [编号, 名称, 评分, 评分数, 日期]。处罚来自英国公开记录，m.acts 为空数组表示查过没有
const hasApp = o => o.app || !!mk(o).ios, iosTxt = a => a[2] ? t('iosR', { r: num(a[2]), c: num(a[3]) }) : '';
const iosBox = a => { const n = t('iosA', { n: esc(a[1]) }); return `${lv() < 3 ? n : `<a href="https://apps.apple.com/${D.page.toLowerCase()}/app/id${+a[0]}" target="_blank" rel="nofollow noopener">${n}</a>`} <span class="small dim">${[iosTxt(a), t('iosD', { d: date(Date.parse(a[4])) })].filter(Boolean).join(S.lang === 'zh' ? '，' : ', ')}</span>`; };
const acts = o => mk(o).acts || [], fresh = x => Date.now() - Date.parse(x.d) < 365 * 864e5, punished = o => o.pen || acts(o).some(fresh), fined = () => D.page === 'GB' && lv() >= 2 ? list().filter(o => acts(o).length).sort((a, b) => a.name.localeCompare(b.name)) : [];
const actWhy = x => { const s = x.w.map(w => t('w_' + w)).join(t('andMore')); return s[0].toUpperCase() + s.slice(1); }, actLink = x => `<a href="https://www.gamblingcommission.gov.uk/public-register/regulatory-action/detail/${+x.id}" target="_blank" rel="nofollow noopener">${t('finL')}</a>`;
const actRow = x => `<li><div class="row"><b>${cash(x.a)}</b><span class="tag">${t(x.k)}</span><span class="push small dim">${date(Date.parse(x.d))}</span></div><p>${actWhy(x)}${x.j ? ` (${t('joint')})` : ''}</p><p class="small">${actLink(x)}</p></li>`;
const place = (o, ops) => 1 + ops.filter(x => heat(x) > heat(o)).length;       // 同一档名次相同
const rankNote = () => byPop() ? t('popP', { d: fmt('DateTimeFormat', { year: 'numeric', month: 'long', timeZone: 'UTC' }).format(Date.parse(D.ops.find(o => mk(o).popAt)?.m.popAt + '-01')) }) : t('topP');
const top = f => (a, b) => (f(b) ?? -1) - (f(a) ?? -1) || byHeat(a, b), scored = () => D.ops.some(o => score(o).total !== null);
const SORT = { vis: byHeat, user: top(o => o.r.avg), score: top(o => score(o).total), fast: (a, b) => (a.np < 20) - (b.np < 20) || (a.med ?? 1e9) - (b.med ?? 1e9) || byHeat(a, b), new: top(o => o.year), name: (a, b) => a.name.localeCompare(b.name) };
const ranked = () => list().sort(byHeat), lastCheck = (ops = D.ops) => date(Math.max(...ops.map(o => mk(o).chk)));
const names = (ops, n = 3) => ops.slice(0, n).map(o => o.name).join(t('andMore'));
const adsIn = p => D.ads.filter(a => a.slot.startsWith(p) && byId(a.op));
const offerTxt = o => { const b = mk(o).bonus; return b ? t('offerLead', { a: cash(b[0]), b: cash(b[0]), t: cash(b[0] * b[1]) }) : ''; };

// 榜单：ad 有值时是广告行，不占名次
const opRow = (o, n, src = 'list', ad) => `<article class="rk ${ad ? 'ad' : ''}" ${ad ? `data-ad="${ad}"` : ''}><span class="no">${ad ? `<span class="tag p">${t('adTag')}</span>` : n || ''}</span><a class="pic" href="#op-${o.id}" tabindex="-1" aria-hidden="true">${silk(o.silk)}</a>
  <div class="nm"><h3><a href="#op-${o.id}">${o.name}</a></h3><p class="small dim">${prods(mk(o).prod)}</p>${R === 'best-apps' && mk(o).ios && iosTxt(mk(o).ios) ? `<p class="small">${iosTxt(mk(o).ios)}</p>` : ''}${o.com ? `<p class="small rel">${t(paid(o) ? 'partner' : 'partnerElse')}</p>` : ''}</div>
  <div class="c"><i>${heatName()}</i><b class="num ${byPop() ? 'mid' : ''}">${heatTxt(o)}</b></div><div class="c us"><i>${t('uRate')}</i><span>${userBox(o)}</span></div><div class="c">${!scored() ? `<i>${t('licNo')}</i><span class="small lic">${mk(o).lic}</span>` : `<i>${t('sScore')}</i>` + (score(o).total === null ? `<span class="small dim">${t('noScore')}</span>` : `<b class="num">${num(score(o).total)}</b>`)}</div>
  <div class="act">${goBtn(o, ad ? 'ad' : src, 'sm', ad)}<a class="btn sm ${lv() < 3 ? 'main' : ''}" href="#op-${o.id}">${t('review')}</a><button class="btn sm ${S.cmp.includes(o.id) ? 'on' : ''}" id="cmp-${ad || 'r'}-${o.id}" data-a="cmp" data-v="${o.id}" aria-pressed="${S.cmp.includes(o.id)}" aria-label="${t(S.cmp.includes(o.id) ? 'inCmp' : 'addCmp')}: ${o.name}">${t('compare')}</button></div></article>`;
const board = (ops, src, ads = [], mid = [], tied = true) => { const rows = ops.map((o, i) => opRow(o, tied ? place(o, ops) : i + 1, src)), at = Math.min(5, rows.length); rows.splice(at, 0, ...mid.map(a => opRow(byId(a.op), 0, src, a.id)));
  return `<div class="board"><div class="rkh small dim" aria-hidden="true"><span>#</span><span></span><span>${t('opName')}</span><span>${heatName()}</span><span>${t('uRate')}</span><span>${t(scored() ? 'sScore' : 'licNo')}</span><span></span></div>${ads.map(a => opRow(byId(a.op), 0, src, a.id)).join('')}${rows.join('')}</div>`; };
const revRow = (r, op) => `<li><div class="row">${op ? `<a href="#op-${r.op}">${byId(r.op).name}</a>` : `<b>${esc(r.by)}</b>`}${stars(r.stars)}<span class="vh">${r.stars} / 5</span>${r.mine ? `<span class="tag">${t('rYou')}</span>` : ''}${r.st === 'ok' ? '' : `<span class="tag p">${t(r.st === 'wait' ? 'pending' : 'rejected')}</span>`}<span class="small dim push">${date(r.at)}</span></div>${r.body ? `<p style="overflow-wrap:anywhere">${esc(r.body)}</p>` : ''}${op ? `<p class="small dim">${esc(r.by)}</p>` : ''}</li>`;

const caseRow = c => { const o = byId(c.op); return `<li><div class="row"><a href="#case-${c.id.toLowerCase()}">${c.id} · ${t(c.ty)}</a><span class="tag ${c.st === 3 ? 'ok' : c.st > 3 ? 'bad' : ''}">${t('st' + c.st)}</span>${c.mine ? `<span class="tag p">${t('mineTag')}</span>` : ''}<span class="push num">${c.amt ? cash(c.amt, c.c) : ''}</span></div><p class="small dim">${o.name} · ${date(c.ev[0][1])}${c.st === 1 || c.st === 2 || c.st === 0 ? ' · ' + t('due', { n: left(c) }) : ''}</p></li>`; };
const left = c => Math.max(0, Math.round(96 - (Date.now() - c.ev[c.ev.length - 1][1]) / HOUR));
const cases = () => D.cases;
const BOARDS = () => D.boards;
const threads = () => D.threads;
const thRow = x => `<li><div class="row"><a href="#t-${x.id}">${esc(x.t)}</a>${x.p[0].st === 'wait' ? `<span class="tag p">${t('pending')}</span>` : ''}</div><p class="small dim">${t(x.b)} · ${t('replies', { n: x.p.length - 1 })} · ${date(x.p[0].at)}</p></li>`;

const inp = (id, label, v, type = 'text', more = '') => `<div class="field"><label for="${id}">${label}</label><input id="${id}" type="${type}" value="${esc(v)}" ${more}></div>`;
const pickF = (id, label, os, cur = '') => `<div class="field"><label for="${id}">${label}</label><select id="${id}">${os.map(([v, l]) => opt(v, l, cur)).join('')}</select></div>`;

// 着陆页：按品类、支付方式、需求筛选。不足 3 家或等于全部平台的页面不让搜索引擎收录
const licensedNew = () => { const Y = 3 * 365 * 864e5, on = o => mk(o).since && Date.now() - Date.parse(mk(o).since) < Y, n = D.ops.filter(on).length; return n * 2 > D.ops.length ? () => false : on; };       // 超过一半都是新牌照，说明是全国换证，不是新平台
const LAND_FIT = { new: o => licensedNew()(o) || new Date().getFullYear() - o.year <= 3, apps: hasApp, live: o => o.stream, fast: o => o.np >= 20 && o.med <= 24 };
const landOps = k => ranked().filter(['sports', 'casino', 'racing', 'poker'].includes(k) ? o => mk(o).prod?.includes(k) : LAND_FIT[k] || (o => mk(o).pays?.includes(k)));
const landKind = k => LAND[k] ? k : 'pay', landName = k => tidy(fr(LAND[landKind(k)][li()]).replace('{p}', payName(k)).replace('{in}', inC()));
const landKeys = () => lv() < 2 ? [] : [...C().prod, 'new', 'apps', 'live', 'fast', ...new Set(D.ops.flatMap(o => mk(o).pays || []))];
const landGood = k => { const n = landOps(k).length; return n >= 3 && n < D.ops.length; };
const linksTo = (h, a) => a.length ? `<section class="stackv"><h2>${h}</h2><ul class="links">${a.map(([r, l, n]) => `<li><a href="${r}">${l}</a>${n ? ` <span class="small dim">${n}</span>` : ''}</li>`).join('')}</ul></section>` : '';
const topics = skip => linksTo(t('byTopic'), landKeys().filter(k => k !== skip && landGood(k)).map(k => ['#best-' + k, landName(k), num(landOps(k).length)]).concat(skip !== 'fines' && fined().length ? [['#fines', t('fines'), num(fined().length)]] : []));
const openC = () => Object.keys(D.countries).filter(c => D.countries[c].lv >= 2 && D.countries[c].count > 0 && lv());
const lands = () => linksTo(t('byCountry'), openC().filter(c => c !== D.page).map(c => [url('operators', S.lang, c), tc('sitesIn', {}, c), t('nLic', { n: num(D.countries[c].count) })]));
const explore = skip => { const a = topics(skip) + lands(); return a && `<div class="sec"><div class="wrap half">${a}</div></div>`; };
const lawful = () => lv() >= 2 && D.ops.length > 0 && !!C().reg;
// 四语问答取当前语言，并填入 {in}、{reg} 等
const said = (a, x = {}) => tidy(fr(a[li()]).replace(/\{(\w+)\}/g, (_, k) => ({ in: inC(), reg: regName(), ...x })[k] ?? ''));
const srcLink = (u, at = RULES_AT) => `<a class="small" href="${esc(u)}" target="_blank" rel="nofollow noopener">${t('srcAt', { d: date(at) })}</a>`;
const asked = (list, x) => list.map(([q, a]) => [said(q, x), said(a, x)]), ruled = list => list.map(r => [said(r.q), `${said(r.a)} ${srcLink(r.src, r.at)}`]);
function faq() {
  const [v, a] = route(), q = (k, x) => [tc(k + 'Q', x), tc(k + 'A', x)], r = ranked(), rules = RULES[D.page];
  if (v === 'g') return (D.guides.find(g => g.id === a)?.q?.[S.lang] || []).map(p => p.map(x => fr(esc(x))));
  if (v === 'odds') return asked(ODDS_Q);
  if (v === 'calc') return Object.hasOwn(CALC, a) && lv() >= NEED[v] ? c4(CALC[a].q).map(p => p.map(fr)) : [];
  if (lv() < NEED[v] || !C().reg) return [];
  const check = q('fCheck'), age = q('fAge', { a: C().age }), legal = lawful() ? [q('fLegal', { n: num(D.ops.length), d: lastCheck(), names: names(r) })] : [];
  if (v === 'operators' && lawful()) return [...legal.map(([x, y]) => [LICENSED_Q[D.page] ? said(LICENSED_Q[D.page]) : x, y]), q('fBest'), ...asked(LIST_Q), check, age];
  if (v === 'country') return [...ruled(rules?.law || []), ...legal, age, check];
  if (v === 'fines') { const f = fined(), x = f.flatMap(o => acts(o).map(a => ({ o, a }))).sort((p, q) => q.a.a - p.a.a)[0]; return x ? asked(FINE_Q, { n: num(f.length), names: f.map(o => o.name).join(t('andMore')), top: `${cash(x.a.a)} (${x.o.name})`, d: lastCheck(f) }) : []; }
  if (v === 'complaints') return rules?.pay ? [...(rules.wait ? ruled([rules.wait]) : []), ...asked(CASE_Q)] : [];
  if (v === 'best') { const ops = landKeys().includes(a) ? landOps(a) : []; return ops.length ? asked(LAND_Q[landKind(a)] || [], { p: payName(a), names: names(ops, 5) }) : []; }
  const o = v === 'op' && byId(a); if (!o) return [];
  const m = mk(o), x = { o: o.name, e: m.ent || o.ent, lic: m.lic, dom: m.dom || o.domain, d: date(m.chk), p: (m.pays || []).map(payName).join(t('andMore')) };
  return [q('oLegal', x), ...(m.prod?.length ? [[tc('oProdQ', x), prods(m.prod)]] : []), [tc('oPayQ', x), t(m.pays?.length ? 'oPayA' : 'oPayN', x)], check];
}
const faqList = () => { const f = faq(); return f.length ? `<h2>${t('faq')}</h2><div class="faq">${f.map(([q, a]) => `<div><h3>${q}</h3><p>${a}</p></div>`).join('')}</div>` : ''; };
const faqBox = (soft = 'soft') => { const f = faqList(); return f && `<div class="sec ${soft}"><div class="wrap stackv">${f}</div></div>`; };

// 赔率换算，纯函数。支持小数、分数、美式写法
function readOdds(x) {
  const s = String(x).trim().replace(',', '.'); let m;
  if ((m = /^([+-])(\d{3,6})$/.exec(s))) return m[1] === '+' ? 1 + m[2] / 100 : 1 + 100 / m[2];
  if ((m = /^(\d{1,5})\/(\d{1,5})$/.exec(s)) && +m[2]) return 1 + m[1] / m[2];
  return /^\d{1,6}(\.\d{1,4})?$/.test(s) && +s > 1 ? +s : null;
}
function fraction(d) { let best = [1, 1, 9]; for (let b = 1; b <= 100; b++) { const a = Math.round((d - 1) * b), e = Math.abs(a / b - (d - 1)); if (a && e < best[2] - 1e-9) best = [a, b, e]; } return `${best[0]}/${best[1]}`; }
const n2 = n => fmt('NumberFormat', { maximumFractionDigits: 2 }).format(n), calc = { v: '2.50', s: '10', m: ['2.10', '3.40', '3.60'] };
const oddsOut = () => { const d = readOdds(calc.v), k = Math.max(0, +String(calc.s).replace(',', '.') || 0); return d && d > 1 ? facts([[t('oDec'), n2(d)], [t('oFrac'), fraction(d)], [t('oUs'), d >= 2 ? '+' + Math.round((d - 1) * 100) : '−' + Math.round(100 / (d - 1))], [t('oProb'), n2(100 / d) + ' %'], [t('oRet'), n2(d * k)], [t('oWin'), n2((d - 1) * k)]]) : `<p class="note">${t('badOdds')}</p>`; };
const marginOut = () => { const a = calc.m.filter(x => String(x).trim()).map(readOdds); return a.length > 1 && a.every(Boolean) ? facts([[t('margin'), n2((a.reduce((p, d) => p + 1 / d, 0) - 1) * 100) + ' %']]) : `<p class="note">${t('badOdds')}</p>`; };

// 投注计算器。算法和文案在 calc.js
const c4 = a => { const x = a[li()]; return typeof x === 'string' ? fr(x) : x; }, CALC_KEYS = Object.keys(CALC), calcName = r => r === 'odds' ? t('odds') : c4(CALC[r.slice(5)].h);
const readStake = x => { const s = String(x).trim().replace(',', '.'); return /^\d{1,9}(\.\d{1,4})?$/.test(s) && +s > 0 ? +s : null; };
const sysLegs = () => tool.lucky15.legs.slice(0, SYSTEMS[tool.lucky15.y][1]);
function calcForm(k) {
  const s = tool[k], pick = (id, label, opts) => `<div class="field"><label for="${id}">${label}</label><select id="${id}" data-tool="${id.slice(3)}">${opts}</select></div>`;
  const field = (id, label, v) => inp(id, label, v, 'text', `data-tool="${id.slice(3)}" autocomplete="off"`), legs = k === 'lucky15' ? sysLegs() : s.legs;
  const stake = field('tl-s', t({ acca: 'oddsS', lucky15: 'perBet', eachway: 'ewS', dutch: 'totS' }[k]), s.s);
  if (k === 'eachway') return field('tl-o', t('oddsV'), s.o) + `<div class="half tight">${stake}${pick('tl-f', t('ewF'), Object.keys(FRACTIONS).map(f => opt(f, f, s.f)).join(''))}</div>`;
  const sys = k === 'lucky15' ? pick('tl-y', t('sysT'), Object.entries(SYSTEMS).map(([y, [n, l, a, b]]) => opt(y, t('sysN', { n, l, b: systemBet(Array(l).fill([1, 'w']), a, b).lines }), s.y)).join('')) : '';
  const rows = legs.map(([o, r], i) => k === 'dutch' ? field('tl-o' + i, t('outO', { n: i + 1 }), o) : `<div class="half tight">${field('tl-o' + i, t('legO', { n: i + 1 }), o)}${pick('tl-r' + i, t('legR', { n: i + 1 }), ['w', 'v', 'l'].map(x => opt(x, t('r' + x.toUpperCase()), r)).join(''))}</div>`).join('');
  const more = MAX_LEGS[k] ? `<p><button class="btn sm" id="tl-add" data-a="leg" data-v="1" ${legs.length >= MAX_LEGS[k] ? 'disabled' : ''}>${t(k === 'dutch' ? 'addOut' : 'addLeg')}</button> <button class="btn sm" id="tl-cut" data-a="leg" data-v="-1" ${legs.length <= 2 ? 'disabled' : ''}>${t(k === 'dutch' ? 'cutOut' : 'cutLeg')}</button></p>` : '';
  return sys + stake + rows + more;
}
function calcOut(k) {
  const s = tool[k], stake = readStake(s.s), bad = m => `<p class="note">${t(m)}</p>`; if (!stake) return bad('badStake');
  if (k === 'eachway') {
    const d = readOdds(s.o); if (!d) return bad('badOdds'); const e = eachWay(d, stake, FRACTIONS[s.f]), line = r => t('ewR', { r: n2(r), w: n2(r - e.stake) });
    return facts([[t('totS'), n2(e.stake)], [t('ewO'), n2(e.place)], [t('ewW'), line(e.won)], [t('ewP'), line(e.placed)], [t('ewL'), line(0)]]);
  }
  const legs = (k === 'lucky15' ? sysLegs() : s.legs).map(([o, r]) => [readOdds(o), r]); if (!legs.every(x => x[0])) return bad('badOdds');
  if (k === 'acca') { const d = comboOdds(legs), all = comboOdds(legs.map(x => [x[0], x[1] === 'v' ? 'v' : 'w'])); return facts([[t('comboO'), n2(all)], [t('allWin'), n2(100 / all) + ' %'], [t('oRet'), n2(d * stake)], [t('oWin'), n2((d - 1) * stake)]]); }
  if (k === 'lucky15') { const [, , a, b] = SYSTEMS[s.y], x = systemBet(legs, a, b), cost = x.lines * stake; return facts([[t('lines'), num(x.lines)], [t('totS'), n2(cost)], [t('oRet'), n2(x.ret * stake)], [t('oWin'), n2(x.ret * stake - cost)]]); }
  const x = dutching(legs.map(l => l[0]), stake);
  return facts([...x.stakes.map((v, i) => [t('outS', { n: i + 1 }), n2(v)]), [t('book'), n2(x.book * 100) + ' %'], [t('anyR'), n2(x.ret)], [t('oWin'), n2(x.ret - stake)]]) + (x.book > 1 ? `<p class="note">${t('bookBad')}</p>` : '');
}

// ---------- 页面 ----------
const V = {
  home() {
    const open = lv() >= 2 && D.ops.length > 0, near = lands(), ops = ranked(), feat = adsIn('home');
    const pegs = !open ? `<div class="pegs">${Array.from({ length: 7 }, () => `<div class="peg">${silk(['blank', '#e9f1ec', '', '#dbe7e0'])}</div>`).join('')}</div>`
      : feat.length ? `<div class="pegs feat">${feat.map(a => { const o = byId(a.op); return `<article class="peg" data-ad="${a.id}">${silk(o.silk)}<div><p><span class="tag p">${t('adTag')}</span></p><h3><a href="#op-${o.id}">${o.name}</a></h3><p class="small">${offerTxt(o) || prods(mk(o).prod)}</p><p>${goBtn(o, 'ad', 'sm', a.id)}</p></div></article>`; }).join('')}</div>` : '';
    const ch = ops.flatMap(o => chFor(o).map(c => ({ o, c }))).sort((a, b) => b.c[1] - a.c[1]).slice(0, 5), rv = D.reviews.filter(r => r.st === 'ok' && r.body).slice(0, 4);
    const changes = `<h2>${t('recent')}</h2><ul class="list">${ch.map(({ o, c }) => `<li><div class="row"><a href="#op-${o.id}">${o.name}</a><span class="push small dim">${date(c[1])}</span></div><p>${chText(c)}</p></li>`).join('')}</ul>`;
    return `<div class="hero ${pegs ? '' : 'plain'}"><div class="wrap"><h1>${tc('heroTitle')}</h1><p>${t(open || D.page === 'XX' ? 'heroSub' : 'heroSubInfo')}</p>${findBox()}</div>${pegs ? `<div class="pegrail"><div class="wrap">${pegs}</div></div>` : ''}</div>
    ${open ? `<div class="sec"><div class="wrap stackv"><h2>${tc('topT')}</h2><p class="dim">${rankNote()} <a href="#method">${t('method')}</a></p>${board(ops.slice(0, 10), 'home', adsIn('top'))}<p><a class="btn" href="#operators">${t('allOps')}</a></p></div></div>` : ''}
    ${!open && near ? `<div class="sec"><div class="wrap">${near}</div></div>` : ''}<div class="sec ${open ? 'soft' : ''}"><div class="wrap two"><section class="stackv">${!open ? `<h2>${t('guides')}</h2>${guideList()}` : rv.length ? `<h2>${t('latestR')}</h2><ul class="list">${rv.map(r => revRow(r, 1)).join('')}</ul>` : changes}</section><section class="stackv">${countryBox()}</section></div></div>
    <div class="sec ${open ? '' : 'soft'}"><div class="wrap ${rv.length ? 'half' : ''}">${rv.length ? `<section class="stackv">${changes}</section>` : ''}<section class="stackv"><h2>${t('hot')}</h2><ul class="list">${threads().slice(0, 4).map(thRow).join('')}</ul><p><a class="btn" href="#forum">${t('allThreads')}</a></p></section></div></div>${open ? explore() : ''}`;
  },
  operators() {
    const fit = o => { const m = mk(o); return (!F.prod || m.prod?.includes(F.prod)) && (!F.pay || m.pays?.includes(F.pay)) && (!F.sup || m.langs?.includes(F.sup)) && (!F.cur || m.curs?.includes(F.cur)) && (!F.min || o.r.avg >= +F.min) && (!F.free || !o.com) && (!F.fast || (o.np >= 20 && o.med <= 24)) && (!F.stream || o.stream) && (!F.app || hasApp(o)) && (!F.offer || !!m.bonus); };
    const ops = list().filter(fit).sort(SORT[F.sort]), ads = p => adsIn(p).filter(a => fit(byId(a.op))), have = k => [...new Set(list().flatMap(o => mk(o)[k] || []))].sort();
    const on = Object.keys(F0).filter(k => k !== 'prod' && F[k]).length, sel = (k, lab, os) => `<div class="field"><label for="f-${k}">${t(lab)}</label><select id="f-${k}" data-f="${k}">${opt('', t('any'), F[k])}${os.map(([v, l]) => opt(v, l, F[k])).join('')}</select></div>`;
    const chk = (k, lab) => `<label class="chk"><input type="checkbox" id="f-${k}" data-f="${k}" ${F[k] ? 'checked' : ''}><span>${t(lab)}</span></label>`;
    if (!D.ops.length) return head(tc('topT'), t('noneYet')) + explore();
    return head(tc('topT'), `${rankNote()} <a href="#method">${t('method')}</a> ${t('updated', { d: lastCheck() })}`) + `<div class="sec"><div class="wrap">
      <div class="boards" role="group" aria-label="${t('product')}">${['', ...C().prod.filter(p => D.ops.some(o => mk(o).prod?.includes(p)))].map(p => `<button class="btn sm ${F.prod === p ? 'on' : ''}" id="cat-${p}" data-a="cat" data-v="${p}" aria-pressed="${F.prod === p}">${t(p || 'all')}</button>`).join('')}</div>
      <div class="side"><details class="filt" id="filt" ${F.open ?? WIDE.matches ? 'open' : ''}><summary class="btn" id="fsum">${t('filters')}${on ? ` (${on})` : ''}</summary><div class="stackv">
        ${sel('pay', 'payW', have('pays').map(k => [k, payName(k)]))}${sel('sup', 'supLang', have('langs').map(k => [k, langName(k)]))}${sel('cur', 'curr', have('curs').map(k => [k, curName(k)]))}${sel('min', 'minR', [['4', '4 / 5'], ['3', '3 / 5'], ['2', '2 / 5']])}
        <div>${scored() ? chk('fast', 'within24') : ''}${chk('stream', 'fStream')}${chk('app', 'fApp')}${lv() === 3 ? chk('offer', 'fOffer') : ''}${chk('free', 'noPartner')}</div>${on ? `<button class="btn sm" id="clr" data-a="clear">${t('clear')}</button>` : ''}</div></details>
      <div><div class="tools"><p role="status"><b>${t('found', { n: num(ops.length) })}</b></p><div class="f push"><label class="lab small" for="f-sort">${t('sort')}</label><select id="f-sort" data-f="sort">${[['vis', byPop() ? 'popD' : 'sVis'], ['user', 'uRate'], ...(scored() ? [['score', 'sScore'], ['fast', 'sFast']] : []), ['new', 'sNew'], ['name', 'sName']].map(([v, l]) => opt(v, t(l), F.sort)).join('')}</select></div></div>
      ${ops.length ? board(ops, 'list', ads('top'), ads('mid'), F.sort === 'vis') : `<div class="stackv"><p>${t('noneMatch')}</p><p><button class="btn" id="clr2" data-a="clear">${t('clear')}</button></p></div>`}</div></div></div></div>${faqBox()}${explore()}`;
  },
  best(k) {
    if (!landKeys().includes(k)) return blocked(t('notFound'), '');
    const ops = landOps(k);
    return head(landName(k), `${t(ops.length ? 'landP' : 'landNone', { n: num(ops.length), m: num(D.ops.length) })} ${ops.length ? t('updated', { d: lastCheck(ops) }) : ''}`) + `<div class="sec"><div class="wrap stackv"><p class="note">${fr(LAND_TIP[landKind(k)][li()])}</p>${ops.length ? `${board(ops, 'list')}<p class="small dim">${rankNote()} <a href="#method">${t('method')}</a></p>` : ''}<p><a class="btn" href="#operators">${t('allOps')}</a></p></div></div>${faqBox()}${explore(k)}`;
  },
  odds() {
    return head(t('odds'), t('oddsP')) + `<div class="sec"><div class="wrap two"><section class="stackv"><div class="half tight">${inp('od-v', t('oddsV'), calc.v, 'text', 'data-calc="v" autocomplete="off"')}${inp('od-s', t('oddsS'), calc.s, 'text', 'data-calc="s" inputmode="decimal" autocomplete="off"')}</div><div id="odds-out" aria-live="polite">${oddsOut()}</div></section>
      <section class="stackv"><h2>${t('marginT')}</h2><p>${t('marginP')}</p>${[0, 1, 2].map(i => inp('mg-' + i, t('outcome1', { n: i + 1 }), calc.m[i], 'text', `data-calc="${i}" autocomplete="off"`)).join('')}<div id="mg-out" aria-live="polite">${marginOut()}</div></section></div></div>
    <div class="sec soft"><div class="wrap half">${linksTo(t('calcMore'), CALC_KEYS.map(k => ['#calc-' + k, calcName('calc-' + k)]))}<section class="stackv"><h2>${t('guides')}</h2>${guideList()}</section></div></div>${faqBox('')}`;
  },
  calcs() {
    return head(t('calcs'), t('calcsP')) + `<div class="sec"><div class="wrap stackv"><ul class="list">${['odds', ...CALC_KEYS.map(k => 'calc-' + k)].map(r => `<li><a href="#${r}">${calcName(r)}</a><p class="small dim">${r === 'odds' ? t('oddsP') : c4(CALC[r.slice(5)].p)}</p></li>`).join('')}</ul><p class="note">${t('calcNote')}</p></div></div>`;
  },
  calc(k) {
    if (!Object.hasOwn(CALC, k)) return blocked(t('notFound'), '');
    const c = CALC[k];
    return head(c4(c.h), c4(c.p)) + `<div class="sec"><div class="wrap two"><section class="stackv">${calcForm(k)}</section><section class="stackv"><div id="tl-out" class="stackv" aria-live="polite">${calcOut(k)}</div><p class="note">${t('calcNote')}</p></section></div></div>
    <div class="sec soft"><div class="wrap two"><section class="stackv"><h2>${t('calcHow')}</h2>${c4(c.how).map(x => `<p>${fr(x)}</p>`).join('')}</section>${linksTo(t('calcMore'), ['odds', ...CALC_KEYS.map(x => 'calc-' + x)].filter(r => r !== 'calc-' + k).map(r => ['#' + r, calcName(r)]))}</div></div>${faqBox('')}`;
  },
  op(id) {
    const o = byId(id); if (!o) return blocked(tc('notListedT', { c: cn() }), t('notListedP'));
    const m = mk(o), s = score(o), rc = cases().filter(c => c.op === id), th = threads().filter(x => x.op === id), mx = Math.max(o.prom || 0, o.med || 0) || 1;
    if (dep === null || dep.id !== id + D.page) dep = { id: id + D.page, v: m.bonus ? m.bonus[0] : 0 };
    const rk = ranked(), pos = place(o, rk), known = s.rows.length, ent = m.ent || o.ent, dom = m.dom || o.domain, rv = D.reviews.filter(r => r.op === id), enough = o.np >= 20, wager = m.bonus?.[1];
    const good = [[enough && o.med <= 24, 'pFast'], [o.tools?.length === 3, 'pTools'], [o.fee === 0, 'pFee'], [o.nc >= 5 && o.s?.comp >= 80, 'pComp'], [o.stream, 'fStream'], [hasApp(o), 'fApp'], [m.pop <= 1000, 'pPop'], [new Date().getFullYear() - o.year >= 20, 'pOld', o.year]], bad = [[enough && o.med > o.prom, 'cSlow'], [punished(o), 'cPen'], [wager >= 5, 'cWager'], [!enough, 'cFew'], [o.tools && o.tools.length < 3, 'cTools'], [o.nc >= 5 && o.s?.comp < 60, 'cComp']];
    const points = (a, c) => `<ul class="pc ${c}">${a.filter(x => x[0]).map(x => `<li>${t(x[1], { n: x[2] || wager })}</li>`).join('')}</ul>`, yn = v => t(v ? 'yes' : v === false ? 'no' : 'unknown');
    return `<div class="pagehead"><div class="wrap ophead">${silk(o.silk)}<div class="stackv"><h1>${tc('hOp', { o: o.name })}</h1><div class="row">${relTag(o)}<span class="tag">${t('licValid')} · ${t('checked', { d: date(m.chk) })}</span></div>
      <div class="row">${goBtn(o, 'op', '')}${cmpBtn(o, '')}<button class="btn ${fol(id) ? 'on' : ''}" id="fol" data-a="fol" data-v="${id}" aria-pressed="${fol(id)}">${t(fol(id) ? 'following' : 'follow')}</button></div>${paid(o) ? `<p class="small">${t('partnerNote')}</p>` : ''}</div>
      <dl class="kpi"><div><dt>${t('rank')}</dt><dd>${pos}<small> / ${rk.length}</small></dd></div><div><dt>${heatName()}</dt><dd>${byPop() ? `<small>${heatTxt(o)}</small>` : heatTxt(o)}</dd></div><div><dt>${t('sScore')}</dt><dd>${s.total === null ? `<small>${t('noScore')}</small>` : num(s.total)}</dd></div></dl></div></div>
    <div class="sec"><div class="wrap two flip"><section class="stackv"><h2>${t('uRate')}</h2>${rated(o) ? `<div class="big"><b>${num(o.r.avg)}</b><span>${stars(o.r.avg)}<br><span class="small dim">${t('nRates', { n: num(o.r.n) })}</span></span></div><div>${[5, 4, 3, 2, 1].map(k => `<div class="bar dist"><span>${k} ★</span><i><u style="width:${o.r['d' + k] / o.r.n * 100}%"></u></i><span class="num">${num(o.r['d' + k])}</span></div>`).join('')}</div>${facts([1, 2, 3, 4, 5].filter(k => o.r['s' + k]).map(k => [t('s_' + k), `${num(o.r['s' + k])} / 5`]))}` : `<p class="note">${t('fewR', { n: o.r.n })}</p>`}</section>
      <section class="stackv"><h2>${t('prosCons')}</h2><div class="half">${points(good, 'good')}${points(bad, 'bad')}</div><h2 style="margin-top:14px">${t('features')}</h2>${facts([[t('products'), prods(m.prod) || t('unknown')], [t('payW'), (m.pays || []).map(payName).join(' · ') || t('unknown')], [t('curr'), (m.curs || []).join(' · ') || t('unknown')], [t('supLang'), (m.langs || []).map(langName).join(' · ') || t('unknown')], [t('liveS'), yn(o.stream)], [t('appS'), m.ios ? iosBox(m.ios) : yn(o.app)], [t('support'), yn(o.chat)], [t('founded'), o.year || t('unknown')]])}</section></div></div>
    <div class="sec soft"><div class="wrap two"><section class="stackv"><h2>${t('scoreHow')}</h2>
      ${s.total === null ? `<p class="note">${t(known ? 'noScoreP' : 'noData')}</p>` : ''}<div>${s.rows.map(r => `<div class="bar"><span>${t(r.k)}</span><i><u style="width:${r.pct}%"></u></i><span class="num"><b>${num(r.pts)}</b> / ${num(r.w)}</span></div>`).join('')}</div>
      ${s.few ? `<p class="small dim">${t('redistributed')}</p>` : ''}${punished(o) ? `<p class="note bad">${t('penalty')}: <b>−10</b></p>` : ''}<p class="small dim">${t('scoreWarn')} <a href="#method">${t('method')}</a></p></section>
      <section class="stackv"><h2>${t('licence')}</h2>${facts([[t('regulator'), esc(C().reg)], [t('licNo'), m.lic], [t('entity'), ent], [t('domain'), dom], ...(m.since ? [[t('since'), date(Date.parse(m.since))]] : []), ...(m.src ? [[t('source'), `<a href="${m.src}" target="_blank" rel="nofollow noopener">${t('openSrc')}</a>`]] : [])])}<p><button class="btn sm" id="fixit" data-a="fix" data-v="${id}">${t('fixIt')}</button></p></section></div></div>${m.acts ? `<div class="sec"><div class="wrap stackv"><h2>${t('record')}</h2>${m.acts.length ? `<ul class="list">${m.acts.map(actRow).join('')}</ul><p><a href="#fines">${t('hFines')}</a></p>` : `<p>${t('recNone')}</p>`}</div></div>` : ''}
    <div class="sec"><div class="wrap two"><section class="stackv"><h2>${t('money')}</h2>
      ${o.prom || enough ? `<div><div class="bar"><span>${t('promised')}</span><i><u style="width:${o.prom / mx * 100}%"></u></i><b>${t('hours', { n: o.prom })}</b></div><div class="bar"><span>${t('reported')}</span><i><u class="${o.med > o.prom ? 'slow' : ''}" style="width:${o.np < 20 ? 0 : o.med / mx * 100}%"></u></i><b>${o.np < 20 ? t('unknown') : t('hours', { n: o.med })}</b></div></div>` : `<p class="note">${t('payUnk')}</p>`}
      <p class="small dim">${t('reports', { n: num(o.np) })}</p>${facts([[t('minDep'), cashQ(m.min)], [t('maxOut'), cashQ(m.max)], [t('fee'), t(o.fee === 0 ? 'none' : 'unknown')], [t('tools'), toolsTxt(o)]])}</section>
      ${lv() === 3 && m.bonus ? offer(m) : `<section class="stackv"><h2>${t('history')}</h2>${hist(o)}</section>`}</div></div>
    <div class="sec soft" id="rate"><div class="wrap two"><section class="stackv"><h2>${t('reviewsT')}</h2>${rv.filter(r => r.body || r.mine).length ? `<ul class="list">${rv.filter(r => r.body || r.mine).map(r => revRow(r)).join('')}</ul>` : `<p class="dim">${t(S.lang === 'zh' ? 'zhRate' : 'noneYet')}</p>`}</section>${S.lang === 'zh' ? '' : `<section class="stackv"><h2>${t('rateT')}</h2>${rateBox(id, rv.find(r => r.mine))}</section>`}</div></div>
    <div class="sec"><div class="wrap half"><section class="stackv"><h2>${t('relCases')}</h2>${rc.length ? `<ul class="list">${rc.map(caseRow).join('')}</ul>` : `<p class="dim">${t('noneYet')}</p>`}<p><a class="btn" href="#file">${t('fileCase')}</a></p></section>
      <section class="stackv">${lv() === 3 && m.bonus ? `<h2>${t('history')}</h2>${hist(o)}` : ''}${S.lang === 'zh' ? '' : `<h2>${t('relThreads')}</h2>${th.length ? `<ul class="list">${th.map(thRow).join('')}</ul>` : `<p class="dim">${t('noneYet')}</p>`}`}</section></div></div>${faqBox()}<div class="sec"><div class="wrap">${linksTo(tc('moreSites'), rk.filter(x => x !== o).slice(Math.max(0, Math.min(rk.indexOf(o) - 4, rk.length - 9)), Math.max(8, rk.indexOf(o) + 4)).map(x => ['#op-' + x.id, x.name]))}</div></div>`;
  },
  compare() {
    const ops = S.cmp.map(byId).filter(o => o), rest = list().filter(o => !S.cmp.includes(o.id));
    const add = rest.length && ops.length < 4 ? `<div class="tools" style="margin:20px 0 0"><div class="f"><label class="lab" for="addc">${t('addAnother')}</label><select id="addc" data-add>${opt('', '…', '')}${rest.map(o => opt(o.id, o.name)).join('')}</select></div></div>` : '';
    if (!ops.length) return head(t('cmpT')) + `<div class="sec"><div class="wrap stackv"><p>${t('cmpEmpty')}</p>${add}</div></div>`;
    const lim = o => cashQ(mk(o).max), rows = [
      [byPop() ? 'popD' : 'visitsD', heatTxt], ['uRate', o => rated(o) ? `${num(o.r.avg)} / 5` : t('fewR', { n: o.r.n })], ['sScore', o => { const v = score(o).total; return v === null ? t('noScore') : num(v); }], ['licNo', o => mk(o).lic, 1], ['products', o => prods(mk(o).prod) || t('unknown')], ['median', o => o.np < 20 ? t('unknown') : t('hours', { n: o.med })],
      ['payW', o => (mk(o).pays || []).map(payName).join(' · ') || t('unknown')], ['promised', o => o.prom ? t('hours', { n: o.prom }) : t('unknown')], ['minDep', o => cashQ(mk(o).min)], ['maxOut', lim], ['fee', o => t(o.fee === 0 ? 'none' : 'unknown')], ['tools', toolsTxt],
      ...(lv() === 3 ? [['offer', o => offerTxt(o) || t('none')]] : []), ['relation', relTag]];
    return head(t('cmpT'), t('cmpHint')) + `<div class="sec"><div class="wrap"><div class="scroll" tabindex="0" role="group" aria-label="${t('cmpT')}"><table class="cmp"><thead><tr><th></th>${ops.map(o => `<th scope="col">${silk(o.silk)}<a href="#op-${o.id}">${o.name}</a><br><button class="btn sm" style="margin-top:8px" id="rm-${o.id}" data-a="cmp" data-v="${o.id}">${t('remove')}</button> ${goBtn(o, 'cmp')}</th>`).join('')}</tr></thead><tbody>${rows.map(([k, f, same]) => { const v = ops.map(f), diff = !same && new Set(v).size > 1; return `<tr class="${diff ? 'diff' : ''}"><th scope="row">${t(k)}</th>${v.map(x => `<td>${x}</td>`).join('')}</tr>`; }).join('')}</tbody></table></div>${add}</div></div>`;
  },
  complaints() {
    const cs = cases(), done = cs.filter(c => c.st >= 3), clear = done.filter(c => c.st < 5), ok = clear.filter(c => c.st === 3);
    const how = RULES[D.page]?.pay, tips = ['before', 'withdrawals', 'account'].map(i => D.guides.find(g => g.id === i)).filter(Boolean);
    return head(tc('hCases'), t('caseLead'), `<p style="margin-top:18px"><a class="btn main" href="#file">${t('fileCase')}</a></p>`) + (how ? `<div class="sec soft"><div class="wrap two"><section class="stackv"><h2>${tc('howCase')}</h2><ol class="how">${how.s[li()].map(x => `<li>${fr(x)}</li>`).join('')}</ol><p>${srcLink(how.src, how.at)}</p>${(how.links || []).map(([u, l]) => `<p><a href="${esc(u)}" target="_blank" rel="nofollow noopener">${l[li()]}</a></p>`).join('')}</section>${linksTo(t('guides'), tips.map(g => ['#g-' + g.id, n4(g.t)]))}</div></div>` : '') + `<div class="sec"><div class="wrap stackv"><h2>${t('cmpl')}</h2>${done.length ? `<p>${t('outcome', { n: done.length, k: clear.length, r: ok.length })}</p>` : ''}${cs.length ? `<ul class="list">${cs.map(caseRow).join('')}</ul>` : `<p class="dim">${t('noneYet')}</p>`}</div></div>${faqBox()}`;
  },
  case(id) {
    const c = cases().find(x => x.id.toLowerCase() === id); if (!c) return blocked(t('notFound'), '');
    const o = byId(c.op);
    return head(`${c.id} · ${t(c.ty)}`, '', `<div class="row" style="margin-top:12px"><span class="tag p">${t('st' + c.st)}</span>${c.mine && !c.pub ? `<span class="tag">${t('privateTag')}</span>` : ''}${c.st < 3 ? `<span>${t('due', { n: left(c) })}</span>` : ''}</div>`) +
      `<div class="sec"><div class="wrap two"><section class="stackv"><h2>${t('timeline')}</h2><ul class="time">${c.ev.map(e => `<li><b>${t(e[0])}</b><br><span class="small dim">${date(e[1])}</span></li>`).join('')}</ul></section><section class="stackv">${facts([[t('chooseOp'), `<a href="#op-${o.id}">${o.name}</a>`], [t('type'), t(c.ty)], ...(c.amt ? [[t('amount').replace(/\s*[（(].*/, ''), cash(c.amt, c.c)]] : []), ...(c.story ? [[t('story'), esc(c.story)], [t('want'), esc(c.want)]] : [])])}${c.mine ? `${c.st === 2 ? `<p>${t('confirmAsk')}</p><div class="row"><button class="btn main" id="my-y" data-a="mycase" data-v="${c.id}:yes">${t('solvedYes')}</button><button class="btn" id="my-n" data-a="mycase" data-v="${c.id}:no">${t('solvedNo')}</button></div>` : ''}<p><button class="btn sm" id="my-p" data-a="mycase" data-v="${c.id}:pub">${t(c.pub ? 'pubOff' : 'pubOn')}</button></p>` : ''}<p><a class="btn" href="#complaints">${t('complaints')}</a></p></section></div></div>`;
  },
  file() {
    if (!D.me) return head(t('fileCase'), t('caseLead')) + `<div class="sec"><div class="wrap">${signBox()}</div></div>`;
    const d = draft, ops = list(), o = byId(d.op), e = fileErr ? `<p class="err" role="alert">${fileErr}</p>` : '';
    const steps = `<ol class="steps">${[1, 2, 3].map(i => `<li class="${i <= step ? 'on' : ''}" ${i === step ? 'aria-current="step"' : ''}>${t('s' + i)}</li>`).join('')}</ol>`;
    const nav = last => `<div class="row">${step > 1 ? `<button type="button" class="btn" id="bk" data-a="back">${t('back')}</button>` : ''}<button class="btn main" id="nx">${t(last ? 'send' : 'next')}</button></div>`;
    const body = step === 1 ? `<div class="field"><label for="d-op">${t('chooseOp')}</label><select id="d-op" data-d="op">${opt('', '…', d.op)}${ops.map(x => opt(x.id, x.name, d.op)).join('')}</select></div><div>${['q1', 'q2', 'q3'].map(q => `<label class="chk"><input type="checkbox" id="d-${q}" data-d="${q}" ${d[q] ? 'checked' : ''}><span>${t(q)}</span></label>`).join('')}</div>`
      : step === 2 ? `<div class="field"><label for="d-ty">${t('type')}</label><select id="d-ty" data-d="ty">${['tyDelay', 'tyKyc', 'tyTerms', 'tyExcl'].map(x => opt(x, t(x), d.ty || 'tyDelay')).join('')}</select></div><div class="field"><label for="d-amt">${t('amount')} · ${C().cur}</label><input id="d-amt" data-d="amt" inputmode="numeric" value="${esc(d.amt || '')}"></div><div class="field"><label for="d-story">${t('story')}</label><textarea id="d-story" data-d="story" placeholder="${t('storyPh')}" aria-describedby="sph">${esc(d.story || '')}</textarea><span class="small dim" id="sph">${t('storyPh')}</span></div><div class="field"><label for="d-want">${t('want')}</label><input id="d-want" data-d="want" value="${esc(d.want || '')}"></div>`
      : facts([[t('chooseOp'), o ? o.name : ''], [t('type'), t(d.ty || 'tyDelay')], ...(+d.amt ? [[t('amount').replace(/\s*[（(].*/, ''), cash(+d.amt)]] : []), [t('story'), esc(d.story)], [t('want'), esc(d.want)]]) + `<label class="chk"><input type="checkbox" id="d-pub" data-d="pub" ${d.pub ? 'checked' : ''}><span>${t('pub')}</span></label>`;
    return head(t('fileCase'), t('caseLead')) + `<div class="sec"><div class="wrap" style="max-width:760px">${steps}<form id="fcase" class="stackv" novalidate>${body}${e}${nav(step === 3)}</form></div></div>`;
  },
  forum(b) {
    const bs = BOARDS(), ts = threads().filter(x => !b || x.b === b);
    return head(t('forum'), '', `<p style="margin-top:14px"><a class="btn main" href="#new">${t('newThread')}</a></p>`) + `<div class="sec"><div class="wrap"><nav class="boards" aria-label="${t('boards')}"><a class="btn sm ${b ? '' : 'on'}" href="#forum">${t('all')}</a>${bs.map(x => `<a class="btn sm ${x === b ? 'on' : ''}" href="#board-${x}">${t(x)}</a>`).join('')}</nav>${b === 'bSafe' ? `<p class="note" style="margin-bottom:14px">${t('safeHint')} <a href="#protect">${t('protect')}</a></p>` : ''}${ts.length ? `<ul class="list">${ts.map(thRow).join('')}</ul>` : `<p class="dim">${t('noneYet')}</p>`}</div></div>`;
  },
  board(b) { return BOARDS().includes(b) ? V.forum(b) : V.forum(); },
  t(id) {
    const x = threads().find(y => y.id === id); if (!x) return blocked(t('notFound'), '');
    const o = x.op && byId(x.op);
    return head(esc(x.t), `${t(x.b)}${o ? ` · <a href="#op-${o.id}">${o.name}</a>` : ''}`) + `<div class="sec"><div class="wrap" style="max-width:860px">${x.p.map(p => `<article class="msg"><div class="row"><b>${esc(p.by)}</b>${p.role ? `<span class="tag ${p.role === 'rEditor' ? 'p' : ''}">${t(p.role)}</span>` : ''}${p.mine ? `<span class="tag">${t('rYou')}</span>` : ''}${p.st === 'wait' ? `<span class="tag p">${t('pending')}</span>` : ''}<span class="small dim push">${date(p.at)}</span></div><p>${esc(p.txt)}</p></article>`).join('')}
      ${x.p[0].st !== 'ok' ? '' : D.me ? `<form id="freply" class="stackv" data-t="${id}" style="margin-top:18px" novalidate><div class="field"><label for="p-body">${t('reply')}</label><textarea id="p-body" data-p="body">${esc(postDraft.body || '')}</textarea></div>${postErr ? `<p class="err" role="alert">${postErr}</p>` : ''}<p class="small dim">${t(S.lang === 'zh' ? 'pendingZh' : 'pendingNote')}</p><div><button class="btn main" id="rp">${t('reply')}</button></div></form>` : signBox()}</div></div>`;
  },
  new() {
    if (!D.me) return head(t('newThread')) + `<div class="sec"><div class="wrap">${signBox()}</div></div>`;
    const d = postDraft, bs = BOARDS(); if (!bs.includes(d.b)) d.b = bs[0];
    return head(t('newThread')) + `<div class="sec"><div class="wrap" style="max-width:760px"><form id="fpost" class="stackv" novalidate><div class="field"><label for="p-b">${t('boards')}</label><select id="p-b" data-p="b">${bs.map(b => opt(b, t(b), d.b)).join('')}</select></div>${d.b === 'bRate' ? `<div class="field"><label for="p-op">${t('chooseOp')}</label><select id="p-op" data-p="op">${opt('', '…', d.op)}${list().map(o => opt(o.id, o.name, d.op)).join('')}</select></div>` : ''}
      <div class="field"><label for="p-title">${t('title')}</label><input id="p-title" data-p="title" maxlength="120" value="${esc(d.title || '')}"></div><div class="field"><label for="p-body">${t('body')}</label><textarea id="p-body" data-p="body">${esc(d.body || '')}</textarea><span class="small dim">${t('tryRules')}</span></div>${postErr ? `<p class="err" role="alert">${postErr}</p>` : ''}<p class="small dim">${t(S.lang === 'zh' ? 'pendingZh' : 'pendingNote')}</p><div><button class="btn main" id="ps">${t('post')}</button></div></form></div></div>`;
  },
  guides() { return head(t('guides')) + `<div class="sec"><div class="wrap">${guideList()}</div></div>`; },
  g(id) { const g = D.guides.find(x => x.id === id); return g ? head(n4(g.t), g.p ? n4(g.p) : '') + `<div class="sec"><div class="wrap two"><section class="stackv"><ol class="how">${n4(g.s).map(s => `<li>${s}</li>`).join('')}</ol>${faqList()}</section><section class="stackv"><h2>${t('guides')}</h2>${guideList(id)}</section></div></div><div class="sec soft"><div class="wrap">${linksTo(t('calcs'), ['odds', ...CALC_KEYS.map(k => 'calc-' + k)].map(r => ['#' + r, calcName(r)]))}</div></div>` : blocked(t('notFound'), ''); },
  country() { return head(C().reg ? tc('tLaw') : tc('yourCountry', { c: cn() }), C().reg ? tc('dLaw') : '') + `<div class="sec"><div class="wrap two"><section class="stackv">${countryBox(1)}</section><section class="stackv"><h2>${tc('localHelp', { c: cn() })}</h2>${helpList()}</section></div></div>${faqBox()}${explore()}`; },
  protect() {
    return head(t('protLead'), t('protP')) + `<div class="sec"><div class="wrap two"><section class="stackv"><h2>${t('p1')}</h2><ol class="how"><li>${t('p1a')}</li><li>${t('p1b')}</li><li>${t('p1c')}</li></ol></section><section class="stackv"><h2>${tc('localHelp', { c: cn() })}</h2>${helpList()}</section></div></div>`;
  },
  // 英国监管处罚一览。同一案子涉及两家平台时各列一行，并注明合计
  fines() {
    const f = fined(); if (!f.length) return blocked(t('notFound'), '');
    const rows = f.flatMap(o => acts(o).map(x => [o, x])).sort((a, b) => b[1].d.localeCompare(a[1].d) || a[0].name.localeCompare(b[0].name)), td = (k, h) => `<td data-l="${t(k)}">${h}</td>`;
    return head(t('hFines'), t('finesP', { d: lastCheck(f) })) + `<div class="sec"><div class="wrap"><table class="stack"><thead><tr>${['opName', 'finD', 'finA', 'finW', 'finL'].map(k => `<th scope="col">${t(k)}</th>`).join('')}</tr></thead><tbody>${rows.map(([o, x]) => `<tr>${td('opName', `<a href="#op-${o.id}">${o.name}</a>`)}${td('finD', date(Date.parse(x.d)))}${td('finA', `<span><b class="num">${cash(x.a)}</b> <span class="small dim">${t(x.k)}${x.j ? `, ${t('joint')}` : ''}</span></span>`)}${td('finW', actWhy(x))}${td('finL', actLink(x))}</tr>`).join('')}</tbody></table></div></div>${faqBox()}${explore('fines')}`;
  },
  promo() {
    const d = lead, f = (id, k, type = 'text', more = '') => `<div class="field"><label for="ld-${id}">${t(k)}</label><input id="ld-${id}" type="${type}" data-w="${id}" value="${esc(d[id] || '')}" ${more}></div>`;
    return head(t('hPartner'), t('parP')) + `<div class="sec"><div class="wrap two"><section class="stackv"><h2>${t('parT')}</h2><ul class="pc good">${STR.parL[li()].map(x => `<li>${fr(x)}</li>`).join('')}</ul><p class="note">${t('parN')}</p><p><a href="#method">${t('method')}</a></p></section>
      <section class="stackv"><h2>${t('parF')}</h2>${leadDone ? `<p class="note" role="status">${t('ldDone')}</p>` : `<form id="flead" class="stackv" novalidate><div class="field"><label for="ld-kind">${t('ldKind')}</label><select id="ld-kind" data-w="kind">${['ad', 'aff', 'fix', 'other'].map(k => opt(k, t('ld_' + k), d.kind || 'ad')).join('')}</select></div>${f('company', 'ldCo', 'text', 'maxlength="120" autocomplete="organization"')}${f('site', 'ldSite', 'text', 'maxlength="200" inputmode="url"')}${f('email', 'email', 'email', 'maxlength="200" autocomplete="email"')}<div class="field"><label for="ld-body">${t('ldBody')}</label><textarea id="ld-body" data-w="body" maxlength="3000">${esc(d.body || '')}</textarea></div>${leadErr ? `<p class="err" role="alert">${leadErr}</p>` : ''}<p class="small dim">${t('ldPriv')}</p><div><button class="btn main" id="ld-go">${t('send')}</button></div></form>`}</section></div></div>`;
  },
  method() {
    const mx = Math.max(...Object.values(WEIGHTS));
    return head(t('method'), t('methP')) + `<div class="sec"><div class="wrap two"><section class="stackv"><h2>${t('weight')}</h2><div>${Object.entries(WEIGHTS).map(([k, w]) => `<div class="bar"><span>${t(k)}</span><i><u style="width:${w / mx * 100}%"></u></i><b>${w}</b></div>`).join('')}</div><p>${t('uRateP')}</p><h2>${t('rankT')}</h2><p>${byPop() ? rankNote() : t('rankP')}</p><p class="note">${t('moneyP')}</p><p class="small dim">${t('scoreWarn')}</p></section><section class="stackv"><h2>${t('dataT')}</h2><p>${t('dataP')}</p><ul class="links">${Object.keys(D.countries).filter(c => D.countries[c].regUrl).map(c => `<li><a href="${esc(D.countries[c].regUrl)}" rel="nofollow noopener" target="_blank">${esc(D.countries[c].reg)}</a> <span class="small dim">${cn(c)}</span></li>`).join('')}</ul><h2>${t('corr')}</h2><ul class="list">${D.corrections.map(c => `<li><span class="small dim">${date(c.at)}</span><p>${n4(c.t)}</p></li>`).join('')}</ul></section></div></div>`;
  },
  search() {
    const q = query.trim(), k = q.toLowerCase(); if (!q) return head(t('search'), '', findBox()) + `<div class="sec"><div class="wrap stackv"><h2>${t('guides')}</h2>${guideList()}</div></div>`;
    const isDom = look.dom, own = look.own && byId(look.own), { fake, away } = look, ops = own ? [own] : isDom ? [] : list().filter(o => o.name.toLowerCase().includes(k));
    const gs = isDom ? [] : D.guides.filter(g => (n4(g.t) + n4(g.s).join(' ')).toLowerCase().includes(k)), ts = isDom ? [] : threads().filter(x => (x.t + x.p.map(p => p.txt).join(' ')).toLowerCase().includes(k));
    return head(t('resFor', { q: esc(q) }), '', findBox()) + `<div class="sec"><div class="wrap stackv">${fake ? `<div class="note bad"><h2>${t('fakeT')}</h2><p>${t('fakeP', { q: esc(q) })}</p></div>` : ''}${away ? `<div class="note"><b>${tc('notListedT', { c: cn() })}</b><p>${t('notListedP')}</p></div>` : ''}${ops.length ? `<h2>${t('operators')}</h2><div>${ops.map(o => opRow(o, 0, 'search')).join('')}</div>` : ''}${gs.length ? `<h2>${t('guides')}</h2><ul class="list">${gs.map(g => `<li><a href="#g-${g.id}">${n4(g.t)}</a></li>`).join('')}</ul>` : ''}${ts.length ? `<h2>${t('forum')}</h2><ul class="list">${ts.map(thRow).join('')}</ul>` : ''}${!fake && !away && !ops.length && !gs.length && !ts.length ? `<p>${t('noRes')}</p>` : ''}</div></div>`;
  },
  mine() {
    if (!D.me) return head(t('mine')) + `<div class="sec"><div class="wrap">${signBox()}</div></div>`;
    const none = `<p class="dim">${t('noneYet')}</p>`, f = D.me.follows.map(byId).filter(Boolean), cs = cases().filter(c => c.mine), ps = D.me.posts, st = x => t({ wait: 'pending', ok: 'approved', no: 'rejected' }[x.st]);
    return head(esc(D.me.name), '', `<div class="row" style="margin-top:14px"><button class="btn" id="out" data-a="logout">${t('signOut')}</button>${staffOnly() ? `<a class="btn main" href="#admin">${t('console')}</a>` : ''}</div>`) + `<div class="sec"><div class="wrap stackv" style="gap:34px">${lv() >= 2 ? `<section class="stackv"><h2>${t('myFollow')}</h2>${f.length ? `<ul class="list">${f.map(o => `<li><a href="#op-${o.id}">${o.name}</a><p>${chFor(o).map(chText).join('<br>')}</p></li>`).join('')}</ul>` : none}</section><section class="stackv"><h2>${t('myCases')}</h2>${cs.length ? `<ul class="list">${cs.map(caseRow).join('')}</ul>` : none}</section>` : ''}<section class="stackv"><h2>${t('myPosts')}</h2>${ps.length ? `<ul class="list">${ps.map(p => `<li>${p.st === 'no' ? `<b>${esc(p.t)}</b>` : `<a href="#t-${p.thread}">${esc(p.t)}</a>`}<p class="small dim">${st(p)} · ${date(p.at)}</p></li>`).join('')}</ul>` : none}</section></div></div>`;
  },
  signin() { return authPage(false); },
  signup() { return authPage(true); },
  // 运营后台：内部工具，仅中文
  admin() {
    const A = D.admin; if (!A) return blocked(t('notFound'), '');
    const name = c => D.countries[c].n.zh, LV = ['L0 关闭', 'L1 资讯', 'L2 资料与社区', 'L3 全功能'], when = x => new Date(x).toLocaleString('zh-CN');
    return head('运营后台', '改动立即对所有访客生效。', A.full ? '<p class="row"><a class="btn main" href="#biz">广告与佣金</a><a class="btn" href="#edit-new">录入平台</a></p>' : '') + `${A.full ? `<div class="sec adm"><div class="wrap stackv"><div class="row"><h2>国家开关</h2><button class="btn sm push" id="kill" data-a="kill">${auth.kill ? '再点一次确认：全部降为 L1' : '紧急：L2、L3 全部降为 L1'}</button></div><p>降级一人即可，立即生效。升级要另一位管理员批准。</p>
      <table class="stack"><thead><tr><th>国家</th><th>当前级别</th><th>调整为</th><th>待批准</th></tr></thead><tbody>${Object.keys(D.countries).map(c => { const q = A.requests[c]; return `<tr><td data-l="国家"><b>${name(c)}</b></td><td data-l="当前级别">${LV[D.countries[c].lv]}</td><td data-l="调整为"><select id="lv-${c}" data-lv="${c}" aria-label="${name(c)}级别">${LV.map((l, i) => opt(i, l, D.countries[c].lv)).join('')}</select></td><td data-l="待批准">${q ? `<div class="row"><span>${esc(q.by)} 申请升为 ${LV[q.lv].slice(0, 2)}</span>${q.own ? '' : `<button class="btn sm main" id="ap-${c}" data-a="lvok" data-v="${c}">批准</button>`}<button class="btn sm" id="no-${c}" data-a="lvno" data-v="${c}">撤销</button></div>` : '无'}</td></tr>`; }).join('')}</tbody></table></div></div>` : ''}
      <div class="sec soft adm"><div class="wrap half">${A.full ? `<section class="stackv"><h2>牌照状态：${name(D.page)}</h2><p>标记失效后，该平台只在这个国家下架。页面顶部可切换国家。</p><ul class="list">${A.listings.map(o => `<li class="row"><a href="#edit-${o.id}">${esc(o.name)}</a><span class="tag ${o.valid ? 'ok' : 'bad'}">${o.valid ? '有效' : '已失效'}</span><button class="btn sm push" id="la-${o.id}" data-a="lapse" data-v="${o.id}">${o.valid ? '标记失效' : '恢复'}</button></li>`).join('') || '<li class="dim">这个国家没有平台记录。</li>'}</ul></section>` : ''}
      <section class="stackv"><h2>审核队列</h2>${A.queue.length ? `<ul class="list">${A.queue.map(x => `<li><b>${esc(x.title)}</b> <span class="small dim">${x.lang} · ${esc(x.name)} · ${when(x.at)}</span><p style="overflow-wrap:anywhere">${esc(x.body)}</p><div class="row" style="margin-top:8px"><button class="btn sm main" id="ok-${x.id}" data-a="modok" data-v="${x.id}">通过</button><button class="btn sm" id="rj-${x.id}" data-a="modno" data-v="${x.id}">拒绝</button></div></li>`).join('')}</ul>` : '<p class="dim">没有待审内容。</p>'}
      <h2>用户评分审核</h2>${A.rates.length ? `<ul class="list">${A.rates.map(r => `<li><div class="row"><b>${esc(r.op)}</b>${stars(r.stars)}<span class="small dim">${r.stars} 星 · ${r.lang} · ${esc(r.name)} · ${when(r.at)}</span></div>${r.body ? `<p style="overflow-wrap:anywhere">${esc(r.body)}</p>` : ''}<div class="row" style="margin-top:8px"><button class="btn sm main" id="ro-${r.id}" data-a="rateok" data-v="${r.id}">通过</button><button class="btn sm" id="rn-${r.id}" data-a="rateno" data-v="${r.id}">拒绝</button></div></li>`).join('')}</ul>` : '<p class="dim">没有待审评分。</p>'}
      <h2>投诉工作台</h2>${A.cases.length ? `<ul class="list">${A.cases.map(c => `<li><b>C${c.id}</b> ${esc(c.op)} · ${name(c.code)} · ${STR['st' + c.st][0]} · 剩 ${left(c)} 小时<p class="small">${STR[c.ty][0]}${c.amt ? ' · ' + cash(c.amt, c.code) : ''}${c.by ? ' · ' + esc(c.by) : ''}</p>${c.story ? `<p style="overflow-wrap:anywhere">${esc(c.story)}<br>希望：${esc(c.want)}</p>` : ''}<div class="row" style="margin-top:8px">${(c.st === 0 ? [[1, '受理并转交平台'], [4, '不予受理']] : c.st === 1 ? [[2, '记录平台回应'], [5, '记为未回应']] : [[1, '再次转交平台'], [3, '用户确认解决'], [4, '未解决']]).map(([to, l], i) => `<button class="btn sm ${i ? '' : 'main'}" id="c${to}-${c.id}" data-a="cs" data-v="${c.id}:${to}">${l}</button>`).join('')}</div></li>`).join('')}</ul>` : '<p class="dim">没有处理中的投诉。</p>'}</section></div></div>
      <div class="sec adm"><div class="wrap stackv"><h2>操作记录</h2>${A.log.length ? `<ul class="list log" tabindex="0">${A.log.map(l => `<li>${when(l.at)}　${esc(l.who)}　${esc(l.msg)}</li>`).join('')}</ul>` : '<p class="dim">还没有操作。</p>'}</div></div>`;
  },
  // 商业后台：内部工具，仅中文
  biz() {
    const A = D.admin; if (!A?.full || !aux.d) return blocked(t('notFound'), '');
    const B = aux.d, name = c => D.countries[c].n.zh, day = x => new Date(x).toISOString().slice(0, 10), now = Date.now(), sum = (a, k) => a.reduce((n, x) => n + +x[k], 0), money = (n, c) => new Intl.NumberFormat('zh-CN', { style: 'currency', currency: c, currencyDisplay: 'code' }).format(n);
    const curs = [...new Set([...B.fees, ...B.sums].map(x => x.cur))].sort(), of = (a, c, k) => sum(a.filter(x => x.cur === c), k);
    const perf = [...new Set([...B.clicks, ...B.sums].map(x => x.op + ' ' + x.code))].map(k => { const [op, code] = k.split(' '), c = B.clicks.find(x => x.op === op && x.code === code), s = B.sums.filter(x => x.op === op && x.code === code); return { op, code, name: (c || s[0]).name, n: c?.n || 0, u: c?.u || 0, regs: sum(s, 'regs'), ftds: sum(s, 'ftds'), s, deal: s.length || c?.deal }; }).sort((a, b) => b.u - a.u);
    const SL = { top: '榜首（列表和首页第一行）', mid: '榜中（列表第 5 名之后）', home1: '首页展位 1', home2: '首页展位 2', home3: '首页展位 3' }, EV = { reg: '注册', ftd: '首存', rev: '净收入' }, ST = { wait: '待确认', ok: '已确认，待收款', paid: '已收款', no: '作废' };
    const adSt = a => a.paused ? ['已暂停', ''] : a.ends <= now ? ['已结束', ''] : !a.paid ? ['待付款，未上线', 'bad'] : a.starts > now ? ['已付款，未开始', 'ok'] : ['投放中', 'ok'];
    const td = (l, v) => `<td data-l="${l}">${v}</td>`, ops = B.ops.map(o => [o.id, esc(o.name)]), d = B.deals.find(x => x.op === dealOp), base = `${location.origin}/api/postback`, live = new Date().toISOString().slice(0, 10), plus = new Date(now + 29 * 864e5).toISOString().slice(0, 10);
    return head('广告与佣金', `广告位、合作和流水只看 ${name(D.page)}，用页面顶部切换国家。收入概览和推广效果是全部国家。`, `<div class="row" style="margin-top:14px"><label for="bm">月份</label><input id="bm" type="month" value="${bizMonth}"><a class="btn" href="#admin">返回运营后台</a></div>`) + `
    <div class="sec adm"><div class="wrap stackv">${D.countries[D.page].lv < 3 ? `<p class="note">${name(D.page)}现在是 L${D.countries[D.page].lv}。广告和外链只在 L3 国家显示，可以先录入，升级后自动生效。</p>` : ''}<h2>收入概览</h2>${curs.length ? `<table class="stack"><thead><tr><th>币种</th><th>广告已收</th><th>广告待收</th><th>佣金待确认</th><th>佣金已确认</th><th>佣金已收</th><th>本月已到账</th></tr></thead><tbody>${curs.map(c => `<tr>${td('币种', `<b>${c}</b>`)}${td('广告已收', money(of(B.fees, c, 'paid'), c))}${td('广告待收', money(of(B.fees, c, 'wait'), c))}${td('佣金待确认', money(of(B.sums, c, 'wait'), c))}${td('佣金已确认', money(of(B.sums, c, 'ok'), c))}${td('佣金已收', money(of(B.sums, c, 'paid'), c))}${td('本月已到账', `<b>${money(of(B.fees, c, 'paid') + of(B.sums, c, 'paid'), c)}</b>`)}</tr>`).join('')}</tbody></table>` : '<p class="dim">这个月还没有收入记录。</p>'}
      <p class="small dim">广告费按开始日期计入月份，佣金按入账日期计入。不同币种不合并。</p></div></div>
    <div class="sec adm" style="padding-top:0"><div class="wrap stackv"><h2>来信</h2>${B.leads.length ? `<ul class="list">${B.leads.map(l => `<li><div class="row"><b>${esc(l.company)}</b><span class="tag ${l.done ? '' : 'p'}">${STR['ld_' + l.kind][0]}${l.done ? ' · 已处理' : ''}</span><span class="push small dim">${name(l.code)} · ${l.lang} · ${new Date(l.at).toLocaleString('zh-CN')}</span></div><p class="small">${esc(l.site || '没有填网址')} · <a href="mailto:${esc(l.email)}">${esc(l.email)}</a></p><p style="overflow-wrap:anywhere;white-space:pre-line">${esc(l.body)}</p><div class="row" style="margin-top:8px">${l.done ? '' : `<button class="btn sm main" id="ld${l.id}" data-a="lead" data-v="${l.id}:done">标记已处理</button>`}<button class="btn sm" id="lx${l.id}" data-a="lead" data-v="${l.id}:del">删除</button></div></li>`).join('')}</ul><p class="small dim">处理完 90 天后自动删除。</p>` : '<p class="dim">还没有来信。访客从页脚的「广告与合作」提交。</p>'}</div></div>
    <div class="sec soft adm"><div class="wrap stackv"><h2>推广效果</h2><p>去重点击：同一访客 24 小时内重复点同一平台只算一次。没有佣金合作的平台也会计数，可以拿来谈合作。</p>${perf.length ? `<div class="scroll"><table class="stack"><thead><tr><th>平台</th><th>国家</th><th>点击</th><th>去重</th><th>注册</th><th>首存</th><th>注册率</th><th>佣金合计</th></tr></thead><tbody>${perf.map(r => `<tr>${td('平台', `<b>${esc(r.name)}</b>${r.deal ? '' : ' <span class="tag">无佣金合作</span>'}`)}${td('国家', name(r.code))}${td('点击', num(r.n))}${td('去重', num(r.u))}${td('注册', num(r.regs))}${td('首存', num(r.ftds))}${td('注册率', r.u ? num(r.regs / r.u * 100) + '%' : '—')}${td('佣金合计', r.s.map(s => money(+s.wait + +s.ok + +s.paid, s.cur)).join('<br>') || '—')}</tr>`).join('')}</tbody></table></div>` : '<p class="dim">这个月还没有点击。</p>'}</div></div>
    <div class="sec adm"><div class="wrap stackv"><h2>广告位：${name(D.page)}</h2><p>确认收款后，到开始日期自动上线，到期自动下线。平台牌照失效或国家降级时也会自动下线。</p>
      ${B.ads.length ? `<div class="scroll"><table class="stack"><thead><tr><th>订单</th><th>位置</th><th>日期</th><th>费用</th><th>状态</th><th>曝光 / 点击</th><th></th></tr></thead><tbody>${B.ads.map(a => { const [s, c] = adSt(a); return `<tr>${td('订单', `<b>A${a.id} ${esc(a.name)}</b>${a.note ? `<br><span class="small dim">${esc(a.note)}</span>` : ''}`)}${td('位置', SL[a.slot])}${td('日期', `${day(a.starts)} 至 ${day(a.ends - 1)}`)}${td('费用', money(a.fee, a.cur))}${td('状态', `<span class="tag ${c}">${s}</span>`)}${td('曝光 / 点击', `${num(a.views)} / ${num(a.clicks)}${a.views ? `<br><span class="small dim">${num(a.clicks / a.views * 100)}%</span>` : ''}`)}<td><div class="row">${a.paid ? '' : `<button class="btn sm main" id="ap${a.id}" data-a="adset" data-v="${a.id}:paid">确认收款</button><button class="btn sm" id="ad${a.id}" data-a="adset" data-v="${a.id}:del">取消</button>`}${a.paid && a.ends > now ? `<button class="btn sm" id="az${a.id}" data-a="adset" data-v="${a.id}:pause">${a.paused ? '恢复' : '暂停'}</button>` : ''}</div></td></tr>`; }).join('')}</tbody></table></div>` : '<p class="dim">还没有广告订单。</p>'}
      <h3>新建订单</h3>${ops.length ? `<form id="fad" class="grid" novalidate>${pickF('ad-op', '平台', ops)}${pickF('ad-slot', '位置', Object.entries(SL))}${inp('ad-from', '开始日期', live, 'date')}${inp('ad-to', '结束日期（含当天）', plus, 'date')}${inp('ad-fee', '费用', '', 'number', 'min="0" step="0.01"')}${inp('ad-cur', '币种', D.countries[D.page].cur)}${inp('ad-note', '备注', '')}<div><button class="btn main" id="ad-go">创建订单</button></div></form>` : '<p class="dim">先为这个国家录入平台。</p>'}</div></div>
    <div class="sec soft adm"><div class="wrap two"><section class="stackv"><h2>佣金合作：${name(D.page)}</h2>${B.deals.length ? `<ul class="list">${B.deals.map(x => `<li class="row"><div><b>${esc(x.name)}</b> <span class="tag ${x.active ? 'ok' : ''}">${x.active ? '启用' : '停用'}</span><p class="small dim">${[+x.per_reg && `注册 ${money(x.per_reg, x.cur)}`, +x.per_ftd && `首存 ${money(x.per_ftd, x.cur)}`, +x.pct && `净收入分成 ${num(x.pct)}%`].filter(Boolean).join(' · ') || '未设置佣金'}</p></div><button class="btn sm push" id="de-${x.op}" data-a="deal" data-v="${x.op}">编辑</button></li>`).join('')}</ul>` : '<p class="dim">还没有合作。</p>'}
      ${d ? `<h3>${esc(d.name)} 的回传地址</h3><p class="small">把它交给平台或联盟系统，它们会替换大括号里的内容。密钥等同密码，不要公开。</p>${['reg', 'ftd', 'rev'].map(e => `<div class="field"><label for="pb-${e}">${EV[e]}</label><div class="row nowrap"><input id="pb-${e}" readonly value="${esc(`${base}?key=${d.post_key}&click={click}&event=${e}${e === 'rev' ? '&amount={amount}&tx={tx}' : ''}`)}"><button class="btn sm" id="cp-${e}" data-a="copy" data-v="pb-${e}">复制</button></div></div>`).join('')}` : ''}</section>
      <section class="stackv"><h2>${d ? '修改合作' : '新增合作'}</h2>${ops.length ? `<form id="fdeal" class="stackv" novalidate>${pickF('dl-op', '平台', [['', '…'], ...ops], dealOp)}${inp('dl-url', '推广链接，在点击编号的位置写 {click}', d?.url || '', 'url', 'placeholder="https://…?subid={click}"')}<div class="half tight">${inp('dl-reg', '每个注册', +(d?.per_reg || 0), 'number', 'min="0" step="0.01"')}${inp('dl-ftd', '每个首存', +(d?.per_ftd || 0), 'number', 'min="0" step="0.01"')}${inp('dl-pct', '净收入分成 %', +(d?.pct || 0), 'number', 'min="0" max="100" step="0.01"')}${inp('dl-cur', '币种', d?.cur || D.countries[D.page].cur)}</div>
      <label class="chk"><input type="checkbox" id="dl-on" ${!d || d.active ? 'checked' : ''}><span>启用。停用后前往按钮改为直达官网，不再计佣</span></label>${d ? '<label class="chk"><input type="checkbox" id="dl-key"><span>同时更换回传密钥，旧地址立即失效</span></label>' : ''}<p class="small dim">改条件只影响之后入账的佣金。</p><div><button class="btn main" id="dl-go">保存合作</button></div></form>` : ''}</section></div></div>
    <div class="sec adm"><div class="wrap stackv"><h2>佣金流水：${name(D.page)}，${bizMonth}</h2>
      ${[...new Set(B.conv.map(v => v.op))].map(op => { const r = B.conv.filter(v => v.op === op), w = r.filter(v => v.st === 'wait').length, k = r.filter(v => v.st === 'ok').length; return w || k ? `<div class="row"><b>${esc(r[0].name)}</b>${w ? `<button class="btn sm main" id="bk-${op}" data-a="convs" data-v="${op}:ok">确认本月 ${w} 条</button>` : ''}${k ? `<button class="btn sm" id="bp-${op}" data-a="convs" data-v="${op}:paid">${k} 条标记已收款</button>` : ''}</div>` : ''; }).join('')}
      ${B.conv.length ? `<div class="scroll tall" tabindex="0"><table class="stack"><thead><tr><th>时间</th><th>平台</th><th>类型</th><th>流水号</th><th>净收入</th><th>佣金</th><th>状态</th><th></th></tr></thead><tbody>${B.conv.map(v => `<tr>${td('时间', new Date(v.at).toLocaleString('zh-CN'))}${td('平台', esc(v.name))}${td('类型', EV[v.event] + (v.qty > 1 ? ` × ${num(v.qty)}` : ''))}${td('流水号', `<span class="small" style="overflow-wrap:anywhere">${esc(v.tx)}</span>`)}${td('净收入', v.event === 'rev' ? money(v.amount, v.cur) : '—')}${td('佣金', money(v.commission, v.cur))}${td('状态', ST[v.st])}<td><div class="row nowrap">${v.st === 'wait' ? `<button class="btn sm" id="co${v.id}" data-a="conv" data-v="${v.id}:ok">确认</button>` : ''}${v.st === 'ok' ? `<button class="btn sm" id="co${v.id}" data-a="conv" data-v="${v.id}:paid">已收款</button>` : ''}${v.st === 'wait' || v.st === 'ok' ? `<button class="btn sm" id="cn${v.id}" data-a="conv" data-v="${v.id}:no">作废</button>` : ''}</div></td></tr>`).join('')}</tbody></table></div>` : '<p class="dim">这个月没有流水。</p>'}
      ${B.deals.length ? `<h3>手工补录</h3><p class="small dim">平台不支持回传时，按对方的月报录入。流水号写月份或账单号，重复的不会再入账。</p><form id="fconv" class="grid" novalidate>${pickF('cv-op', '平台', B.deals.map(x => [x.op, esc(x.name)]))}${pickF('cv-ev', '类型', Object.entries(EV))}${inp('cv-qty', '数量（注册、首存）', 1, 'number', 'min="1" step="1"')}${inp('cv-amt', '净收入（可为负）', 0, 'number', 'step="0.01"')}${inp('cv-tx', '流水号', '')}<div><button class="btn main" id="cv-go">入账</button></div></form>` : ''}</div></div>`;
  },
  edit(id) {
    const A = D.admin, fresh = id === 'new'; if (!A?.full || (!fresh && !aux.d)) return blocked(t('notFound'), '');
    const E = fresh ? {} : aux.d, o = E.info || {}, m = E.m || {}, s = o.s || {}, c = D.countries[D.page], n = (id, l, v, max = '') => inp(id, l, v ?? '', 'number', `data-o min="0" step="1" ${max && `max="${max}"`}`), ck = (id, l, on) => `<label class="chk"><input type="checkbox" id="${id}" ${on ? 'checked' : ''}><span>${l}</span></label>`;
    const tri = (id, l, v) => pickF(id, l, [['', '未核实'], ['1', '有'], ['0', '没有']], v === true ? '1' : v === false ? '0' : ''), many = (name, label, all, on = []) => `<fieldset class="set"><legend>${label}</legend>${all.map(([k, l]) => `<label class="chk"><input type="checkbox" name="${name}" value="${k}" ${on.includes(k) ? 'checked' : ''}><span>${l}</span></label>`).join('')}</fieldset>`, b = m.bonus || [];
    return head(fresh ? '录入平台' : `编辑 ${esc(E.name)}`, `牌照、限额、优惠和访问量只属于${c.n.zh}，用页面顶部切换国家。`, '<p style="margin-top:14px"><a class="btn" href="#admin">返回运营后台</a></p>') + `<div class="sec adm"><div class="wrap"><form id="fop" class="stackv" data-t="${fresh ? '' : esc(id)}" novalidate style="gap:30px">
      ${!fresh && !E.m ? `<p class="note">这个平台还没有${c.n.zh}的记录。保存后会在${c.n.zh}上架。</p>` : ''}
      <section class="stackv"><h2>平台信息（所有国家共用）</h2><p class="small dim">没有核实的数字和选项请留空，页面会显示「未确认」。</p><div class="grid">${inp('o-name', '名称', E.name || '')}${inp('o-domain', '官网域名', E.domain || '', 'text', 'placeholder="example.com"')}${n('o-year', '成立年份', o.year)}${n('o-med', '用户报告的出款中位数（小时）', o.med)}${n('o-np', '出款报告份数', o.np)}${n('o-prom', '官方承诺出款（小时）', o.prom)}${n('o-nc', '投诉件数', o.nc)}</div>
        <div class="grid">${ck('o-nofee', '提现不收手续费', o.fee === 0)}${tri('o-stream', '赛事直播', o.stream)}${tri('o-app', '手机应用', o.app)}${tri('o-chat', '在线客服', o.chat)}${ck('o-pen', '近 12 个月有监管处罚，安全评分扣 10 分', o.pen)}</div>${many('tools', '保护工具', [['l', '存款限额'], ['c', '冷静期'], ['e', '自我排除']], [...(o.tools || '')])}</section>
      <section class="stackv"><h2>安全评分，每项 0 到 100</h2><p class="small dim">按核查结果填写，与广告和佣金无关。五项要么全填，要么全部留空。出款报告满 20 份才显示总分。</p><div class="grid">${Object.keys(WEIGHTS).map(k => n('sc-' + k, `${STR[k][0]}（占 ${WEIGHTS[k]}%）`, s[k], 100)).join('')}</div></section>
      <section class="stackv"><h2>${c.n.zh}的牌照与条件</h2><div class="grid">${inp('o-lic', '牌照编号', m.lic || '')}${inp('o-ent', '本国持牌主体', m.ent || o.ent || '')}${inp('o-dom', '本国网址（与官网域名相同可留空）', m.dom || '')}${inp('o-src', '监管登记网址（选填）', m.src || '', 'url')}${n('o-vis', '日访问量（估算）', m.vis)}${n('o-min', `最低存款 ${c.cur}`, m.min)}${n('o-max', `每日提现上限 ${c.cur}`, m.max)}${inp('o-langs', '客服语言代码，用逗号隔开', (m.langs || []).join(', '), 'text', 'placeholder="en, es"')}${inp('o-curs', '账户币种，用逗号隔开', (m.curs || [c.cur]).join(', '))}</div>
        ${many('prod', '本国持牌品类', c.prod.map(k => [k, STR[k][0]]), m.prod)}${many('pays', '支付方式', [...Object.entries(PAYS), ['bank', '银行转账']], m.pays)}</section>
      <section class="stackv"><h2>新客优惠（只在 L3 国家显示）</h2><p class="small dim">没有优惠就全部留空。</p><div class="grid">${n('b-0', `奖金上限 ${c.cur}`, b[0])}${n('b-1', '打码倍数', b[1])}${n('b-2', '有效天数', b[2])}${n('b-3', `单注上限 ${c.cur}`, b[3])}${n('b-4', `最高可提 ${c.cur}`, b[4])}</div></section>
      ${ck('o-check', '我刚核对过监管登记，更新核验日期', fresh || !E.m)}<div class="row"><button class="btn main" id="o-go">保存</button>${fresh || !byId(id) ? '' : `<a class="btn" href="#op-${esc(id)}">查看页面</a>`}</div></form></div></div>`;
  },
  // 仅演示环境：代替真实平台的注册页
  sim() {
    const c = aux.d; if (!c) return blocked(t('notFound'), '');
    return head(t('simT', { o: esc(c.name) }), t('simP')) + `<div class="sec"><div class="wrap stackv">${c.deal ? `<div class="row">${['reg', 'ftd', 'rev'].map(e => `<button class="btn ${c.done.includes(e) ? 'on' : 'main'}" id="sm-${e}" data-a="sim" data-v="${e}">${c.done.includes(e) ? '✓ ' : ''}${t('ev_' + e)}</button>`).join('')}</div>` : `<p class="note">${t('simNo')}</p>`}<p><a class="btn" href="#operators">${t('operators')}</a></p></div></div>`;
  }

};
const signBox = () => `<div class="stackv"><p class="note">${t('needSign')}</p><div class="row"><a class="btn main" href="#signin">${t('signIn')}</a><a class="btn" href="#signup">${t('signUp')}</a></div></div>`;
const authPage = up => D.me ? V.mine() : head(t(up ? 'signUp' : 'signIn')) + `<div class="sec"><div class="wrap" style="max-width:560px"><form id="${up ? 'fup' : 'fin'}" class="stackv" novalidate>
  <div class="field"><label for="a-email">${t('email')}</label><input id="a-email" name="email" type="email" autocomplete="email" data-u="email" value="${esc(auth.email || '')}"></div>
  ${up ? `<div class="field"><label for="a-name">${t('nick')}</label><input id="a-name" name="name" maxlength="24" autocomplete="nickname" data-u="name" value="${esc(auth.name || '')}"><span class="small dim">${t('nickHint')}</span></div>` : ''}
  <div class="field"><label for="a-pw">${t('password')}</label><input id="a-pw" name="password" type="password" autocomplete="${up ? 'new' : 'current'}-password">${up ? `<span class="small dim">${t('ePw')}</span>` : ''}</div>
  ${up ? `<div class="field"><label for="a-c">${t('homeCountry')}</label><select id="a-c" name="country" data-u="country">${Object.keys(D.countries).map(c => opt(c, cn(c), auth.country || D.page)).join('')}</select><span class="small dim">${t('homeHint')}</span></div><label class="chk"><input type="checkbox" id="a-age" name="age"><span>${t('q1')}</span></label>` : ''}
  ${authErr ? `<p class="err" role="alert">${authErr}</p>` : ''}<div class="row"><button class="btn main" id="a-go">${t(up ? 'signUp' : 'signIn')}</button><a href="#${up ? 'signin' : 'signup'}">${t(up ? 'signIn' : 'signUp')}</a></div></form></div></div>`;
const rateBox = (id, own) => !D.me ? signBox() : own && own.st !== 'no' && Date.now() - own.at < 180 * 864e5 ? `<p>${t('myRate')}: <b>${own.stars} / 5</b>${own.st === 'wait' ? ` <span class="tag p">${t('pending')}</span>` : ''}</p><p class="small dim">${t('rateNote')}</p>`
  : `<form id="frate" class="stackv" data-t="${id}" novalidate><fieldset class="pickstar"><legend>${t('overall')}</legend>${[5, 4, 3, 2, 1].map(k => `<input type="radio" name="stars" id="r-${k}" value="${k}" data-r="stars" ${+rateDraft.stars === k ? 'checked' : ''}><label for="r-${k}"><span class="vh">${k} / 5</span><span aria-hidden="true">★</span></label>`).join('')}</fieldset>
  <div class="half tight">${[1, 2, 3, 4, 5].map(k => `<div class="field"><label for="r-s${k}">${t('s_' + k)} <span class="dim small">(${t('optional')})</span></label><select id="r-s${k}" data-r="s${k}">${opt('', '…', '')}${[5, 4, 3, 2, 1].map(n => `<option value="${n}" ${+rateDraft['s' + k] === n ? 'selected' : ''}>${n} / 5</option>`).join('')}</select></div>`).join('')}</div>
  <div class="field"><label for="r-body">${t('yourWords')}</label><textarea id="r-body" data-r="body" maxlength="1500">${esc(rateDraft.body || '')}</textarea></div>${rateErr ? `<p class="err" role="alert">${rateErr}</p>` : ''}<p class="small dim">${t('rateNote')}</p><div><button class="btn main" id="r-go">${t('sendRate')}</button></div></form>`;
const toolsTxt = o => !o.tools ? t('unknown') : [['l', 'tLimit'], ['c', 'tCool'], ['e', 'tExcl']].filter(([k]) => o.tools.includes(k)).map(([, k]) => t(k)).join(' · ');
const hist = o => `<ul class="list">${chFor(o).map(c => `<li><span class="small dim">${date(c[1])}</span><p>${chText(c)}</p></li>`).join('')}</ul>`;
const offerCalc = m => { const [mx, w] = m.bonus, a = dep.v, b = Math.min(a, mx); return { lead: t('offerLead', { a: cash(a), b: cash(b), t: cash(b * w) }), calc: t('offerCalc', { b: cash(b), w }) }; };
const offer = m => { const [mx, , d, mb, cap] = m.bonus, c = offerCalc(m), stepV = Math.max(1, Math.round(mx / 20)); return `<section class="cost"><h2 style="margin-bottom:14px">${t('offer')}</h2><strong id="olead">${c.lead}</strong><p class="dim" id="ocalc">${c.calc}</p><label for="dep" style="display:block;margin-top:14px">${t('yourDeposit')}</label><input type="range" id="dep" min="${Math.min(m.min, stepV)}" max="${mx * 2}" step="${stepV}" value="${dep.v}">${facts([[t('offerDays'), t('days', { n: d })], [t('offerMaxBet'), cash(mb)], [t('offerCap'), cash(cap)]])}</section>`; };
const guideList = skip => `<ul class="list">${D.guides.filter(g => g.id !== skip).map(g => `<li><a href="#g-${g.id}">${n4(g.t)}</a></li>`).join('')}</ul>`;
const countryBox = full => `${full ? '' : `<h2>${tc('yourCountry', { c: cn() })}</h2>`}${facts([[t('siteAccess'), t('lv' + lv())], [t('regulator'), C().reg ? esc(C().reg) : t('toVerify')], ...(C().regUrl ? [[t('register'), `<a href="${esc(C().regUrl)}" target="_blank" rel="nofollow noopener">${t('openSrc')}</a>`]] : []), [t('minAge'), t('ageY', { n: C().age })], ...(C().prod.length ? [[t('allowed'), prods(C().prod)]] : []), ...(lv() >= 2 ? [[t('listed'), num(list().length)]] : [])])}`;
const helpList = () => C().help.length ? `<ul class="list">${C().help.map(([n, u]) => `<li><a href="https://www.${u}/" rel="noopener" target="_blank">${n}</a><p class="small dim">${u}</p></li>`).join('')}</ul>` : `<p class="note">${t('toVerify')}</p>`;
const blocked = (h, p, status = 404) => (code = status, 1) && head(h, p) + `<div class="sec"><div class="wrap two"><section class="stackv"><h2>${tc('localHelp', { c: cn() })}</h2>${helpList()}<p><a class="btn" href="#protect">${t('protect')}</a></p></section>${lv() ? `<section class="stackv"><h2>${t('guides')}</h2>${guideList()}</section>` : ''}</div></div>`;

// ---------- 路由与国家权限 ----------
const NEED = { home: 1, best: 2, odds: 1, calcs: 1, calc: 1, country: 1, forum: 1, board: 1, t: 1, new: 1, guides: 1, g: 1, search: 1, mine: 1, signin: 0, signup: 1, operators: 2, op: 2, compare: 2, complaints: 2, case: 2, file: 2, protect: 0, method: 0, fines: 2, promo: 1, admin: 0, biz: 0, edit: 0, sim: 0 };
function route() {
  const i = R.indexOf('-'), full = NEED[R] !== undefined, v = full ? R : R.slice(0, i), arg = full ? undefined : R.slice(i + 1);
  return Object.hasOwn(NEED, v) ? [v, arg] : ['none'];
}
const STAFF = ['admin', 'biz', 'edit', 'sim'], PARENT = { fines: 'operators', op: 'operators', best: 'operators', case: 'complaints', file: 'complaints', t: 'forum', board: 'forum', new: 'forum', g: 'guides', odds: 'calcs', calc: 'calcs' };
// 生成整页内容。code 是给搜索引擎的状态码：404 不存在，403 本国未开放
function page() {
  const [v, arg] = route(); code = 200;
  let main = v === 'none' ? blocked(t('notFound'), '') : lv() >= NEED[v] ? V[v](arg) : blocked(lv() ? tc('notHereT', { c: cn() }) : t('closedT'), t(lv() ? 'notHereP' : 'closedP'), 403);
  if (STAFF.includes(v)) { code = 200; if (!WEB) main = ''; }
  const h1 = (/<h1>(.*?)<\/h1>/s.exec(main) || ['', ''])[1], up = PARENT[v], trail = v === 'home' || code !== 200 || STAFF.includes(v) ? [] : [[t('crumbHome'), 'home'], ...(up && lv() >= NEED[up] ? [[t(up), up]] : []), [h1, R]];
  if (trail.length) main = main.replace('<div class="pagehead">', `<div class="pagehead"><nav class="crumbs wrap" aria-label="${t('crumbHome')}"><ol>${trail.map(([l, r], i) => `<li>${i === trail.length - 1 ? `<span aria-current="page">${l}</span>` : `<a href="#${r}">${l}</a>`}</li>`).join('')}</ol></nav>`);
  const cur = up || v, picks = S.cmp.filter(i => byId(i)).length, can = k => lv() >= NEED[k];
  const link = k => `<a href="#${k}" ${k === cur ? 'aria-current="page"' : ''}>${t(k === 'protect' ? 'protectNav' : k)}${k === 'compare' && picks ? ` ${picks}` : ''}</a>`;
  const out = {
    main,
    demo: D.demo || staffOnly() ? `<div class="wrap"><span>${D.demo ? `${t('sample')} ${t('simNote')}` : ''}</span>${staffOnly() ? `<a class="push" href="#admin">${t('console')}</a>` : ''}</div>` : '',
    top: `<div class="wrap"><a class="logo" href="#home" aria-label="BookmakersList"><svg viewBox="0 0 32 32" aria-hidden="true"><rect width="32" height="32" rx="7" fill="#ffd23f"/><path d="M8 17l5.5 6L24 9" fill="none" stroke="#0b4a34" stroke-width="4.5"/></svg><span>BookmakersList</span></a><nav aria-label="Main">${['operators', 'compare', 'complaints', 'forum', 'guides', 'protect', 'mine'].filter(can).map(link).join('')}</nav><div class="pick">${lv() ? `<a href="#search" aria-label="${t('search')}" title="${t('search')}"><svg viewBox="0 0 20 20" aria-hidden="true"><circle cx="8.5" cy="8.5" r="5.5" fill="none" stroke="#fff" stroke-width="2"/><path d="M12.8 12.8 18 18" stroke="#fff" stroke-width="2"/></svg></a>` : ''}<label class="vh" for="s-c">${t('visitingFrom')}</label><select id="s-c" title="${t('visitingFrom')}">${Object.keys(D.countries).map(c => opt(c, cn(c), D.page)).join('')}</select><label class="vh" for="s-l">${t('language')}</label><select id="s-l" title="${t('language')}">${LANGS.map(l => opt(l[0], l[1], S.lang)).join('')}</select></div></div>`,
    tabs: (lv() >= 2 ? ['home', 'operators', 'complaints', 'forum', 'mine'] : lv() ? ['home', 'guides', 'forum', 'protect', 'mine'] : ['protect', 'method']).map(link).join(''),
    foot: `<div class="wrap"><span>${t('foot', { n: C().age })}</span>${['operators', 'country', 'guides', 'calcs', 'protect', 'method', 'promo'].filter(can).map(k => `<a href="#${k}">${k === 'country' ? tc('yourCountry', { c: cn() }) : t(k)}</a>`).join('')}<span class="langs">${LANGS.map(l => `<a href="${pathOf(v === 'none' || v === 't' ? 'home' : R, l[0], S.c)}" data-lang="${l[0]}" hreflang="${l[2]}" lang="${l[2]}">${l[1]}</a>`).join('')}</span></div>`
  };
  for (const k in out) out[k] = linked(out[k]);
  return { ...out, h1: h1.replace(/<[^>]*>/g, ''), trail };
}

// ---------- 搜索引擎信息 ----------
let BASE = '', OPEN = false;       // 正式网址；未配置或演示环境时整站不收录
const NEUTRAL = ['promo', 'guides', 'g', 'method', 'odds', 'calcs', 'calc', 'forum'];       // 内容与国家无关的页面，只收录国际版，避免各国重复
function canonC(r) {
  const i = r.indexOf('-'), v = NEED[r] === undefined ? r.slice(0, i) : r, a = r.slice(i + 1);
  if (NEUTRAL.includes(v) || (v === 'board' && a !== 'bRate') || (v === 'protect' && !C().help.length)) return 'XX';
  const x = v === 't' && threads().find(y => y.id === a); return v === 't' ? x?.op ? byId(x.op).in[0] || D.page : 'XX' : D.page;
}
function worth(r) {       // 内容够不够让搜索引擎收录
  const i = r.indexOf('-'), v = NEED[r] === undefined ? r.slice(0, i) : r, a = r.slice(i + 1); if (lv() < (NEED[v] ?? 9)) return false;
  switch (v) {
    case 'home': return D.page === 'XX' || lawful();
    case 'operators': return lawful(); case 'country': return !!C().reg; case 'best': return landKeys().includes(a) && landGood(a); case 'op': return !!byId(a);
    case 'complaints': return cases().length > 0 || !!RULES[D.page]?.pay; case 'case': return cases().some(c => c.id.toLowerCase() === a && !c.mine);
    case 'forum': return threads().length > 0; case 'board': return threads().some(x => x.b === a); case 't': return threads().some(x => x.id === a && x.p[0].st === 'ok');
    case 'g': return D.guides.some(g => g.id === a); case 'fines': return fined().length > 0; case 'promo': case 'guides': case 'method': case 'odds': case 'calcs': case 'protect': return true; case 'calc': return Object.hasOwn(CALC, a);
    default: return false;
  }
}
function meta(h1) {
  const [v, a] = route(), n = num(D.ops.length), ok = D.ops.length, o = v === 'op' && byId(a), m = o && mk(o), g = v === 'g' && D.guides.find(x => x.id === a), th = v === 't' && threads().find(x => x.id === a);
  const x = { n, d: ok ? lastCheck() : '', ...(v === 'board' ? { b: t(a) } : {}), ...(o ? { o: o.name, e: m.ent || o.ent, lic: m.lic, dom: m.dom || o.domain } : {}) }, k = code !== 200 ? '' : v === 'home' ? D.page === 'XX' ? 'tIntl' : 'tHome' : v === 'operators' && ok ? 'tOps' : o ? 'tOp' : v === 'country' && C().reg ? 'tLaw' : { protect: 'tProt', guides: 'tGuides', calcs: 'tCalcs', odds: 'tOdds', forum: 'tForum', complaints: 'tCases', board: 'tBoard', fines: 'tFines', promo: 'tPartner' }[v] || '';
  const dk = { home: 'dHome', operators: ok && 'dOps', op: 'dOp', country: 'dLaw', complaints: 'dCases', forum: 'dForum', board: 'dForum', guides: 'dGuides', odds: 'oddsP', calcs: 'calcsP', protect: 'protP', method: 'methP', fines: 'dFines', promo: 'dPartner' }[v], cal = v === 'calc' && code === 200 && CALC[a];
  const title = (cal ? c4(cal.t) : g ? n4(g.m || g.t) : v === 'best' && landKeys().includes(a) ? `${h1} ${new Date().getFullYear()}` : k ? tc(k, x, v === 'protect' && canonC(R) === 'XX' ? 'XX' : D.page) : h1) || 'BookmakersList', best = v === 'best' && landOps(a), clip = s => s.length > 158 ? s.slice(0, 155).replace(/\s+\S*$/, '') + '…' : s;
  const desc = code !== 200 ? '' : cal ? clip(c4(cal.p)) : g ? clip(g.p ? n4(g.p) : n4(g.s).join(' ')) : th ? esc(clip(th.p[0].txt.replace(/\s+/g, ' '))) : best ? tc('dLand', { h: h1, n: num(best.length), d: best.length ? lastCheck(best) : '' }) : dk ? clip(tc(dk, x)) : v === 'case' ? clip(`${h1}. ${tc('dCases', x)}`) : '';
  return { title: title.length <= 52 ? `${title} | BookmakersList` : title, desc, index: OPEN && code === 200 && worth(R), canon: BASE + url(R, S.lang, code === 200 ? canonC(R) : S.c) };
}
const plain = s => String(s).replace(/<[^>]*>/g, '').replace(/&(amp|lt|gt|quot|#39);/g, (_, e) => ({ amp: '&', lt: '<', gt: '>', quot: '"', '#39': "'" }[e]));
function headTags(p) {
  const m = meta(p.h1), [v, a] = route(), c = canonC(R), T = l => LANGS.find(y => y[0] === l)[2], alts = [];
  if (m.index && !['t', 'board'].includes(v)) {
    const cs = c === 'XX' && v !== 'home' ? ['XX'] : v === 'op' ? byId(a).in : v === 'home' ? ['XX', ...openC()] : v === 'operators' ? openC() : v === 'country' ? Object.keys(D.countries).filter(y => D.countries[y].reg && D.countries[y].lv) : [c];
    for (const y of cs) for (const l of LANGS) alts.push([y === 'XX' ? l[2] : `${l[2]}-${y}`, BASE + url(R, l[0], y)]);
    if (v === 'home') alts.push(['x-default', BASE + '/']); else if (c === 'XX') alts.push(['x-default', BASE + url(R, 'en', 'XX')]);
  }
  const org = { '@type': 'Organization', '@id': BASE + '/#org', name: 'BookmakersList', url: BASE + '/', logo: BASE + '/og.png' }, graph = [org, { '@type': 'WebSite', '@id': BASE + '/#site', name: 'BookmakersList', url: BASE + '/', publisher: { '@id': org['@id'] } }];
  const abs = r => BASE + url(r, S.lang, c), day = ms => new Date(ms).toISOString(), items = v === 'operators' ? ranked() : v === 'best' && code === 200 ? landOps(a) : [], qs = code === 200 ? faq() : [];
  if (p.trail.length) graph.push({ '@type': 'BreadcrumbList', itemListElement: p.trail.map(([l, r], i) => ({ '@type': 'ListItem', position: i + 1, name: plain(l), item: abs(r) })) });
  if (items.length) graph.push({ '@type': 'ItemList', name: plain(p.h1), numberOfItems: items.length, itemListElement: items.map((o, i) => ({ '@type': 'ListItem', position: i + 1, name: plain(o.name), url: abs('op-' + o.id) })) });
  if (qs.length) graph.push({ '@type': 'FAQPage', mainEntity: qs.map(([q, x]) => ({ '@type': 'Question', name: plain(q), acceptedAnswer: { '@type': 'Answer', text: plain(x.replace(/ <a [^>]*>.*?<\/a>/g, '')) } })) });
  const o = v === 'op' && byId(a), th = v === 't' && threads().find(x => x.id === a);
  // 只有真实用户评分满 10 份才标注评分
  if (o) graph.push({ '@type': 'Organization', name: plain(o.name), legalName: plain(mk(o).ent || o.ent), url: `https://${mk(o).dom || o.domain}`, ...(o.year ? { foundingDate: String(o.year) } : {}), ...(rated(o) ? { aggregateRating: { '@type': 'AggregateRating', ratingValue: Math.round(o.r.avg * 10) / 10, ratingCount: o.r.n, bestRating: 5, worstRating: 1 } } : {}) });
  if ((v === 'odds' || v === 'calc') && code === 200) graph.push({ '@type': 'WebApplication', name: plain(p.h1), url: m.canon, applicationCategory: 'UtilitiesApplication', operatingSystem: 'Any', inLanguage: tag(), offers: { '@type': 'Offer', price: 0, priceCurrency: 'USD' }, publisher: { '@id': org['@id'] } });
  if (v === 'g' && code === 200) graph.push({ '@type': 'Article', headline: plain(p.h1), inLanguage: tag(), mainEntityOfPage: m.canon, author: { '@id': org['@id'] }, publisher: { '@id': org['@id'] } });
  if (th) graph.push({ '@type': 'DiscussionForumPosting', headline: th.t, text: th.p[0].txt, datePublished: day(th.p[0].at), author: { '@type': 'Person', name: th.p[0].by }, url: m.canon, inLanguage: tag(), comment: th.p.slice(1).filter(x => x.st === 'ok').map(x => ({ '@type': 'Comment', text: x.txt, datePublished: day(x.at), author: { '@type': 'Person', name: x.by } })) });
  return `<title>${m.title}</title>
<meta name="description" content="${m.desc}">
<meta name="robots" content="${m.index ? 'index,follow,max-image-preview:large,max-snippet:-1' : 'noindex,follow'}">
<link rel="canonical" href="${m.canon}">
${alts.map(([h, u]) => `<link rel="alternate" hreflang="${h}" href="${u}">\n`).join('')}<meta property="og:site_name" content="BookmakersList"><meta property="og:type" content="${v === 'g' || v === 't' ? 'article' : 'website'}"><meta property="og:title" content="${m.title}"><meta property="og:description" content="${m.desc}"><meta property="og:url" content="${m.canon}"><meta property="og:image" content="${BASE}/og.png"><meta property="og:locale" content="${tag().replace('-Hans', '')}${c === 'XX' ? '' : '_' + c}"><meta name="twitter:card" content="summary_large_image">
<script type="application/ld+json">${JSON.stringify({ '@context': 'https://schema.org', '@graph': graph }).replace(/</g, '\\u003c')}</script>`;
}
function reset(q) {
  const p = parsePath(q.path) || { lang: 'en', c: 'XX', route: 'none' }; S = { lang: p.lang, c: p.c, cmp: [] }; R = p.route; BASE = q.base; OPEN = q.index; uid = 0; query = ''; dep = null; code = 200; take(q.data);
}
// 服务端入口。网址写法不标准时返回 301 和正确地址
globalThis.ssrPage = json => {
  const q = JSON.parse(json); reset(q); const right = R === 'none' ? q.path : url(R); if (right !== q.path) return JSON.stringify({ status: 301, location: right });
  const p = page(); return JSON.stringify({ status: code, lang: tag(), index: meta(p.h1).index, head: headTags(p), main: p.main, top: p.top, tabs: p.tabs, foot: p.foot, demo: p.demo });
};
// 站点地图：只列出允许收录、且规范网址就是自己的页面
globalThis.ssrMap = json => {
  const q = JSON.parse(json); reset(q); const last = r => { const v = r.split('-')[0], id = r.slice(v.length + 1), ops = v === 'op' ? [byId(id)] : v === 'best' ? landOps(id) : v === 'fines' ? fined() : v === 'operators' ? D.ops : []; return ops.length ? Math.max(...ops.map(o => mk(o).chk)) : v === 't' ? threads().find(x => x.id === id).p.at(-1).at : v === 'case' ? cases().find(c => c.id.toLowerCase() === id).ev.at(-1)[1] : (v === 'country' || v === 'complaints') && RULES[D.page] ? RULES_AT : 0; };
  return JSON.stringify(['home', 'operators', ...landKeys().map(k => 'best-' + k), ...ranked().map(o => 'op-' + o.id), 'fines', 'country', 'protect', 'method', 'promo', 'calcs', 'odds', ...CALC_KEYS.map(k => 'calc-' + k), 'guides', ...D.guides.map(g => 'g-' + g.id), 'complaints', ...cases().map(c => 'case-' + c.id.toLowerCase()), 'forum', ...D.boards.map(b => 'board-' + b), ...threads().map(x => 't-' + x.id)]
    .filter(r => OPEN && worth(r) && canonC(r) === D.page).map(r => [BASE + url(r), last(r)]));
};

function render(keep) {
  if (!D) return;
  const fid = keep && document.activeElement?.id, y = scrollY, p = page(), m = meta(p.h1);
  document.documentElement.lang = tag();
  for (const k of ['main', 'demo', 'top', 'tabs', 'foot']) $(k).innerHTML = p[k];
  document.querySelector('title').innerHTML = m.title; document.querySelector('link[rel=canonical]')?.setAttribute('href', m.canon);
  seen(); hint();
  if (keep) { scrollTo(0, y); if (fid) $(fid)?.focus({ preventScroll: true }); } else { scrollTo(0, 0); $('main').focus({ preventScroll: true }); }
}
// 站内跳转。离开前记下滚动位置，后退时恢复
function go(r) { history.replaceState({ y: scrollY }, ''); history.pushState(null, '', url(r)); return moved(); }
function hop(lang, c) { const r = R.startsWith('t-') && lang !== S.lang ? 'forum' : R === 'none' ? 'home' : R; history.pushState(null, '', url(r, lang, c)); return moved(true); }
async function moved(keep, y) {
  const p = parsePath(location.pathname) || { lang: S.lang, c: S.c, route: 'none' }, far = p.lang !== S.lang || p.c !== S.c, was = R;
  if (p.c !== S.c) { Object.assign(F, F0); rateDraft = {}; draft.op = ''; step = 1; }
  S.lang = p.lang; S.c = p.c; R = p.route; if (R !== was) { leadErr = ''; leadDone = false; } postErr = fileErr = authErr = rateErr = ''; if (R !== was && !/^(new$|t-)/.test(R)) postDraft = {};
  if (far) await load(keep); else { if (D) await more(); render(keep); }
  if (y !== undefined) scrollTo(0, y);
}

// 广告曝光：每次打开页面，同一条广告只上报一次
const shown = new Set();
function seen() { const ids = [...document.querySelectorAll('[data-ad]')].map(e => +e.dataset.ad).filter(i => !shown.has(i)); if (ids.length && !D.admin) { ids.forEach(i => shown.add(i)); api('seen', { ids: [...new Set(ids)] }); } }
// 商业后台、录入页和模拟页需要的额外数据
function auxPath() { const [v, a] = route(); return v === 'biz' ? `admin/biz?month=${bizMonth}` : v === 'edit' && a !== 'new' ? `admin/op?id=${encodeURIComponent(a)}` : v === 'sim' ? `demo/click?id=${encodeURIComponent(a)}` : ''; }
async function more(force) { const p = auxPath(), key = p && `${D.page} ${p}`; if (key && (force || aux.key !== key)) { const d = await api(p); aux = { key, d: d.error ? null : d }; } }

// ---------- 载入与提交 ----------
// 平台文字由后台录入，统一转义一次
function take(j) {
  for (const o of j.ops) { for (const k of ['name', 'domain', 'ent']) o[k] = esc(o[k] ?? ''); for (const k of ['lic', 'src', 'dom', 'ent']) o.m[k] = esc(o.m[k] ?? ''); o.np ??= 0; o.nc ??= 0; }
  D = j;
}
async function load(keep) {
  const j = await api('bootstrap');
  if (j.error) return toast(t(j.error));       // 服务端已输出内容，读取失败时保留原页面
  take(j); S.cmp = S.cmp.filter(x => typeof x === 'string').slice(0, 30);
  if (route()[0] === 'search' && query.trim() && lv()) await find();
  await more(true);
  render(keep);
}
async function find() { const r = await api('lookup?' + new URLSearchParams({ q: query.trim() })); look = r.error ? {} : r; if (r.error) toast(t(r.error)); }
// 执行一次写操作，然后重新读取
async function put(path, body, msg) { const r = await api(path, body); if (r.error) toast(errTxt(r.error)); else if (msg) toast(msg); await load(true); return r; }

// 后台表单：返回 [接口, 内容, 成功提示, 后续动作]
const numv = e => e.value === '' ? null : +e.value, words = e => [...new Set(e.value.split(/[,，\s]+/).filter(Boolean))], picked = (f, n) => [...f.querySelectorAll(`[name="${n}"]:checked`)].map(x => x.value);
const ADM = {
  fad: e => ['admin/ad', { op: e['ad-op'].value, slot: e['ad-slot'].value, from: e['ad-from'].value, to: e['ad-to'].value, fee: numv(e['ad-fee']), cur: e['ad-cur'].value.trim().toUpperCase(), note: e['ad-note'].value }, '订单已创建，确认收款后上线'],
  fdeal: e => ['admin/deal', { op: e['dl-op'].value, url: e['dl-url'].value, reg: numv(e['dl-reg']), ftd: numv(e['dl-ftd']), pct: numv(e['dl-pct']), cur: e['dl-cur'].value.trim().toUpperCase(), active: e['dl-on'].checked, newKey: !!e['dl-key']?.checked }, '已保存'],
  fconv: e => ['admin/convadd', { op: e['cv-op'].value, event: e['cv-ev'].value, qty: numv(e['cv-qty']), amount: numv(e['cv-amt']), tx: e['cv-tx'].value }, '已入账'],
  fop: (e, f) => {
    const b = { id: f.dataset.t, langs: words(e['o-langs']).map(x => x.toLowerCase()), curs: words(e['o-curs']).map(x => x.toUpperCase()) }, z = [0, 1, 2, 3, 4].map(i => numv(e['b-' + i]));
    for (const k of ['name', 'domain', 'dom', 'ent', 'lic', 'src']) b[k] = e['o-' + k].value;
    for (const k of ['year', 'med', 'np', 'prom', 'nc', 'vis', 'min', 'max']) b[k] = numv(e['o-' + k]);
    for (const k of ['nofee', 'pen', 'check']) b[k] = e['o-' + k].checked;
    for (const k of ['stream', 'app', 'chat']) b[k] = { 1: true, 0: false }[e['o-' + k].value] ?? null;
    for (const k of Object.keys(WEIGHTS)) b[k] = numv(e['sc-' + k]);
    for (const k of ['tools', 'prod', 'pays']) b[k] = picked(f, k);
    if (z.some(v => v !== null)) b.bonus = z;
    return ['admin/op', b, '已保存', r => { go('edit-' + r.id); }];
  }
};

const act = {
  cmp(v) { const i = S.cmp.indexOf(v); if (i >= 0) S.cmp.splice(i, 1); else { if (S.cmp.filter(x => byId(x)).length >= 4) return toast(t('cmpFull')); S.cmp.push(v); } save(); render(true); },
  fol(v) { if (!D.me) return void (go('signin')); return put('follow', { op: v }); },
  clear() { Object.assign(F, F0); render(true); },
  leg(v) { const k = route()[1], a = tool[k].legs; if (v === '1') { if (a.length < MAX_LEGS[k]) a.push(['2.00', 'w']); } else if (a.length > 2) a.pop(); render(true); },
  cat(v) { F.prod = v; render(true); },
  rateok(id) { return put('admin/rate', { id: +id, ok: true }, '已通过'); },
  rateno(id) { return put('admin/rate', { id: +id, ok: false }, '已拒绝'); },
  adset(v) { const [id, d] = v.split(':'); return put('admin/adset', { id: +id, do: d }, { paid: '已确认收款', pause: '已更新', del: '已取消订单' }[d]); },
  deal(op) { dealOp = op; render(true); $('fdeal').scrollIntoView({ block: 'center' }); },
  conv(v) { const [id, to] = v.split(':'); return put('admin/conv', { id: +id, to }, '已更新'); },
  convs(v) { const [op, to] = v.split(':'); return put('admin/conv', { op, month: bizMonth, to }, '已批量更新'); },
  async sim(ev) { const r = await api('demo/convert', { click: route()[1], event: ev }); toast(t(r.error || (r.new ? 'simOk' : 'simDup'))); await more(true); render(true); },
  async copy(id) { const e = $(id); e.select(); try { await navigator.clipboard.writeText(e.value); toast('已复制'); } catch { toast('已选中，请按 Ctrl+C 复制'); } },
  fix(id) { const o = byId(id); lead = { ...lead, kind: 'fix', body: lead.body || `${plain(o.name)} (${cn()}): ` }; leadDone = false; return go('promo'); },
  lead(v) { const [id, d] = v.split(':'); return put('admin/lead', { id: +id, do: d }, d === 'del' ? '已删除' : '已标记处理'); },
  stay() { keepLang(S.lang); },
  back() { step--; fileErr = ''; render(true); },
  async logout() { await put('logout', {}); go('home'); },
  mycase(v) { const [id, d] = v.split(':'); return put('mycase', { id, do: d }); },
  async kill() { if (!auth.kill) { auth.kill = 1; setTimeout(() => { auth.kill = 0; if (route()[0] === 'admin') render(true); }, 5000); return render(true); } auth.kill = 0; await put('admin/kill', {}, '已全部降为 L1'); },
  lvok(c) { return put('admin/approve', { code: c, yes: true }, '已升级并生效'); },
  lvno(c) { return put('admin/approve', { code: c, yes: false }, '已撤销'); },
  lapse(op) { return put('admin/licence', { op }); },
  modok(id) { return put('admin/moderate', { id: +id, ok: true }, '已通过'); },
  modno(id) { return put('admin/moderate', { id: +id, ok: false }, '已拒绝'); },
  cs(v) { const [id, st] = v.split(':'); return put('admin/case', { id: +id, st: +st }); }
};

// ---------- 事件 ----------
const once = async fn => { if (busy) return; busy = true; try { await fn(); } finally { busy = false; } };
if (WEB) {
document.addEventListener('click', e => {
  const l = e.target.closest('a[href]');
  if (l && !l.target && !e.defaultPrevented && !e.button && !e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey && l.origin === location.origin && parsePath(l.pathname)) { e.preventDefault(); if (l.dataset.lang) keepLang(l.dataset.lang); history.replaceState({ y: scrollY }, ''); if (l.href !== location.href) history.pushState(null, '', l.href); return void moved(); }
  const b = e.target.closest('[data-a]'); if (b) once(() => act[b.dataset.a](b.dataset.v)); });
document.addEventListener('change', async e => {
  const x = e.target, v = x.type === 'checkbox' ? x.checked : x.value;
  if (x.id === 's-l') { keepLang(v); return hop(v, S.c); }
  if (x.id === 's-c') return hop(S.lang, v);
  if (x.dataset.lv) { const to = +v, was = D.countries[x.dataset.lv].lv; return put('admin/level', { code: x.dataset.lv, lv: to }, to < was ? '已降级并生效' : '已提交，等待另一位管理员批准'); }
  if (x.dataset.u) { auth[x.dataset.u] = v; return; }
  if (x.dataset.w) { lead[x.dataset.w] = v; return; }
  if (x.dataset.r) { rateDraft[x.dataset.r] = v; return; }
  if (x.id === 'bm') { if (v) bizMonth = v; await more(); return render(true); }
  if (x.id === 'dl-op') { dealOp = v; return render(true); }
  if (x.dataset.d) { draft[x.dataset.d] = v; return; }
  if (x.dataset.tool === 'y') { tool.lucky15.y = v; return render(true); }
  if (x.dataset.f) F[x.dataset.f] = v;
  else if (x.dataset.p) { postDraft[x.dataset.p] = v; if (x.id !== 'p-b') return; }
  else if ('add' in x.dataset) { if (v) S.cmp.push(v); save(); }
  else return;
  render(true);
});
document.addEventListener('input', e => {
  const x = e.target;
  if (x.dataset.calc) { const k = x.dataset.calc; if (k === 'v' || k === 's') { calc[k] = x.value; $('odds-out').innerHTML = oddsOut(); } else { calc.m[k] = x.value; $('mg-out').innerHTML = marginOut(); } }
  else if (x.dataset.tool && x.dataset.tool !== 'y') { const k = route()[1], [, f, i] = /^([a-z])(\d*)$/.exec(x.dataset.tool); if (i) tool[k].legs[i][f === 'o' ? 0 : 1] = x.value; else tool[k][f] = x.value; $('tl-out').innerHTML = calcOut(k); }
  else if (x.id === 'dep') { dep.v = +x.value; const c = offerCalc(mk(byId(route()[1]))); $('olead').textContent = c.lead; $('ocalc').textContent = c.calc; }
  else if (x.type !== 'checkbox' && x.dataset.d) draft[x.dataset.d] = x.value; else if (x.dataset.w) lead[x.dataset.w] = x.value; else if (x.dataset.r === 'body') rateDraft.body = x.value; else if (x.dataset.p) postDraft[x.dataset.p] = x.value; else if (x.dataset.u) auth[x.dataset.u] = x.value;
});
document.addEventListener('submit', e => { e.preventDefault(); once(() => submit(e.target)); });
document.addEventListener('toggle', e => { if (e.target.id === 'filt') F.open = e.target.open; }, true);
history.scrollRestoration = 'manual';
addEventListener('popstate', e => moved(true, e.state?.y || 0));
addEventListener('pagehide', () => history.replaceState({ y: scrollY }, ''));
}
async function submit(f) {
  const id = f.id;
  if (id === 'find') { query = f.elements.q.value; if (!query.trim()) return f.elements.q.focus(); await find(); if (R === 'search') render(); else await go('search'); return; }
  if (id === 'fin' || id === 'fup') {
    const v = f.elements, r = await api(id === 'fin' ? 'login' : 'register', { email: v.email.value, password: v.password.value, ...(id === 'fup' ? { name: v.name.value, country: v.country.value, age: v.age.checked } : {}) });
    if (r.error) { authErr = errTxt(r.error); const age = v.age?.checked; render(true); if (age) $('a-age').checked = true; return; }
    auth = {}; authErr = ''; await load(true); go('mine'); return;
  }
  if (id === 'flead') {
    const miss = [['company', 'ldCo'], ['email', 'email'], ['body', 'ldBody']].find(([k]) => !lead[k]?.trim()), r = miss ? {} : await api('lead', { kind: 'ad', ...lead });
    leadErr = miss ? `${t(miss[1])}: ${t('required')}` : r.error ? errTxt(r.error) : ''; if (!leadErr) { lead = {}; leadDone = true; } render(true); return leadErr && miss ? $('ld-' + miss[0]).focus() : undefined;
  }
  if (id === 'frate') {
    const d = rateDraft, b = { op: f.dataset.t, stars: +d.stars || 0, body: d.body || '' }; for (let k = 1; k < 6; k++) if (d['s' + k]) b['s' + k] = +d['s' + k];
    const r = await api('rate', b); rateErr = r.error ? errTxt(r.error) : ''; if (rateErr) return render(true);
    rateDraft = {}; await load(true); return toast(t(r.st === 'ok' ? 'approved' : 'pending'));
  }
  if (ADM[id]) {
    const gap = [...f.querySelectorAll('input[type=number]:not([data-o])')].find(x => x.value === ''); if (gap) { gap.focus(); return toast(`请填写：${f.querySelector(`label[for="${gap.id}"]`).textContent}`); }
    const [path, body, msg, then] = ADM[id](f.elements, f); const r = await api(path, body); if (r.error) return toast(t(r.error)); toast(msg); await load(true); return then?.(r);   // 出错时保留已填内容
  }
  if (id === 'fcase') {
    const d = draft; fileErr = '';
    if (step === 1 && (!d.op || !d.q1 || !d.q2 || !d.q3)) fileErr = !d.op ? `${t('chooseOp')}: ${t('required')}` : t('needAll');
    else if (step === 2) { d.amt = String(d.amt || '').replace(/[^\d]/g, ''); if (!d.story?.trim()) fileErr = `${t('story')}: ${t('required')}`; else if (!d.want?.trim()) fileErr = `${t('want')}: ${t('required')}`; else if (/(\d[ -]?){12,}/.test(d.story + ' ' + d.want)) fileErr = t('sensitive'); }
    else if (step === 3) {
      const r = await api('complaint', { op: d.op, q1: d.q1, q2: d.q2, q3: d.q3, type: d.ty || 'tyDelay', amount: +d.amt || 0, story: d.story, want: d.want, pub: !!d.pub });
      if (r.error) { fileErr = errTxt(r.error); return render(true); }
      draft = {}; step = 1; await load(true); toast(t('caseDone', { id: r.id })); go('case-' + r.id.toLowerCase()); return;
    }
    if (!fileErr) step++; return render(!!fileErr);
  }
  if (id === 'fpost' || id === 'freply') {
    const d = postDraft, np = id === 'fpost', miss = np && d.b === 'bRate' && !d.op ? 'chooseOp' : np && !d.title?.trim() ? 'title' : !d.body?.trim() ? 'body' : '';
    const r = miss ? {} : await api('post', np ? { board: d.b, op: d.b === 'bRate' ? d.op : undefined, title: d.title, body: d.body } : { thread: f.dataset.t, body: d.body });
    postErr = miss ? `${t(miss)}: ${t('required')}` : r.error ? errTxt(r.error) : ''; if (postErr) return render(true);
    postDraft = {}; await load(true); toast(t(r.st === 'ok' ? 'approved' : 'pending')); if (np) go('t-' + r.thread);
  }
}
if (WEB) {
  // 旧版的 #页面 链接转到新网址
  const old = /^#([\w-]+)$/.exec(location.hash); if (old) { const v = old[1].split('-')[0]; if (Object.hasOwn(NEED, v) && v !== 'none') { R = old[1]; history.replaceState(null, '', pathOf(R, S.lang, S.c)); } }
  const q0 = R === 'search' && new URLSearchParams(location.search).get('q'); if (q0) query = q0.slice(0, 200);
  load(true).then(async () => { if (q0) { await find(); render(true); } if (history.state?.y) scrollTo(0, history.state.y); });
}
}
