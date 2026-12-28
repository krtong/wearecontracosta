#!/usr/bin/env python3
"""Tap water tests by water system and year, for Systems > Water quality (water_quality.js). Writes sys/water_quality.json.

  python3 make_water_quality.py <folder>     the folder keeps the downloads, so a second run is quick; needs shapely

Test results from 2011: State Water Board, "Drinking Water Laboratory Analysis Results <year>" on data.ca.gov, one table a year.
Before 2011: the board's EDT Library, three files of every result in the state (about 2.5 GB unpacked, read as a stream) and a list of the test sites.
Service areas: EPA, Community Water System Service Areas (today's areas, used for every year).

What counts
- Community water systems only: those that serve homes all year.
- Water as delivered: after treatment, in the pipes, or bought already treated. A small system with no such test that year is
  judged by its wells (marked "w"). Never by wells where the water is treated or blended first (BLENDED), nor by raw intakes.
- Only substances with a health limit. The state's table also lists limits for taste and looks (LOOKS), and gives the group
  limit for single disinfection byproducts (PARTS). Gross alpha and beta are left out: their limits apply after other
  readings are subtracted, which the table does not hold.
- An empty result is "not detected" and counts as 0. When a nitrite result equals the nitrate result of the same sample, the nitrate
  figures were entered twice, and that system's nitrite results of that day are dropped.
- Many substances only need a test every three years, so a result stands for its year and the two after it, until the next one.
- Disinfection byproducts are judged in the pipes, as the rule says, and at the plant only when no pipe was tested that year. EBMUD's
  pipe tests are not in the state's table: EBMUD_PIPES has the figure it publishes each year.
- As the rules do for most substances, results are averaged by quarter and then over the year, at each test site; the site
  with the highest average speaks for the system. Nitrate and nitrite are judged by the highest single test.
- The files before 2011 hold no tests from the pipes. Years where disinfection byproducts were only tested at the plant are marked, since
  they are usually higher in the pipes.
- One result over a limit at a treatment plant, when the tests before and after it found none, is dropped: the state calls such a result a
  possible false positive. Not for bromate, which the treatment itself makes and which comes and goes. All three cases are from 1995 to 2001.
- EBMUD's strontium-90 results of 1986 (20 to 330) are dropped: every other year has about 0, so they look like ordinary strontium filed wrong.
- Years with no arsenic test are marked, and for the cities years with no test of disinfection byproducts: those are what comes closest
  to its limit here, so without them there is too little to go on.
- Limits are today's, for every year. An average over the limit here is not a finding of a violation.
"""
import collections, concurrent.futures as cf, csv, glob, gzip, io, json, os, re, shutil, struct, sys, time, urllib.parse, urllib.request, zipfile
import shapely
from shapely.geometry import MultiPoint, Point, Polygon, shape
from shapely.ops import unary_union

ROOT = os.path.dirname(os.path.abspath(__file__))
CKAN = 'https://data.ca.gov/api/3/action/'
PACKAGE = 'drinking-water-open-environmental-data-project-march-23-2023-workshop'
EDT = 'https://www.waterboards.ca.gov/drinking_water/certlic/drinkingwater/documents/edtlibrary/'
AREAS = 'https://services.arcgis.com/cJ9YHowT8TU7DUyn/arcgis/rest/services/Water_System_Boundaries/FeatureServer/0/query?'
EBMUD, DSRSD, ZONE7, CCWD = 'CA0110005', 'CA0110009', 'CA0110010', 'CA0710003'
FIRST = 1988                                               # the years before it have too few tests to say for every system
FILTERS = [{'Principal County Served': 'CONTRA COSTA'}, *({'Water System Number': n} for n in (EBMUD, DSRSD, ZONE7))]

NAMES = {EBMUD: 'EBMUD', DSRSD: 'Dublin San Ramon Services District', CCWD: 'Contra Costa Water District', 'CA0710001': 'City of Antioch',
         'CA0710002': 'Golden State Water, Bay Point', 'CA0710004': 'City of Brentwood', 'CA0710006': 'City of Martinez', 'CA0710007': 'Diablo Water District',
         'CA0710008': 'City of Pittsburg', 'CA0710009': 'Discovery Bay', 'CA0707501': "Angler's Ranch #3", 'CA0707569': 'Anglers Subdivision 4', 'CA0707575': 'Bethel Island Mobile Home Park',
         'CA0707598': 'Camino Mobile Home Park', 'CA0707601': "Russo's Mobile Park", 'CA0707572': 'Bethel Island Mutual Water Company', 'CA0707576': 'Pleasantimes Mutual Water Company', 'CA0707589': 'Bella Vista Water System'}
