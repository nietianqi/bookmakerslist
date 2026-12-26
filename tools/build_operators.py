"""由各国监管机构的公开名册生成 src/main/resources/data/operators.json。

用法：python tools/build_operators.py 名册目录
名册目录里需要这些文件（下载地址见 SRC）：
  gb-domain-names.csv gb-licences.csv gb-businesses.csv   英国
  ie.zip                                                   爱尔兰
  pe.json gb-actions.json apps.json                        秘鲁名册、英国处罚记录、iOS 应用，由 tools/fetch_sources.py 下载
  mx.txt      墨西哥 PDF 用 pdftotext -raw -enc UTF-8 转出的文本
  crux-XX.csv 各国流量分档，每行「网址,分档」，可只保留相关域名
法国和哥伦比亚的名册是网页，内容抄录在 FR、CO 两个表里，更新时对照网页修改，并改 CHECKED。
墨西哥名册不写每个网页的品类，留空。只写有出处的内容，查不到的一律留空，页面会显示「未核实」。
"""
import collections, csv, datetime, io, json, pathlib, re, sys, unicodedata, zipfile

DIR, OUT = pathlib.Path(sys.argv[1]), pathlib.Path(__file__).parent.parent / 'src/main/resources/data/operators.json'
CHECKED, CRUX = '2026-12-26', '2026-11'
SRC = {
    'GB': 'https://www.gamblingcommission.gov.uk/public-register/business/detail/{}',
    'IE': 'https://www.grai.ie/register/licence-register',
    'FR': 'https://anj.fr/offre-de-jeu-et-marche/operateurs-agrees',
    'CO': 'https://www.coljuegos.gov.co/publicaciones/301841/juegos-operados-por-internet/',
    'MX': 'https://juegosysorteos.segob.gob.mx/work/Sala-Soteos/PDF/VF_PAGS_WEB_AUTORIZADAS_2026_AGO.pdf',
    'PE': 'https://apuestasdeportivas.mincetur.gob.pe/Titulares_autorizacion.html',
}
CUR = {'GB': 'GBP', 'IE': 'EUR', 'FR': 'EUR', 'CO': 'COP', 'MX': 'MXN', 'PE': 'PEN'}

