#!/usr/bin/env python3
"""Make sys/income.json for the Systems tab's Income map, and the 1990 and 2000 census tract outlines it is drawn on.

    python3 make_income.py FOLDER       # needs dbfread, pyshp, pyproj and shapely; sys/cpi.json, sys/tracts_2010.json and sys/tracts_2020.json

Every figure is a published one. FOLDER holds these files from www2.census.gov, under the names in brackets:
  census_1990/CD90_3A_07 (of the California discs, the one with this county's tracts): stf300ca.dbf, stf314ca.dbf   [s00_07.dbf, s14_07.dbf]
  census_2000/datasets/Summary_File_3/California: cageo_uf3.zip, ca00006_uf3.zip   [cageo.zip, uf3_06.zip]
  programs-surveys/acs/summary_file/YEAR/data/5_year_seq_by_state/California, for 2010, 2015 and 2020, the file that holds table B19013
      (sequence 53, 59, 58): Tracts_Block_Groups_Only, the other geographies, and the geography list   [acs_YEAR_T.zip, acs_YEAR_A.zip, geo_YEAR.csv]
  programs-surveys/acs/summary_file/2024/table-based-SF/data/5YRData/acsdt5y2024-b19013.dat        [b19013_2024.dat]
  geo/tiger/PREVGENZ/tr/tr90shp/tr06_d90_shp.zip, geo/tiger/TIGER2010/TRACT/2000/tl_2010_06013_tract00.zip   [same names]
"""
import csv, io, json, re, sys, zipfile
from pathlib import Path
import pyproj, shapefile, shapely
from dbfread import DBF
from shapely.geometry import Point, Polygon, shape

RAW, ROOT = Path(sys.argv[1]), Path(__file__).parent
SYS = ROOT / 'sys'
CPI = json.loads((SYS / 'cpi.json').read_text())
PLACES = json.loads((ROOT / 'bounds/places.json').read_text())['places']
FIPS = {'Antioch': '02252', 'Bethel Island': '06210', 'Brentwood': '08142', 'Clayton': '13882', 'Concord': '16000', 'Crockett': '17274', 'Danville': '17988',
        'Diablo': '19150', 'Discovery Bay': '19339', 'El Cerrito': '21796', 'Hercules': '33308', 'Kensington': '38086', 'Knightsen': '38772', 'Lafayette': '39122', 'Martinez': '46114',
        'Moraga': '49187', 'Oakley': '53070', 'Orinda': '54232', 'Pinole': '57288', 'Pittsburg': '57456', 'Pleasant Hill': '57764', 'Port Costa': '58380', 'Richmond': '60620',
        'San Pablo': '68294', 'San Ramon': '68378', 'Walnut Creek': '83346'}
NAME_OF = {v: k for k, v in FIPS.items()}

# Median income of the cities. 1949 and 1959 (families) and 1979 (households): Bay Area Census, census.bayareametro.gov/historical-data/YEAR/CITY.
# 1969 (families): 1970 Census of Population, vol. 1 part 6 (California), tables 89, 107 and 118. (The Bay Area Census page for 1970 gives families and
# single people together, a different measure.)
CITIES = {
    1950: {'Antioch': 3960, 'Concord': 3941, 'El Cerrito': 4255, 'Martinez': 3720, 'Pittsburg': 3693, 'Richmond': 3536, 'San Pablo': 3454},
    1960: {'Antioch': 6778, 'Concord': 7323, 'Danville': 8746, 'El Cerrito': 8155, 'Lafayette': 9640, 'Martinez': 6951, 'Pinole': 7667, 'Pittsburg': 6100,
           'Pleasant Hill': 7750, 'Richmond': 6851, 'San Pablo': 6300, 'Walnut Creek': 8465},
    1970: {'Antioch': 10972, 'Brentwood': 10233, 'Concord': 12614, 'El Cerrito': 13358, 'Lafayette': 17635, 'Martinez': 12014, 'Moraga': 19615, 'Orinda': 21473,
           'Pinole': 13113, 'Pittsburg': 9224, 'Pleasant Hill': 13203, 'Richmond': 10363, 'San Pablo': 9057, 'Walnut Creek': 14647},
    1980: {'Antioch': 20892, 'Brentwood': 14700, 'Clayton': 35067, 'Concord': 22130, 'Danville': 37376, 'El Cerrito': 21715, 'Hercules': 31506, 'Lafayette': 31993,
           'Martinez': 24102, 'Moraga': 35811, 'Oakley': 18520, 'Orinda': 39912, 'Pinole': 25628, 'Pittsburg': 19629, 'Pleasant Hill': 23205, 'Richmond': 15597,
           'San Pablo': 12915, 'San Ramon': 31804, 'Walnut Creek': 24813}}