SHORT = {CCWD: 'CCWD', DSRSD: 'Dublin San Ramon', 'CA0710002': 'Bay Point'}
TOWN_NAMED = {'CA0710001', 'CA0710004', 'CA0710006', 'CA0710008', 'CA0710009'}   # the map already has the town's name there
PLANTS = {'CA0710010', 'CA0710011'}                       # treatment plants that are listed as systems of their own
# EBMUD's yearly water quality reports: trihalomethanes and haloacetic acids, ppb, "highest locational running annual average" (2011 and 2012: of the whole system).
EBMUD_PIPES = {2011: (44, 25), 2012: (40, 22), 2013: (55, 33), 2014: (47, 28), 2015: (52, 37), 2016: (58, 39), 2018: (54, 47), 2019: (50, 51),
               2020: (49, 43), 2021: (45, 38), 2022: (58, 46), 2023: (61, 47), 2024: (58, 49), 2025: (57, 50)}
FROM = {CCWD: ['CA0710010'], 'CA0710007': ['CA0710010'], 'CA0710004': ['CA0710011'], DSRSD: [ZONE7]}   # whose plants also treat their water
BLENDED = {EBMUD, DSRSD, CCWD, 'CA0710001', 'CA0710002', 'CA0710004', 'CA0710006', 'CA0710007', 'CA0710008', 'CA0710009'}
TREATED_CONNECTIONS = {'CA0710007_003_003', 'CA0710001_005_005', 'CA0710001_006_006', 'CA0710002_007_007', 'CA0710002_008_008'}

key = lambda s: re.sub(r'\s+', '', s.upper())
LOOKS = set(map(key, ['MANGANESE', 'IRON', 'COLOR', 'ODOR', 'TURBIDITY', 'TURBIDITY, FIELD', 'TDS', 'CONDUCTIVITY @ 25 C UMHOS/CM', 'CHLORIDE', 'SULFATE', 'ZINC', 'SILVER', 'COPPER, FREE', 'FOAMING AGENTS (SURFACTANTS)']))
PARTS = set(map(key, ['CHLOROFORM', 'BROMOFORM', 'BROMODICHLOROMETHANE', 'DIBROMOCHLOROMETHANE', 'MONOCHLOROACETIC ACID', 'DICHLOROACETIC ACID', 'TRICHLOROACETIC ACID', 'MONOBROMOACETIC ACID', 'DIBROMOACETIC ACID', 'O-XYLENE', 'XYLENE, META AND PARA']))
NOTICE = {'CHLORATE'}                                      # 800 ppb is a notification level, not a limit
BYPRODUCTS = {'TTHM': 80, 'TOTALHALOACETICACIDS(HAA5)': 60}
RADIATION = set(map(key, ['GROSS ALPHA PARTICLE ACTIVITY', 'GROSS BETA PARTICLE ACTIVITY']))
SINGLE = set(map(key, ['NITRATE', 'NITRATE (AS NO3)', 'NITRITE', 'NITRATE-NITRITE']))
PLAIN = {'TTHM': 'trihalomethanes', 'TOTALHALOACETICACIDS(HAA5)': 'haloacetic acids', 'NITRATE(ASNO3)': 'nitrate', 'NITRATE-NITRITE': 'nitrate', 'CHROMIUM,HEX': 'chromium-6',
         'DICHLOROMETHANE': 'dichloromethane', 'DI(2-ETHYLHEXYL)PHTHALATE': 'the plasticizer DEHP', 'COMBINEDURANIUM': 'uranium', 'COMBINEDRADIUM(-226&-228)': 'radium', '38-STRONTIUM-90': 'strontium-90', 'METHYLTERT-BUTYLETHER': 'MTBE', 'BERYLLIUM,TOTAL': 'beryllium', 'THALLIUM,TOTAL': 'thallium', 'DI(2-ETHYLHEXYL)ADIPATE': 'the plasticizer DEHA', 'TOTALRADIUMFORNTNCPER§64442(B)(3)': 'radium', '1,2,3-TRICHLOROPROPANE': '1,2,3-TCP'}