# 编号: 名称, 主域名, 英国域名, 爱尔兰名册商号, 爱尔兰域名
BRANDS = '''bet365|bet365|bet365.com|bet365.com|bet365|bet365.com
william-hill|William Hill|williamhill.com|williamhill.com|William Hill|williamhill.com
ladbrokes|Ladbrokes|ladbrokes.com|ladbrokes.com|Ladbrokes|ladbrokes.com
coral|Coral|coral.co.uk|coral.co.uk|Coral|coral.co.uk
paddy-power|Paddy Power|paddypower.com|paddypower.com|Paddy Power|paddypower.com
betfair|Betfair|betfair.com|betfair.com|Betfair|betfair.com
sky-bet|Sky Bet|skybet.com|skybet.com|Sky Bet|skybet.com
betfred|Betfred|betfred.com|betfred.com||
betvictor|BetVictor|betvictor.com|betvictor.com|BetVictor|betvictor.com
unibet|Unibet|unibet.co.uk|unibet.co.uk|Unibet|unibet.ie
betway|Betway|betway.com|betway.com|Betway|betway.ie
888sport|888sport|888sport.com|888sport.com|888Sport|888sport.com
spreadex|Spreadex|spreadex.com|spreadex.com|spreadex sports|spreadex.ie
10bet|10bet|10bet.co.uk|10bet.co.uk|10bet|10bet.co.uk
boylesports|BoyleSports|boylesports.com|boylesports.com|BOYLE Sports|boylesports.com
betano|Betano|betano.co.uk|betano.co.uk||
betmgm|BetMGM|betmgm.co.uk|betmgm.co.uk||
midnite|Midnite|midnite.com|midnite.com|Midnite|midnite.com
tote|Tote|tote.co.uk|tote.co.uk|Tote|tote.ie
virgin-bet|Virgin Bet|virginbet.com|virginbet.com||
livescore-bet|LiveScore Bet|livescorebet.com|livescorebet.com|LiveScore Bet|livescorebet.com
kwiff|kwiff|kwiff.com|kwiff.com|Kwiff|kwiff.com
quinnbet|QuinnBet|quinnbet.com|quinnbet.com|QuinnBet|quinnbet.com
smarkets|Smarkets|smarkets.com|smarkets.com|Smarkets|smarkets.com
matchbook|Matchbook|matchbook.com|matchbook.com|Matchbook|matchbook.com
leovegas|LeoVegas|leovegas.co.uk|leovegas.co.uk||
talksport-bet|talkSPORT BET|talksportbet.com|talksportbet.com|talkSPORT BET|talksportbet.com
parimatch|Parimatch|parimatch.co.uk|parimatch.co.uk||
bet-uk|Bet UK|betuk.com|betuk.com||
dabble|Dabble|dabble.co.uk|dabble.co.uk||
fitzdares|Fitzdares|fitzdares.com|fitzdares.com|FITZDARES|fitzdares.com
star-sports|Star Sports|starsports.bet|starsports.bet|Star Sports|starsports.bet
vbet|VBET|vbet.co.uk|vbet.co.uk||
highbet|HighBet|highbet.co.uk|highbet.co.uk||
hollywoodbets|Hollywoodbets|hollywoodbets.co.uk|hollywoodbets.co.uk||
netbet|NetBet|netbet.co.uk|netbet.co.uk|NetBet|netbet.ie
betgoodwin|BetGoodwin|betgoodwin.co.uk|betgoodwin.co.uk|Betgoodwin|betgoodwin.co.uk
pricedup|PricedUp|pricedup.bet|pricedup.bet||
akbets|AK Bets|akbets.bet|akbets.bet||
planet-sport-bet|Planet Sport Bet|planetsportbet.com|planetsportbet.com||
novibet|Novibet|novibet.ie||Novibet|novibet.ie
tonybet|Tonybet|tonybet.com||Tonybet|tonybet.com
betdaq|Betdaq|betdaq.com||Betdaq|betdaq.com
bar-one-racing|Bar One Racing|baroneracing.com||@Bar-One Racing Limited|baroneracing.com
betmaster|Betmaster|betmaster.ie||Betmaster|betmaster.ie
bwin|bwin|bwin.com||Bwin|bwin.com
fitzwilliam-sports|Fitzwilliam Sports|fitzwilliam.bet||Fitzwilliam Sports|fitzwilliam.bet
sportingbet|Sportingbet|sportingbet.com||Sportingbet|sportingbet.com'''

S, H, P = 'sports', 'racing', 'poker'
FR = [  # 编号, 名称, 域名, 主体, 品类：法国 ANJ 名册
    ('circus-bet', 'Circus Bet', 'circusbet.fr', 'BCFR2', [S]), ('dazn-bet', 'DAZN Bet', 'daznbet.fr', 'BCFR4', [S]), ('bwin', 'bwin', 'bwin.fr', 'B.E.S. SAS', [S, P]),
    ('betclic', 'Betclic', 'betclic.fr', 'Betclic Enterprises Limited', [S, H, P]), ('betsson', 'Betsson', 'betsson.fr', 'BETSSON FRANCE SA', [S, P]),
    ('unibet', 'Unibet', 'unibet.fr', 'FDJ Online Betting and Gaming France', [S, H, P]), ('zeturf', 'ZEturf', 'zeturf.fr', 'FDJ Online Betting and Gaming France', [S, H, P]),
    ('feelingbet', 'Feelingbet', 'feelingbet.fr', 'Feeling Publishing', [S]), ('olybet', 'OlyBet', 'olybet.fr', 'FP Opérateur', [S]), ('genybet', 'Genybet', 'genybet.fr', 'GENYBET', [S, H]),
    ('bet365', 'bet365', 'bet365.fr', 'HILLSIDE (New Media Malta) PLC', [S, H, P]), ('yesorno', 'YesOrNo', 'yesorno-jeu.fr', 'La Différenciation Evidente', [S]), ('netbet', 'NetBet', 'netbet.fr', 'Netbet FR SAS', [S]),
    ('pmu', 'PMU', 'pmu.fr', 'Pari Mutuel Urbain', [S, H, P]), ('pokerstars', 'PokerStars', 'pokerstars.fr', 'Reel Malta Limited', [S, P]), ('vbet', 'VBET', 'vbet.fr', 'VBET France', [S]), ('winamax', 'Winamax', 'winamax.fr', 'Winamax', [S, P])]