TO_SCENE = pyproj.Transformer.from_crs(4269, 26910, always_xy=True).transform


def area(rings):
    """Even-odd rings [x, z, x, z, ...] as one shape."""
    s = Polygon()
    for r in rings: s = s.symmetric_difference(Polygon(list(zip(r[::2], r[1::2]))).buffer(0))
    return s


def rings(g):
    return [[int(v) for c in r.coords[:-1] for v in c] for q in getattr(g, 'geoms', [g]) if q.geom_type == 'Polygon' for r in [q.exterior, *q.interiors]]


# the county's land: older tracts and city limits run out into the Bay, where nobody lives, so they are cut at the shore the newer tracts keep to
LAND = shapely.union_all([area(t['a']) for t in json.loads((SYS / 'tracts_2010.json').read_text())['tracts'].values()])


def outlines(year, name, number):
    """The county's tracts of one census as {tract: {a: rings, lp: a point inside}}, in scene metres, simplified together."""
    reader, parts = shapefile.Reader(str(RAW / name)), {}
    for s in reader.iterShapeRecords():
        tract = number(s.record.as_dict())
        if tract:
            parts.setdefault(tract, []).append(shape(s.shape.__geo_interface__))
    ids = sorted(parts)
    def scene(a):
        e, n = TO_SCENE(a[:, 0], a[:, 1])
        a = a.copy(); a[:, 0] = e - 589000; a[:, 1] = 4196500 - n
        return a
    geoms = [shapely.transform(shapely.make_valid(shapely.union_all(parts[i])), scene).intersection(LAND) for i in ids]
    ids, geoms = zip(*[(i, g) for i, g in zip(ids, geoms) if g.area > 1e4])
    out = {}
    for i, g in zip(ids, shapely.coverage_simplify(geoms, 12)):
        g = shapely.set_precision(g, 1); p = g.representative_point()
        out[i] = {'a': rings(g), 'lp': [round(p.x), round(p.y)]}
    (SYS / f'tracts_{year}.json').write_text(json.dumps({'source': f'US Census Bureau, {year} census tract outlines ({name})',
        'coords': 'scene metres: x = UTM10 E - 589000, z = 4196500 - N, rounded to 1 m, simplified together so neighbours still share edges (12 m)', 'tracts': out}, separators=(',', ':')))
    print(year, len(out), 'tracts')


def tract90(r):
    return r['TRACTBASE'] + (r['TRACTSUF'] or '00') if r['CO'] == '013' else None


def stf3_1990():
    tracts, cities, want = {}, {}, {}
    for r in DBF(RAW / 's00_07.dbf', encoding='latin1'):
        if r['SUMLEV'] == '140' and r['CNTY'] == '013': want[r['LOGRECNU']] = (tracts, r['TRACTBNA'].strip().ljust(6, '0'))
        elif r['SUMLEV'] == '160' and r['PLACEFP'] in NAME_OF: want[r['LOGRECNU']] = (cities, NAME_OF[r['PLACEFP']])
    for r in DBF(RAW / 's14_07.dbf', encoding='latin1'):
        if r['LOGRECNU'] in want: d, k = want[r['LOGRECNU']]; d[k] = figure(r['P080A001'], None, 150001)
    return tracts, cities


def sf3_2000():
    want, tracts, cities = {}, {}, {}
    with zipfile.ZipFile(RAW / 'cageo.zip') as z:
        for l in io.TextIOWrapper(z.open(z.namelist()[0]), 'latin1'):
            lev, comp, rec = l[8:11], l[11:13], l[18:25]
            if comp != '00': continue
            if lev == '140' and l[31:34] == '013': want[rec] = (tracts, l[55:61].replace(' ', '0'))
            elif lev == '160' and l[45:50] in NAME_OF: want[rec] = (cities, NAME_OF[l[45:50]])
    with zipfile.ZipFile(RAW / 'uf3_06.zip') as z:
        for r in csv.reader(io.TextIOWrapper(z.open(z.namelist()[0]), 'latin1')):
            if r[4] in want: d, k = want[r[4]]; d[k] = figure(int(r[87]), None, 200001)
    return tracts, cities


