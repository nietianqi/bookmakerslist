"""下载 build_operators.py 要用的补充资料，存进名册目录。

用法：python tools/fetch_sources.py 名册目录 [pe|actions|apps ...]，不写名称就全部下载。
  pe       秘鲁 MINCETUR「Titulares de Autorización」       -> pe.json
  actions  英国 Gambling Commission 的处罚与和解记录         -> gb-actions.json
  apps     苹果商店公开接口：每个平台在每个国家的 iOS 应用     -> apps.json（接口限速，约 10 分钟，可中断后继续）
"""
import concurrent.futures, html, json, pathlib, re, sys, time, urllib.parse, urllib.request

DIR = pathlib.Path(sys.argv[1]); WANT = sys.argv[2:] or ['pe', 'actions', 'apps']
UA = {'User-Agent': 'Mozilla/5.0 (compatible; directory-data-check)'}
def get(url, data=None, headers=None, tries=3):
    for i in range(tries):
        try:
            with urllib.request.urlopen(urllib.request.Request(url, data, {**UA, **(headers or {})}), timeout=25) as r: return r.read().decode('utf-8', 'replace')
        except OSError:
            if i == tries - 1: raise
            time.sleep(3 * (i + 1))
def save(name, v): (DIR / name).write_text(json.dumps(v, ensure_ascii=False, indent=1), encoding='utf8'); print(name, len(v), flush=True)
clean = lambda s: re.sub(r'\s+', ' ', html.unescape(re.sub(r'<[^>]+>', ' ', s))).strip()

def pe():
    r = json.loads(get('https://consultasenlinea.mincetur.gob.pe/webCasinos/sistema/ws/wsConsultaWeb.asmx/listarConsultasRegistros_AD', json.dumps(dict(objEnCon=dict(OPR=3, CRITERIO='', DES_CRITERIO=''))).encode(), {'Content-Type': 'application/json; charset=utf-8'}))['d']
    save('pe.json', json.loads(r) if isinstance(r, str) else r)

def actions():
    base = 'https://www.gamblingcommission.gov.uk/public-register/regulatory-action'; page, rows = get(base + 's/full'), []
    for b in page.split('gcweb-search-result--item">')[1:]:
        g = lambda p: (lambda m: clean(m[1]) if m else None)(re.search(p, b, re.S))
        rows.append(dict(id=g(r'detail/(\d+)'), kind=g(r'gcweb5-tag">(.*?)<'), name=g(r'detail/\d+">(.*?)</a>'), acc=g(r'Account number:\s*</strong>(\d+)'), date=g(r'Decision date:\s*</strong>(.*?)</p>'), out=g(r'Outcomes:\s*</strong>(.*?)</p>')))
    def more(r): t = clean(re.sub(r'<script.*?</script>|<style.*?</style>', ' ', get(f"{base}/detail/{r['id']}"), flags=re.S)); r['text'] = t[max(t.find('Decision date'), 0):].split('Is this page useful')[0][:4000]
    with concurrent.futures.ThreadPoolExecutor(4) as ex: list(ex.map(more, rows))
    save('gb-actions.json', rows)

def apps():
    ops = json.loads((pathlib.Path(__file__).parent.parent / 'src/main/resources/data/operators.json').read_text(encoding='utf8'))['operators']; f = DIR / 'apps.json'
    out = json.loads(f.read_text(encoding='utf8')) if f.exists() else {}
    todo = [(o, l['code']) for o in ops for l in o['listings'] if f"{o['id']} {l['code']}" not in out]
    for i, (o, c) in enumerate(todo):
        try: rs = json.loads(get('https://itunes.apple.com/search?' + urllib.parse.urlencode(dict(term=o['name'], country=c.lower(), entity='software', limit=10)), tries=5))['results']
        except OSError as e: print('失败', o['id'], c, e, flush=True); time.sleep(30); continue
        out[f"{o['id']} {c}"] = [{k: r.get(k) for k in ('trackId', 'trackName', 'sellerName', 'sellerUrl', 'averageUserRating', 'userRatingCount', 'primaryGenreName', 'contentAdvisoryRating', 'currentVersionReleaseDate')} for r in rs]
        f.write_text(json.dumps(out, ensure_ascii=False, indent=1), encoding='utf8'); time.sleep(3.1)
    print('apps.json', len(out))

for w in WANT: globals()[w]()