CO = [  # 编号, 名称, 域名, 主体, 合同：哥伦比亚 Coljuegos 名册
    ('wplay', 'Wplay', 'wplay.co', 'Aquila Global Group S.A.S.', '2182'), ('betplay', 'BetPlay', 'betplay.com.co', 'Corredor Empresarial S.A.', '1876'), ('betsson', 'Betsson', 'betsson.co', 'Colbet S.A.S.', '1895-B'),
    ('zamba', 'Zamba', 'zamba.co', 'E Total Gaming S.A.S.', '1894'), ('codere', 'Codere', 'codere.com.co', 'Codere Online Colombia S.A.S.', '2218'), ('luckia', 'Luckia', 'luckia.co', 'Luckia Colombia S.A.S.', '1932'),
    ('sportium', 'Sportium', 'sportium.com.co', 'Sportium Apuestas Colombia S.A.S.', '1942'), ('rushbet', 'RushBet', 'rushbet.co', 'Rush Street Interactive Colombia S.A.S.', '1972'), ('rivalo', 'Rivalo', 'rivalo.co', 'Teclino S.A.S.', '1997'),
    ('yajuego', 'YaJuego', 'yajuego.co', 'Games and Betting S.A.S.', '2240'), ('bwin', 'bwin', 'bwin.co', 'Bwin Latam S.A.S.', '2229'), ('stake', 'Stake', 'stake.com.co', 'Stake Colombia S.A.S.', '2226'),
    ('betano', 'Betano', 'betano.co', 'Kaizen Gaming Colombia S.A.S.', '2104'), ('mr-yoker', 'MrYoker', 'mryoker.co', 'Global Vitxo S.A.S.', 'C2261'), ('bext', 'Bext', 'bext.co', 'Quartzplay Colombia S.A.S.', 'C2293')]
MX = '''playcity|PlayCity|playcity.com
strendus|Strendus|strendus.com.mx
jubilee|Jubilee|jubilee.mx
vivento|Vivento|vivento.mx
bwin|bwin|bwin.mx
betsson|Betsson|betsson.mx
novibet|Novibet|novibet.mx
bbonline|BB Online|bbonline.mx
estadio-gana|Estadio Gana|estadiogana.mx
foliatti-casino|Foliatti Casino|foliatticasino.mx
rushbet|RushBet|rushbet.mx
instabet|Instabet|instabet.mx
golden-bet|Golden Bet|goldenbet.com.mx
calupoh|Calupoh|calupoh.mx
betway|Betway|betway.mx
winner|Winner|winner.mx
caliente|Caliente|caliente.mx
codere|Codere|codere.mx
10bet|10bet|10bet.mx
red-casino|Red Casino|redcasino.mx
betcris|Betcris|betcris.mx
william-hill|William Hill|williamhill.mx
betmexico|BetMéxico|betmexico.mx
stake|Stake|stake.mx
coolbet|Coolbet|coolbet.mx
playdoit|Playdoit|playdoit.mx
capri-casino|Capri Casino|capricasino.mx
winpot|Winpot|winpot.mx
versus-bet|Versus|versus-bet.mx
pickwin|Pickwin|pickwin.mx
brazino777|Brazino777|brazino777.mx
micasino|MiCasino|micasino.com
lasvegas-en-vivo|Las Vegas en Vivo|lasvegasenvivo.com'''