UNIT = {'UG/L': 'ppb', 'MG/L': 'ppm', 'NG/L': 'ppt', 'PCI/L': 'pCi/L', 'MFL': 'million fibers a liter'}

# The EDT Library's substance codes where its name differs from the later tables' name; the rest are matched by name.
OLD_CODES = {'82080': 'TTHM', 'A-049': 'TOTAL HALOACETIC ACIDS (HAA5)', '00620': 'NITRITE', 'A-029': 'NITRATE-NITRITE', '00951': 'FLUORIDE', '01012': 'BERYLLIUM, TOTAL', '01034': 'CHROMIUM',
             '01032': 'CHROMIUM, HEX', '01059': 'THALLIUM, TOTAL', '01097': 'ANTIMONY, TOTAL', '34536': 'O-DICHLOROBENZENE', '34571': 'P-DICHLOROBENZENE', '34301': 'CHLOROBENZENE',
             '81551': 'XYLENES, TOTAL', '34561': '1,3-DICHLOROPROPENE', '81611': 'TRICHLOROTRIFLUOROETHANE', '46491': 'METHYL TERT-BUTYL ETHER', 'A-001': 'THIOBENCARB (BOLERO)', '39340': 'BHC-GAMMA',
             '28012': 'COMBINED URANIUM', '77825': 'LASSO', '38761': '1,2-DIBROMO-3-CHLOROPROPANE', '77651': 'ETHYLENE DIBROMIDE', '39045': '2,4,5-TP', '39516': 'TOTAL POLYCHLORINATED BIPHENYLS (PCB)',
             '34676': '2,3,7,8-TCDD', '13501': '38-STRONTIUM-90', '11503': 'COMBINED RADIUM (-226 & -228)'}


def get(url, tries=4):
    for t in range(tries):
        try:
            return json.load(urllib.request.urlopen(url, timeout=280))
        except Exception as e:
            err = e
            time.sleep(3 * (t + 1))
    raise err


def cached(path, make):
    if not os.path.exists(path):
        data = make()
        with open(path + '.part', 'w') as f:
            json.dump(data, f)
        os.replace(path + '.part', path)
    return json.load(open(path))


def rows(table, where):
    out = []
    while True:
        r = get(CKAN + 'datastore_search?' + urllib.parse.urlencode({'resource_id': table, 'filters': json.dumps(where), 'limit': 32000, 'offset': len(out), 'sort': '_id'}))['result']
        out += r['records']
        if len(out) >= r['total'] or not r['records']:
            assert len(out) == r['total'], (table, where, len(out), r['total'])
            return out


def download(folder):
    os.makedirs(folder, exist_ok=True)
    package = get(CKAN + 'package_show?id=' + PACKAGE)['result']['resources']
    tables = {m[1]: r['id'] for r in package if (m := re.fullmatch(r'Drinking Water Laboratory Analysis Results (\d{4})', r['name']))}
    jobs = [(os.path.join(folder, f'{y}_{i}.json'), t, w) for y, t in tables.items() for i, w in enumerate(FILTERS)]
    with cf.ThreadPoolExecutor(3) as ex:
        results = sum(ex.map(lambda j: cached(j[0], lambda: rows(j[1], j[2])), jobs), [])
    box = {'where': '1=1', 'geometry': '-122.45,37.7,-121.5,38.12', 'geometryType': 'esriGeometryEnvelope', 'inSR': 4326, 'spatialRel': 'esriSpatialRelIntersects', 'outFields': '*', 'outSR': 26910, 'f': 'geojson'}
    return sorted(map(int, tables)), results, cached(os.path.join(folder, 'areas.json'), lambda: get(AREAS + urllib.parse.urlencode(box)))