def acs(year):
    want, tracts, cities = {}, {}, {}
    if year == 2024:
        rows = (r for r in csv.DictReader(open(RAW / 'b19013_2024.dat'), delimiter='|') if re.match(r'(1400000US06013|1600000US06)', r['GEO_ID'][:14]))
        for r in rows:
            g = r['GEO_ID']; d, k = (tracts, g[-6:]) if g[:3] == '140' else (cities, NAME_OF.get(g[-5:]))
            if k: d[k] = figure(r['B19013_E001'], r['B19013_M001'], 250001)
        return tracts, cities
    for r in csv.reader(open(RAW / f'geo_{year}.csv', encoding='latin1')):
        g = next((c for c in r if re.match(r'(14000US06013|16000US06)', c)), None)
        if g: k = (tracts, g[-6:]) if g[:3] == '140' else (cities, NAME_OF.get(g[-5:]))
        if g and k[1]: want[r[4]] = k
    for part in 'TA':
        with zipfile.ZipFile(RAW / f'acs_{year}_{part}.zip') as z:
            got = {}
            for n in z.namelist():
                for r in csv.reader(io.TextIOWrapper(z.open(n), 'latin1')):
                    if r[5] in want and want[r[5]][0] is (tracts if part == 'T' else cities): got.setdefault(r[5], {})[n[0]] = r[176]
            for rec, v in got.items(): d, k = want[rec]; d[k] = figure(v['e'], v.get('m'), 250001)
    return tracts, cities


def figure(v, margin, top):
    """[dollars, margin or null] or, where the census only says the median is above its highest amount, [that amount, null, 1]; None = not published."""
    try: v = round(float(v))
    except ValueError: return None
    if v <= 0: return None
    if v >= top: return [top - 1, None, 1]
    try: margin = round(float(margin))
    except (TypeError, ValueError): margin = None
    return [v, margin if margin and margin > 0 else None]


def drawn(name, year):
    """How a city is drawn for a census: { y, a } = its limits from bounds/places.json nearest in time, or { p } = a dot where it was not a city yet."""
    p = next(p for p in PLACES if p['n'] == name)
    if p.get('inc', '9999') > f'{year}-04-01': return {'p': p['c']}
    v = min((o for o in p['v'] if 'r' in o), key=lambda o: abs(o['y'] - year - .25))
    return {'y': int(v['y']), 'a': rings(shapely.set_precision(shapely.union_all([area(q) for q in v['r']]).intersection(LAND), 1))}


if __name__ == '__main__':
    outlines(1990, 'tr06_d90_shp.zip', tract90)
    outlines(2000, 'tl_2010_06013_tract00.zip', lambda r: r['TRACTCE00'])
    nowadays = [(p['n'], [Polygon(list(zip(q[0][::2], q[0][1::2]))).buffer(0) for q in [o for o in p['v'] if 'r' in o][-1]['r']]) for p in PLACES]
    BAC, ACS = ('https://census.bayareametro.gov/historical-data', 'Bay Area Census'), ('https://www.census.gov/programs-surveys/acs', 'US Census Bureau, American Community Survey')
    periods = []
    def add(label, earned, who, src, tracts=None, cities=None, lines=None, **more):
        periods.append({'label': label, 'who': who, 'earned': earned, 'x': round(CPI['cpi'][str(CPI['base'])] / CPI['cpi'][str(earned)], 4), 'src': src[0], 'srcn': src[1],
                        **({'lines': lines, 'tracts': {k: v for k, v in sorted(tracts.items()) if v}} if tracts else {}), 'cities': {k: v for k, v in sorted(cities.items()) if v}, **more})
    for y, v in CITIES.items():
        src = ('https://www2.census.gov/library/publications/decennial/1970/population-volume-1/', '1970 Census of Population, California') if y == 1970 else BAC
        add(str(y), y - 1, 'household' if y == 1980 else 'family', src, cities={k: [d, None] for k, d in v.items()}, shapes={k: drawn(k, y) for k in v})
    DEC = 'https://www2.census.gov/census_%d/'
    add('1990', 1989, 'household', (DEC % 1990, 'US Census Bureau, 1990 census'), *stf3_1990(), 1990)
    add('2000', 1999, 'household', (DEC % 2000, 'US Census Bureau, 2000 census'), *sf3_2000(), 2000)
    for y in (2010, 2015, 2020, 2024):
        add(f'{y - 4}–{y}', y, 'household', ACS, *acs(y), 2010 if y < 2020 else 2020)
    town = {}
    for lines in (1990, 2000, 2010, 2020): # the city each tract is in, for its name on the card
        for t, o in json.loads((SYS / f'tracts_{lines}.json').read_text())['tracts'].items():
            n = next((n for n, P in nowadays if any(q.contains(Point(o['lp'])) for q in P)), None)
            if n: town.setdefault(str(lines), {})[t] = n
    (SYS / 'income.json').write_text(json.dumps({'base': CPI['base'], 'town': town, 'periods': periods}, separators=(',', ':'), ensure_ascii=False))
    for p in periods: print(p['label'], len(p.get('tracts', {})), 'tracts', len(p['cities']), 'cities', {k: p['cities'].get(k) for k in ('Richmond', 'Orinda')}, p['x'])