# 域名: 编号, 名称：秘鲁 MINCETUR 名册里的体育投注网站
PE = '''casinoatlanticcity.com|casino-atlantic-city|Casino Atlantic City
caliente.pe|caliente|Caliente
apuestatotal.com|apuesta-total|Apuesta Total
bet365.pe|bet365|bet365
bet4.pe|bet4|Bet4
doradobet.com|doradobet|DoradoBet
betano.pe|betano|Betano
olimpo.bet|olimpo-bet|Olimpo.bet
teapuesto.pe|te-apuesto|Te Apuesto
inkabet.pe|inkabet|Inkabet
meridianbet.pe|meridianbet|Meridianbet
rushbet.pe|rushbet|RushBet
somoscasino.com|somos-casino|Somos Casino
betsson.pe|betsson|Betsson
betsafe.pe|betsafe|Betsafe
betmaster.pe|betmaster|Betmaster
stake.pe|stake|Stake
lafija.com|la-fija|La Fija
jokerbet.pe|jokerbet|Jokerbet
ganaexpress.bet|gana-express|Gana Express
pentagol.pe|pentagol|Pentagol
megapuesta.pe|megapuesta|Megapuesta
juegaenlinea.pe|juega-en-linea|Juega en Línea
betara.com|betara|Betara
coolbet.pe|coolbet|Coolbet
tinbet.pe|tinbet|Tinbet
masterbets365.com|masterbets365|Masterbets365
retabet.pe|retabet|RETAbet
9r.com|9r|9R
1xbet.pe|1xbet|1xBet
betcris.pe|betcris|Betcris
bitelbet.pe|bitelbet|Bitelbet
pe.aciertala.com|aciertala|Aciértala
betgol.pe|betgol|Betgol
apuesto.com|apuesto|Apuesto
fixplay.pe|fixplay|Fixplay
tiorico.bet|tio-rico|Tío Rico
betwarrior.pe|betwarrior|BetWarrior
palmsbet.pe|palms-bet|Palms Bet
livesport.pe|livesport|Livesport
betkeko.pe|betkeko|Betkeko
bet12.pe|bet12|Bet12
bestamerica.pe|bestamerica|Bestamerica
montanabetapuestas.com|montanabet|Montanabet'''

# 英国 Gambling Commission 处罚与和解：记录编号: 金额（英镑）, 原因。原因用固定代号，前端负责翻译
#   aml 反洗钱  sr 客户保护  excl 自我排除  id 同一客户的多个账户  card 信用卡  tech 技术标准
# 306 到 309 是同一件案子（Betfair 与 Paddy Power 共 200 万英镑），只记一次
ACTS = {'341': (609104, ['aml', 'sr']), '330': (900000, ['sr']), '307': (2000000, ['sr'], 1), '299': (86843, ['excl']), '293': (650000, ['aml', 'sr']), '291': (10000000, ['aml', 'sr']), '271': (82687, ['id']), '272': (33075, ['id']),
        '286': (240000, ['tech']), '260': (2022000, ['aml', 'sr']), '229': (23000, ['card']), '224': (343035, ['aml', 'sr']), '225': (239085, ['aml', 'sr'])}
SAME = {'306': '307', '308': '307', '309': '307'}

# 成立年份取自 Wikidata（P571），同名条目有歧义的不收
YEAR = {'bet365': 2000, 'william-hill': 1934, 'ladbrokes': 1886, 'paddy-power': 1988, 'betfred': 1967, 'betvictor': 1946, 'unibet': 1997, 'betway': 2006, '888sport': 2008, 'spreadex': 1999, 'boylesports': 1989, 'betano': 2013, 'tote': 1928, 'leovegas': 2011,
        'hollywoodbets': 2000, 'netbet': 2001, 'vbet': 2003, 'bwin': 1997, 'novibet': 2010, 'pokerstars': 2001, 'betsson': 2001, 'pmu': 1930, 'winamax': 1999, 'codere': 1980, 'luckia': 1980, 'sportium': 2007, 'betplay': 2018, 'bar-one-racing': 1995, 'sportingbet': 1997}