def dbf(f):
    head = f.read(32)
    count, start, size = struct.unpack('<IHH', head[4:12])
    fields, at = [], 1
    for _ in range((start - 33) // 32):
        d = f.read(32)
        if d[0] == 13:
            break
        fields.append((d[:11].split(b'\0')[0].decode(), at, d[16]))
        at += d[16]
    f.read(start - 32 - 32 * (len(fields) + (d[0] == 13)))
    for _ in range(count):
        r = f.read(size)
        yield {name: r[a:a + n].decode('latin1').strip() for name, a, n in fields}


def archive(folder, results):
    """The results before 2011, in the shape of the later tables' rows."""
    def fetch(name):
        path = os.path.join(folder, name)
        if not os.path.exists(path):
            with urllib.request.urlopen(urllib.request.Request(EDT + name, headers={'User-Agent': 'Mozilla/5.0'}), timeout=280) as r, open(path + '.part', 'wb') as f:
                shutil.copyfileobj(r, f)
            os.replace(path + '.part', path)
        return path

    def inside(name, ending):
        z = zipfile.ZipFile(fetch(name))
        return z.open(next(n for n in z.namelist() if n.endswith(ending)))

    systems = {}
    for r in results:
        if r['Water System Classification'] == 'C':
            systems[r['Water System Number'][2:]] = r
    sites = {r['PRI_STA_C']: r for r in dbf(inside('siteloc_as_dbf.zip', '.dbf')) if r['SYSTEM_NO'] in systems}

    def ours():
        out = []
        for open_it in (lambda: inside('chemxarc_as_csv.zip', '.csv'), lambda: inside('chemarch_as_csv.zip', '.csv'), lambda: open(fetch('chemhist.csv'), 'rb')):
            with open_it() as f:
                for line in io.TextIOWrapper(f, 'latin1'):
                    if line[1:line.find('"', 1)] in sites:
                        site, day, *_, code, sign, value = next(csv.reader([line]))
                        out.append([site, day.split()[0], code, sign, value])
        return out

    limits = {key(r['Analyte Name']): (r['Analyte Name'], r['MCL'], r['Units of Measure']) for r in results if r['MCL']}
    codes = {}
    for c in dbf(inside('pre_2016_storet.zip', '.dbf')):
        name, old = key(OLD_CODES.get(c['STORE_NUM'], c['CHEMICAL__'])), float(c['MCL'] or 0)
        if name in limits and (old or c['STORE_NUM'] in OLD_CODES):
            codes[c['STORE_NUM']] = (*limits[name], limits[name][1] / old if old else 1)   # the same limit in another unit gives the factor between the units
    assert not set(OLD_CODES) - set(codes), set(OLD_CODES) - set(codes)
    out = []
    for site, day, code, sign, value in cached(os.path.join(folder, 'before_2011.json'), ours):
        if code not in codes or sign == '-' or not value:
            continue
        s, (name, limit, unit, factor) = sites[site], codes[code]
        n, point = 'CA' + s['SYSTEM_NO'], site[-3:]
        month, date, year = map(int, day.split('/'))
        label, code = s['SOURCE_NAM'].upper(), f'{n}_{point}_{point}'
        plant = s['STATUS'][-1:] == 'T' and s['STATUS'] != 'PT' or re.search(r'\bW?TP\b', label)
        kind = 'IN' if re.search(r'\bRAW\b|INTAKE', label) else 'CC' if s['STATUS'] == 'PT' else 'TP' if plant else 'WL' if s['WATER_TYPE'] == 'G' else 'IN'
        out.append({**systems[s['SYSTEM_NO']], 'PS Code': code, 'Facility Type': kind, 'Sampling Point Name': label, 'Sample Date': f'{year}-{month:02}-{date:02}',
                    'Analyte Name': name, 'MCL': limit, 'Units of Measure': unit, 'Result': 0 if sign == '<' else float(value) * factor})
    after = collections.defaultdict(list)
    for r in out:
        after[r['PS Code'], r['Analyte Name']].append(r)
    drop = {id(r) for r in out if r['Analyte Name'] == '38-STRONTIUM-90' and r['Sample Date'][:4] == '1986'}
    for (_, name), tests in after.items():
        tests.sort(key=lambda r: r['Sample Date'])
        if tests[0]['Facility Type'] == 'TP' and name != 'BROMATE':
            drop |= {id(b) for a, b, c in zip(tests, tests[1:], tests[2:]) if b['Result'] > b['MCL'] and not a['Result'] and not c['Result']}
    return [r for r in out if id(r) not in drop and int(r['Sample Date'][:4]) >= FIRST - 2]


def tests_by_year(results):
    """{system: {year: {substance: {site: {'v': [(quarter, share of the limit, value)], 'w': at the well}}}}} and {system: {year: [lead]}}"""
    T = collections.defaultdict(lambda: collections.defaultdict(lambda: collections.defaultdict(dict)))
    lead = collections.defaultdict(lambda: collections.defaultdict(list))
    serves = collections.defaultdict(set)
    for n, src in FROM.items():
        for s in src:
            serves[s].add(n)
    nitrate = {(r['PS Code'], r['Sample Date'], r['Result']) for r in results if key(r['Analyte Name']) == 'NITRATE' and r['Result']}
    twice = {(r['Water System Number'], r['Sample Date']) for r in results if key(r['Analyte Name']) == 'NITRITE' and (r['PS Code'], r['Sample Date'], r['Result']) in nitrate}
    for r in results:
        n, kind, name, site = r['Water System Number'], r['Facility Type'], key(r['Analyte Name']), r['PS Code']
        if r['Water System Classification'] != 'C':
            continue
        year, quarter = int(r['Sample Date'][:4]), (int(r['Sample Date'][5:7]) - 1) // 3
        if name == 'LEAD' and site.endswith('_DST_LCR'):
            assert r['Units of Measure'] == 'UG/L'
            lead[n][year].append(r['Result'] or 0)
        if not r['MCL'] or name in LOOKS | PARTS | RADIATION | NOTICE:
            continue
        if name == 'NITRITE' and (n, r['Sample Date']) in twice or n == EBMUD and year in EBMUD_PIPES and name in BYPRODUCTS:
            continue
        well = kind == 'WL' or kind == 'TP' and 'WELL' in r['Sampling Point Name'].upper()     # a chlorinator on one well is still that well
        if not (kind in ('TP', 'DS', 'ST') or well or kind == 'CC' and site in TREATED_CONNECTIONS):
            continue
        unit, limit, v = UNIT[r['Units of Measure']], r['MCL'], r['Result'] or 0
        if name in SINGLE and unit == 'ppb':
            unit, limit, v = 'ppm', limit / 1000, v / 1000
        for to in ({n} - PLANTS - {ZONE7}) | serves[n]:
            if well and (to != n or to in BLENDED):
                continue
            s = T[to][year][name].setdefault(site, {'v': [], 'w': well, 'pipe': kind == 'DS', 'limit': limit, 'unit': unit})
            s['v'].append((quarter, v))
    for year, figures in EBMUD_PIPES.items():
        for (name, limit), v in zip(BYPRODUCTS.items(), figures):
            T[EBMUD][year][name]['report'] = {'v': [(0, v)], 'w': False, 'pipe': True, 'limit': limit, 'unit': 'ppb'}
    return T, lead


def judge(name, s):
    if name in SINGLE:
        return max(v for _, v in s['v'])
    q = collections.defaultdict(list)
    for k, v in s['v']:
        q[k].append(v)
    return sum(sum(x) / len(x) for x in q.values()) / len(q)


def year_result(tests, year, city):
    """[substances, [[name, value, unit, limit, percent of the limit, tests at that site, 1 = at the well, year tested], ... highest first, up to 3],
    lead or 0, 1 = byproducts tested at the plant only + 2 = no arsenic test + 4 = a city with no byproducts test]"""
    out, tested, marks = {}, set(), 2 + 4 * city
    for name in {name for y in range(year - 2, year + 1) for name in tests.get(y, {})}:
        y = max(y for y in range(year - 2, year + 1) if name in tests.get(y, {}))
        sites = tests[y][name]
        for best in ([lambda s: s['pipe']] if name in BYPRODUCTS else []) + [lambda s: not s['w']]:
            sites = {k: s for k, s in sites.items() if best(s)} or sites
        if name in BYPRODUCTS:
            marks &= ~4
        if name in BYPRODUCTS and not any(s['pipe'] or s['w'] for s in sites.values()):
            marks |= 1
        if name == 'ARSENIC':
            marks &= ~2
        s = max(sites.values(), key=lambda s: judge(name, s) / s['limit'])
        v, label = judge(name, s), PLAIN.get(name, name.lower().removesuffix(',total'))
        tested.add(label)
        percent = 100 * v / s['limit']
        row = [label, float(f'{v:.3g}'), s['unit'], s['limit'], 101 if 100 < percent < 101 else round(percent), 0 if 'report' in sites else len(s['v']), int(s['w']), y]
        if row[4] > 0 and (label not in out or (y, row[4]) > (out[label][7], out[label][4])):
            out[label] = row
    return [len(tested), sorted(out.values(), key=lambda r: -r[4])[:3], 0, marks]


def p90(v):
    v = sorted(v)
    i = .9 * len(v)                          # the rule's own way: the sample at 0.9 x count, between two when it falls between
    lo = max(int(i), 1)
    return round(v[lo - 1] + (v[min(lo, len(v) - 1)] - v[lo - 1]) * (i - int(i)), 1)


def places(geo, wanted):
    """Scene metres (x east, z south of the map's centre). Areas inside the county; a dot for systems too small to see."""
    meta = json.load(open(os.path.join(ROOT, 'lite/meta.json')))
    cx, cy = (meta['x1'] - meta['x0']) / 2, (meta['y1'] - meta['y0']) / 2
    E, N = meta['x0'] + cx, meta['y0'] + cy
    county = Polygon([(e - cx, cy - n) for e, n in meta['ring']]).buffer(0)
    G = {}
    for f in geo['features']:
        n = f['properties']['PWSID']
        if n in wanted:
            G[n] = shapely.transform(shape(f['geometry']), lambda p: [(x - E, N - y) for x, y in p]).buffer(0).intersection(county)
    # CCWD's area also covers the cities it sells to and farmland it does not pipe. Keep it to where the site's water map has at least 20 of its buildings in a 500 m square.
    homes = []
    for f in glob.glob(os.path.join(ROOT, 'sys/city/*.bin')):
        x, z = map(int, re.findall(r'(-?\d+)_(-?\d+)\.bin', f)[0])
        b = gzip.open(f).read()
        R = struct.unpack('<%dh' % (len(b) // 2), b)
        p = 0
        while p < len(R):
            if R[p + 5] == 9:
                homes.append(((x + .5) * 1000 + R[p + 6] * .05, (z + .5) * 1000 + R[p + 7] * .05))
            p += 6 + R[p] * 2
    square = lambda h: (h[0] // 500, h[1] // 500)
    count = collections.Counter(map(square, homes))
    homes = {(round(h[0], -2), round(h[1], -2)) for h in homes if count[square(h)] >= 20}
    G[CCWD] = G[CCWD].intersection(MultiPoint(sorted(homes)).buffer(450).buffer(-250)).difference(unary_union([g for n, g in G.items() if n != CCWD]).buffer(1))
    # one system inside another (a mobile home park in a city) is cut out of the bigger one
    out = {}
    for n, g in G.items():
        if g.is_empty:
            continue
        if g.area < 1.2e6:
            c = g.representative_point()
            out[n] = {'p': [round(c.x), round(c.y)]}
            continue
        g = g.buffer(40).buffer(-40).simplify(25)
        parts = [p for p in getattr(g, 'geoms', [g]) if p.area > 6e4]
        at = max(parts, key=lambda p: p.area).buffer(-300)
        at = (at if not at.is_empty else max(parts, key=lambda p: p.area)).representative_point()
        ring = lambda r: [round(v) for pt in r.coords for v in pt]
        out[n] = {'a': [ring(r) for p in parts for r in [p.exterior, *(i for i in p.interiors if Polygon(i).area > 6e4)]], **({} if n in TOWN_NAMED else {'lp': [round(at.x), round(at.y)]})}
    return out


def main(folder):
    years, results, geo = download(folder)
    T, lead = tests_by_year(results + archive(folder, results))
    years = [*range(FIRST, years[0]), *years]
    info = {}
    for r in results:
        if r['Water System Classification'] == 'C' and r['Water System Number'] not in PLANTS | {ZONE7}:
            info[r['Water System Number']] = (r['Water System Name'], r['Population Served'])
    P = places(geo, info)
    title = lambda s: ' '.join(w if re.search(r'\d', w) else w.capitalize() for w in s.split())
    systems = []
    for n, (name, people) in sorted(info.items(), key=lambda x: -x[1][1]):
        if n not in P:
            print('no service area, left out:', n, name)
            continue
        by = {}
        for y in years:
            if any(T[n].get(y - k) for k in range(3)):
                by[y] = year_result(T[n], y, n in BLENDED)
                if len(lead[n].get(y, [])) >= 5:
                    by[y][2] = [p90(lead[n][y]), len(lead[n][y])]
        systems.append({'id': n, 'n': NAMES.get(n, title(name)), **({'t': SHORT[n]} if n in SHORT else {}), 'pop': int(people), **P[n], 'y': by})
    json.dump({'years': years, 'to': max(r['Sample Date'] for r in results), 'systems': systems}, open(os.path.join(ROOT, 'sys/water_quality.json'), 'w'), separators=(',', ':'))
    print(len(systems), 'systems,', years[0], 'to', years[-1])


if __name__ == '__main__':
    main(sys.argv[1])
