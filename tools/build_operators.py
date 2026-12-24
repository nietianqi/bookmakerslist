"""由各国监管机构的公开名册生成 src/main/resources/data/operators.json。

用法：python tools/build_operators.py 名册目录
名册目录里需要这些文件（下载地址见 SRC）：
  gb-domain-names.csv gb-licences.csv gb-businesses.csv   英国
  ie.zip                                                   爱尔兰
  mx.txt      墨西哥 PDF 用 pdftotext -raw -enc UTF-8 转出的文本
  crux-XX.csv 各国流量分档，每行「网址,分档」，可只保留相关域名
法国和哥伦比亚的名册是网页，内容抄录在 FR、CO 两个表里，更新时对照网页修改，并改 CHECKED。
墨西哥名册不写每个网页的品类，留空。只写有出处的内容，查不到的一律留空，页面会显示「未核实」。
"""
import collections, csv, io, json, pathlib, re, sys, zipfile

DIR, OUT = pathlib.Path(sys.argv[1]), pathlib.Path(__file__).parent.parent / 'src/main/resources/data/operators.json'
CHECKED, CRUX = '2026-12-25', '2026-11'
SRC = {
    'GB': 'https://www.gamblingcommission.gov.uk/public-register/business/detail/{}',
    'IE': 'https://www.grai.ie/register/licence-register',
    'FR': 'https://anj.fr/offre-de-jeu-et-marche/operateurs-agrees',
    'CO': 'https://www.coljuegos.gov.co/publicaciones/301841/juegos-operados-por-internet/',
    'MX': 'https://juegosysorteos.segob.gob.mx/work/Sala-Soteos/PDF/VF_PAGS_WEB_AUTORIZADAS_2026_AGO.pdf',
}
CUR = {'GB': 'GBP', 'IE': 'EUR', 'FR': 'EUR', 'CO': 'COP', 'MX': 'MXN'}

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
    ('wplay', 'CO'): dict(pays=['visa', 'pse', 'nequi', 'efecty', 'astropay', 'bancolombia'], paysrc='https://www.wplay.co/')}
SITE = {'888sport': dict(stream=True, app=True, chat=True), 'spreadex': dict(stream=True, app=True), 'genybet': dict(app=True), 'wplay': dict(stream=True, chat=True), 'zamba': dict(app=True, chat=True), 'dazn-bet': dict(app=True, chat=True), 'sky-bet': dict(chat=True), 'stake': dict(chat=True)}

read = lambda f: list(csv.DictReader(open(DIR / f, encoding='utf-8-sig')))
tiers = {}
for c in CUR:
    for line in open(DIR / f'crux-{c.lower()}.csv', encoding='utf8'):
        u, r = line.strip().rsplit(',', 1); h = u.split('//')[1].split(':')[0].split('.')
        for i in range(len(h) - 1): k = (c, '.'.join(h[i:])); tiers[k] = min(tiers.get(k, 9e9), int(r))
pop = lambda c, d: tiers.get((c, d))

ops = {}
def add(id, name, main, code, dom, ent, lic, prod, src, since=None):
    o = ops.setdefault(id, dict(id=id, name=name, domain=main, info=dict(ent=ent, year=YEAR.get(id), **SITE.get(id, {})), listings=[]))
    m = dict(popAt=CRUX if pop(code, dom) else None, lic=lic, src=src, prod=prod, dom=dom, ent=ent, pop=pop(code, dom), since=since, curs=[CUR[code]], **FACTS.get((id, code), {}))
    o['listings'].append(dict(code=code, info={k: v for k, v in m.items() if v is not None}))

# 英国：域名必须在名册里为 Active 或 White Label，且账户有有效的线上牌照
biz = {r['Account Number']: r['Licence Account Name'] for r in read('gb-businesses.csv')}
lic, dom = collections.defaultdict(list), collections.defaultdict(list)
for r in read('gb-licences.csv'):
    if r['Status'] == 'Active' and r['Type'] == 'Remote': lic[r['Account Number']].append((r['Activity'], r['Start Date'][:10]))
for r in read('gb-domain-names.csv'):
    if r['Status'] in ('Active', 'White Label'): dom[re.sub(r'^www\.|/$', '', r['Domain Name'].lower().strip())].append(r['Account Number'])
z = zipfile.ZipFile(DIR / 'ie.zip'); irish = list(csv.DictReader(io.StringIO(z.read('Licence.csv').decode('utf-8-sig'))))
for line in BRANDS.splitlines():
    id, name, main, gb, tn, ie = line.split('|')
    if gb:
        kinds = {a: {x[0] for x in lic[a]} for a in dom[gb] if lic[a]}
        bet = [a for a in kinds if any('General Betting' in k or k == 'Betting Intermediary' for k in kinds[a])]
        cas = [a for a in kinds if 'Casino' in kinds[a] and a not in bet and not any('Casino' in kinds[b] for b in bet)]
        assert bet, f'{gb} 在英国名册里没有有效的投注牌照'
        prod = [S, H] + (['casino'] if any('Casino' in k for k in kinds.values()) else [])
        add(id, name, main, 'GB', gb, biz[bet[0]], ', '.join(bet + cas[:1]), prod, SRC['GB'].format(bet[0]), min(x[1] for x in lic[bet[0]]))
    if tn:
        rows = [r for r in irish if r['Activity'].startswith('Remote Betting') and (r['Account Name'] == tn[1:] if tn[0] == '@' else tn in [x.strip() for x in r['Trading Name'].split(',')])]
        assert rows, f'{tn} 不在爱尔兰名册里'
        r = min(rows, key=lambda x: (x['Activity'] != 'Remote Betting', x['Licence Number'])); assert r['Expiry Date'] > CHECKED
        add(id, name, main, 'IE', ie, r['Account Name'], r['Licence Number'], [S, H], SRC['IE'], r['Issue Date'])
for id, name, d, ent, prod in FR: add(id, name, d, 'FR', d, ent, 'Agrément ANJ', prod, SRC['FR'])
for id, name, d, ent, n in CO: add(id, name, d, 'CO', d, ent, 'Contrato ' + n, [S, 'casino'], SRC['CO'])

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