# 平台自己的公开页面上写明的内容；k 开头的是全站共用信息
FACTS = {
    ('ladbrokes', 'GB'): dict(pays=['visa', 'mastercard', 'paypal', 'applepay', 'googlepay', 'paysafecard', 'bank'], paysrc='https://help.ladbrokes.com/en/general-information/payments/deposit-methods'),
    ('888sport', 'GB'): dict(pays=['visa', 'mastercard', 'paypal', 'applepay', 'trustly', 'paysafecard', 'bank'], min=10, paysrc='https://www.888sport.com/banking/?pid=deposit'),
    ('unibet', 'GB'): dict(pays=['visa', 'mastercard', 'applepay', 'googlepay', 'trustly', 'bank'], paysrc='https://www.unibet.co.uk/'),
    ('bwin', 'FR'): dict(pays=['visa', 'mastercard', 'paypal', 'applepay', 'skrill', 'paysafecard', 'bank'], paysrc='https://www.bwin.fr/'),
    ('genybet', 'FR'): dict(pays=['visa', 'mastercard', 'paysafecard', 'bank'], paysrc='https://www.genybet.fr/'),
    ('wplay', 'CO'): dict(pays=['visa', 'pse', 'nequi', 'efecty', 'astropay', 'bancolombia'], paysrc='https://www.wplay.co/'),
    ('bet365', 'GB'): dict(pays=['visa', 'mastercard', 'paypal', 'applepay'], min=5, paysrc='https://help.bet365.com/s/en/payments/deposit-methods'),
    ('betfair', 'GB'): dict(pays=['paypal', 'applepay', 'bank'], paysrc='https://support.betfair.com/app/answers/detail/54-how-do-i-deposit-funds-into-my-account/'),
    ('paddy-power', 'GB'): dict(pays=['paypal', 'applepay', 'skrill', 'neteller', 'bank'], paysrc='https://helpcenter.paddypower.com/app/answers/detail/1894-how-to-deposit/'),
    ('william-hill', 'GB'): dict(pays=['visa', 'mastercard', 'paypal', 'applepay'], min=5, paysrc='https://help.williamhill.com/hc/en-gb/articles/21812883018653'),
    ('william-hill', 'IE'): dict(pays=['visa', 'mastercard', 'applepay'], min=5, paysrc='https://help.williamhill.com/hc/en-gb/articles/36945435483549'),
    ('coral', 'GB'): dict(pays=['visa', 'mastercard', 'paypal', 'applepay', 'paysafecard', 'bank'], paysrc='https://coral.co.uk/en/games/c/slots'),
    ('sky-bet', 'GB'): dict(pays=['visa', 'mastercard', 'applepay', 'bank'], min=5, paysrc='https://support.skybet.com/app/answers/detail/deposit-queries'),
    ('betfred', 'GB'): dict(pays=['visa', 'mastercard', 'applepay', 'bank'], min=5, paysrc='https://insights.betfred.com/education/betfred-deposits-methods/'),
    ('betvictor', 'GB'): dict(pays=['applepay'], paysrc='https://www.betvictor.com/blog/best-casino-app-real-money-uk/'),
    **{('boylesports', c): dict(pays=['visa', 'mastercard', 'paypal', 'applepay', 'googlepay', 'skrill', 'neteller', 'paysafecard', 'bank'], paysrc='https://support.boylesports.com/hc/en-us/articles/45775235850897') for c in ('GB', 'IE')},
    ('betmgm', 'GB'): dict(pays=['paypal', 'applepay', 'bank'], min=10, paysrc='https://help.betmgm.co.uk/hc/en-gb/articles/12184730187538'),
    ('winamax', 'FR'): dict(pays=['visa', 'mastercard', 'paypal', 'applepay', 'skrill', 'neteller', 'paysafecard', 'bank'], min=1, paysrc='https://www.winamax.fr/winamax-mode-emploi_faq_methodes-de-depot?LICENSE=FR'),
    ('zeturf', 'FR'): dict(pays=['visa', 'mastercard', 'paypal', 'applepay', 'skrill', 'paysafecard', 'bank'], paysrc='https://faq.zeturf.fr/hc/fr/articles/24225321647634'),
    ('pmu', 'FR'): dict(pays=['paypal', 'applepay', 'bank'], paysrc='https://communaute-aide.pmu.fr/questions/2981944-gerer-approvisionnements-retraits'),
    ('caliente', 'MX'): dict(pays=['visa', 'mastercard', 'spei', 'oxxo', 'paysafecard'], min=20, paysrc='https://www.caliente.mx/informacion/opciones-de-pago'),
    ('codere', 'MX'): dict(pays=['visa', 'mastercard', 'spei', 'oxxo'], min=100, paysrc='https://www.codere.mx/ayuda/deposito-online'),
    ('betsson', 'MX'): dict(pays=['spei', 'oxxo'], min=100, paysrc='https://www.betsson.mx/blog/sobre-betsson/metodos-de-pago-betsson/'),
    ('strendus', 'MX'): dict(pays=['visa', 'mastercard', 'spei', 'paypal'], paysrc='https://www.strendus.com.mx/terminos-y-condiciones/'),
    ('winpot', 'MX'): dict(pays=['visa', 'mastercard', 'spei', 'oxxo', 'astropay'], min=100, paysrc='https://www.winpot.mx/static/html/T%26CWeb'),
    ('betplay', 'CO'): dict(pays=['pse'], paysrc='https://betplay.com.co/faq/apuestas'),
    ('rushbet', 'CO'): dict(pays=['visa', 'mastercard', 'pse', 'nequi', 'daviplata', 'efecty'], paysrc='https://ayuda.rushbet.co/hc/es/articles/360006092713'),
    ('yajuego', 'CO'): dict(pays=['pse', 'efecty', 'astropay'], paysrc='https://ayuda.yajuego.co/como-hacer-un-ingreso/'),
    ('betsson', 'CO'): dict(pays=['pse', 'nequi', 'efecty'], paysrc='https://www.betsson.co/blog/sobre-betsson/como-depositar-en-betsson-guia/'),
    ('codere', 'CO'): dict(pays=['pse', 'efecty'], paysrc='https://www.codere.com.co/ayuda/deposito-online'),
    ('betano', 'PE'): dict(pays=['yape', 'plin', 'pagoefectivo'], paysrc='https://support.betano.pe/hc/en-us/articles/7410733070493-What-payment-methods-are-available'),
    ('apuesta-total', 'PE'): dict(pays=['visa', 'mastercard', 'yape', 'plin', 'pagoefectivo'], paysrc='https://www.apuestatotal.com/recargas'),
    ('inkabet', 'PE'): dict(pays=['visa', 'mastercard', 'yape', 'plin', 'bank'], min=20, paysrc='https://support.inkabet.pe/'),
    ('betsson', 'PE'): dict(pays=['visa', 'mastercard', 'yape', 'plin', 'pagoefectivo', 'skrill', 'neteller', 'paysafecard', 'bank'], min=15, paysrc='https://www.betsson.pe/es?action=login&returnUrl=%2Fdeposito'),
    ('te-apuesto', 'PE'): dict(pays=['yape', 'plin', 'pagoefectivo'], min=5, paysrc='https://blog.teapuesto.pe/como-cargar-saldo-metodos-de-pago/')}
SITE = {'888sport': dict(stream=True, app=True, chat=True), 'spreadex': dict(stream=True, app=True), 'genybet': dict(app=True), 'wplay': dict(stream=True, chat=True), 'zamba': dict(app=True, chat=True), 'dazn-bet': dict(app=True, chat=True), 'sky-bet': dict(chat=True), 'stake': dict(chat=True)}

OWN, NOT, GENERIC = {6445910854, 6496247175, 1534694205, 1398218112, 6444049676, 6499587872, 6757076374, 503101282, 1606883530, 675620909, 1497080598}, {1269574267, 591053245, 6446778643, 6454844445, 1448861466, 6451135575}, {'limited', 'gaming', 'group', 'online', 'sports', 'games', 'betting', 'france', 'entertainment', 'colombia', 'international', 'sociedad', 'anonima', 'cerrada', 'peru', 'digital', 'services'}

read = lambda f: list(csv.DictReader(open(DIR / f, encoding='utf-8-sig')))
# iOS 应用：名称要含品牌名，且开发者网址或名称能对上平台；对不上的用 OWN 人工确认，NOT 是人工排除的
load = lambda f: json.loads((DIR / f).read_text(encoding='utf8')) if (DIR / f).exists() else {}
flat = lambda t: re.sub(r'[^a-z0-9]', '', unicodedata.normalize('NFD', t or '').lower())
STORE, unsure = load('apps.json'), []
def ios(id, name, code, dom, ent):
    b, best = flat(name), None
    for r in STORE.get(f'{id} {code}', []):
        if b not in flat(r['trackName']) or r['trackId'] in NOT: continue
        site = re.sub(r'^https?://(www\.)?', '', r['sellerUrl'] or '').split('/')[0]; word = {flat(w) for w in re.findall(r'\w{4,}', ent)} & {flat(w) for w in re.findall(r'\w{4,}', r['sellerName'])} - GENERIC
        if not (r['trackId'] in OWN or flat(dom.split('.')[0]) in flat(site) or word): unsure.append((id, code, r['trackId'], r['trackName'], r['sellerName'], r['sellerUrl'], r['userRatingCount'], ent)); continue
        if best is None or r['userRatingCount'] > best['userRatingCount']: best = r
    return best and [best['trackId'], best['trackName'].strip(), round(best['averageUserRating'], 1) if best['userRatingCount'] >= 10 else None, best['userRatingCount'], CHECKED]

tiers = {}
for c in CUR:
    for line in open(DIR / f'crux-{c.lower()}.csv', encoding='utf8'):
        u, r = line.strip().rsplit(',', 1); h = u.split('//')[1].split(':')[0].split('.')
        for i in range(len(h) - 1): k = (c, '.'.join(h[i:])); tiers[k] = min(tiers.get(k, 9e9), int(r))
pop = lambda c, d: tiers.get((c, d))

ops = {}
def add(id, name, main, code, dom, ent, lic, prod, src, since=None, acts=None):
    o = ops.setdefault(id, dict(id=id, name=name, domain=main, info=dict(ent=ent, year=YEAR.get(id), **SITE.get(id, {})), listings=[]))
    app = ios(id, name, code, dom, ent)
    m = dict(popAt=CRUX if pop(code, dom) else None, lic=lic, src=src, prod=prod, dom=dom, ent=ent, pop=pop(code, dom), since=since, ios=app, acts=acts, curs=[CUR[code]], **FACTS.get((id, code), {}))
    o['listings'].append(dict(code=code, info={k: v for k, v in m.items() if v is not None}))

# 英国：域名必须在名册里为 Active 或 White Label，且账户有有效的线上牌照
biz = {r['Account Number']: r['Licence Account Name'] for r in read('gb-businesses.csv')}
lic, dom = collections.defaultdict(list), collections.defaultdict(list)
for r in read('gb-licences.csv'):
    if r['Status'] == 'Active' and r['Type'] == 'Remote': lic[r['Account Number']].append((r['Activity'], r['Start Date'][:10]))
for r in read('gb-domain-names.csv'):
    if r['Status'] in ('Active', 'White Label'): dom[re.sub(r'^www\.|/$', '', r['Domain Name'].lower().strip())].append(r['Account Number'])
found = collections.defaultdict(list)
for x in load('gb-actions.json') or []: found[x['acc']].append(x)
def penalties(accounts):       # 按牌照账号对应；出现新记录时要先读原文，补进 ACTS
    out = {}
    for x in (x for a in accounts for x in found[a]):
        k = SAME.get(x['id'], x['id'])
        assert k in ACTS, f"新的处罚记录 {x['id']} {x['name']} {x['date']}，请核对后写进 ACTS"
        a = ACTS[k]; assert f'{a[0]:,}' in x['text'] or a[0] >= 1e6, x['id']; d = datetime.datetime.strptime(x['date'], '%d %B %Y').date().isoformat()
        out[k] = dict(id=k, d=d, a=a[0], w=a[1], k='set' if x['kind'] == 'Settlement' else 'fine', **({'j': 1} if len(a) > 2 else {}))
    return sorted(out.values(), key=lambda v: v['d'], reverse=True)
z = zipfile.ZipFile(DIR / 'ie.zip'); irish = list(csv.DictReader(io.StringIO(z.read('Licence.csv').decode('utf-8-sig'))))
for line in BRANDS.splitlines():
    id, name, main, gb, tn, ie = line.split('|')
    if gb:
        kinds = {a: {x[0] for x in lic[a]} for a in dom[gb] if lic[a]}
        bet = [a for a in kinds if any('General Betting' in k or k == 'Betting Intermediary' for k in kinds[a])]
        cas = [a for a in kinds if 'Casino' in kinds[a] and a not in bet and not any('Casino' in kinds[b] for b in bet)]
        assert bet, f'{gb} 在英国名册里没有有效的投注牌照'
        prod = [S, H] + (['casino'] if any('Casino' in k for k in kinds.values()) else [])
        add(id, name, main, 'GB', gb, biz[bet[0]], ', '.join(bet + cas[:1]), prod, SRC['GB'].format(bet[0]), min(x[1] for x in lic[bet[0]]), penalties(sorted(set(dom[gb]))))
    if tn:
        rows = [r for r in irish if r['Activity'].startswith('Remote Betting') and (r['Account Name'] == tn[1:] if tn[0] == '@' else tn in [x.strip() for x in r['Trading Name'].split(',')])]
        assert rows, f'{tn} 不在爱尔兰名册里'
        r = min(rows, key=lambda x: (x['Activity'] != 'Remote Betting', x['Licence Number'])); assert r['Expiry Date'] > CHECKED
        add(id, name, main, 'IE', ie, r['Account Name'], r['Licence Number'], [S, H], SRC['IE'], r['Issue Date'])
for id, name, d, ent, prod in FR: add(id, name, d, 'FR', d, ent, 'Agrément ANJ', prod, SRC['FR'])
for id, name, d, ent, n in CO: add(id, name, d, 'CO', d, ent, 'Contrato ' + n, [S, 'casino'], SRC['CO'])


# 秘鲁：只收状态为 VIGENTE 的体育投注网站；同一网址另有「JUEGOS」授权的加上赌场品类
host = lambda r: re.sub(r'^https?://|^www\.|/.*$', '', re.sub(r'^https?://', '', r['WEB'].strip().lower()))
peru = load('pe.json'); games = {host(r) for r in peru if 'APUESTAS' not in r['SERVTECN'] and r['NUM_EXPEDIENTE'].startswith('VIGENTE')}; named = {x.split('|')[0]: x.split('|')[1:] for x in PE.splitlines()}
for r in peru:
    d = host(r)
    if 'APUESTAS' not in r['SERVTECN']: continue
    if not r['NUM_EXPEDIENTE'].startswith('VIGENTE'): print('秘鲁跳过', d, r['NUM_EXPEDIENTE']); continue
    assert d in named, f'秘鲁名册有新网站 {d}，请补进 PE'; id, name = named.pop(d); n = re.sub(r'\s*-\s*', '-', r['DATO1'].strip())
    add(id, name, d, 'PE', d, ' '.join(r['NOMBRE_COMERCIAL'].split()), f"R.D. {n}, Registro {r['REGISTRO'].strip()}", [S, 'casino'] if d in games else [S], SRC['PE'], datetime.datetime.strptime(r['TELEFONO'].strip(), '%d/%m/%Y').date().isoformat())
if named: print('PE 表里已不在名册的：', list(named))

# 墨西哥：只收状态为 Operando 的网页。文本顺序是「持证人 运营方 网址 状态」
txt = re.sub(r'\s+', ' ', open(DIR / 'mx.txt', encoding='utf8').read()); txt = re.sub(r'Versalles No\. 49.*?Status(?: Operacional)?', '', txt)
parts = re.split(r'(www\.(?!gob\.mx)\S+)', txt); mx = {}
for i in range(1, len(parts), 2):
    st = re.match(r'\s*(Operando|Sin operaciones|P.ginas web|Procedimiento)', parts[i + 1]); holder = re.findall(r'(?:^|\s)[1-9]\d{0,2}\s+(\D.*?(?:C\.\s?V\.))', parts[i - 1])
    mx[parts[i][4:].lower()] = (st and st[1], holder[-1] if holder else None)
for line in MX.splitlines():
    id, name, d = line.split('|'); st, holder = mx.get(d, (None, None))
    if st != 'Operando' or not holder: print('墨西哥跳过', d, st, holder); continue
    add(id, name, d, 'MX', d, holder, 'Autorización DGJS', None, SRC['MX'])

out = sorted(ops.values(), key=lambda o: o['id'])
assert len({o['domain'] for o in out}) == len(out)
OUT.write_text(json.dumps(dict(checked=CHECKED, crux=CRUX, operators=out), ensure_ascii=False, indent=1) + '\n', encoding='utf8', newline='\n')
print(len(out), '个平台', dict(collections.Counter(l['code'] for o in out for l in o['listings'])))
print('没有流量分档：', [(o['id'], l['code'], l['info']['dom']) for o in out for l in o['listings'] if 'pop' not in l['info']])
print('应用待确认：'); [print('  ', *x, sep=' | ') for x in unsure]
