#!/usr/bin/env python3
"""Reported crime by city and year for the Systems tab's Crime map.

    python3 make_crime.py RAW_DIR        # needs numpy, scipy, shapely, pillow, openpyxl; then python3 make_sizes.py

RAW_DIR/oj/crimes.csv    California Department of Justice, Crimes and Clearances 1985-2025   https://openjustice.doj.ca.gov/data
RAW_DIR/pop/*.xlsx       California Department of Finance, E-4 population, January 1 of each year   https://dof.ca.gov/forecasting/demographics/estimates/
Writes sys/crime.json. Counts are as published. The Sheriff's own count and Kensington's police are added together for the unincorporated
county, because the state's population figure covers both. Agencies with no residents of their own (BART, parks, colleges, railroads, Highway Patrol) are left out.
"""
import collections, csv, datetime, glob, json, re, sys
import openpyxl
from shapely import unary_union
from shapely.geometry import Polygon
from sysgeo import ROOT, cities, rings_to_shape

RAW = sys.argv[1]; Y = list(range(1985, 2026)); REST = 'Unincorporated county'
KEYS = {'v': 'Violent_sum', 'hom': 'Homicide_sum', 'rob': 'Robbery_sum', 'ass': 'AggAssault_sum', 'rape': 'ForRape_sum', 'p': 'Property_sum', 'bur': 'Burglary_sum', 'car': 'VehicleTheft_sum', 'lar': 'LTtotal_sum'}
land = unary_union([rings_to_shape([list(zip(r[::2], r[1::2])) for r in t['a']]) for t in json.loads((ROOT / 'sys/tracts_2020.json').read_text())['tracts'].values()]).buffer(5).buffer(-5)
town = cities(land)

pop = collections.defaultdict(dict)
for f in sorted(glob.glob(RAW + '/pop/*.xlsx')):
    book = openpyxl.load_workbook(f, read_only=True, data_only=True); years, on = None, False
    for r in book[book.sheetnames[-1]].iter_rows(values_only=True, max_col=16):
        def year(c):
            if isinstance(c, datetime.datetime): return c.year if c.month == 1 else None
            m = re.fullmatch(r'\s*1[/-]1[/-](\d\d|\d{4})\s*', str(c)); return None if not m else int(m[1]) if len(m[1]) == 4 else 1900 + int(m[1])
        if any(year(c) for c in r): years = [year(c) for c in r]
        k = str(r[0] or '').strip(); K = k.upper().removesuffix(' COUNTY')
        if K == 'CONTRA COSTA': on = True
        elif K == 'DEL NORTE': on = False
        if not on: continue
        k = REST if k.lower() in ('balance of county', 'unincorporated') else k
        if k in town or k == REST:
            for y, v in zip(years, r):
                if y and isinstance(v, (int, float)) and v > 0: pop[k][y] = int(v)

got = collections.defaultdict(dict)
for r in csv.DictReader(open(RAW + '/oj/crimes.csv', encoding='latin-1')):
    if r['County'] != 'Contra Costa County': continue
    n = r['NCICCode'].strip(); n = REST if n in ("Contra Costa Co. Sheriff's Department", 'Kensington') else n
    if n not in town and n != REST: continue
    a = got[n].setdefault(int(r['Year']), dict.fromkeys(KEYS, 0))
    for k, c in KEYS.items(): a[k] += int(r[c] or 0)

out = []
for n in [*town, REST]:
    s = town[n] if n != REST else land.difference(unary_union(list(town.values())).buffer(1)).buffer(-8).buffer(8)
    parts = [g for g in getattr(s, 'geoms', [s]) if g.area > 2e4]; rings = []
    for g in parts:
        g = g.simplify(12 if n != REST else 30)
        for q in [g.exterior, *[i for i in g.interiors if Polygon(i).area > 4e5]]: rings.append([round(v) for c in q.coords for v in c])
    p = max(parts, key=lambda g: g.area).representative_point()
    row = {'n': n, 'a': rings, **({'lp': [round(p.x), round(p.y)]} if n == REST else {}), 'pop': [pop[n].get(y) for y in Y]}
    for k in KEYS: row[k] = [got[n][y][k] if y in got[n] else None for y in Y]
    out.append(row)
    rate = [None if v is None or not q else v / q * 1000 for v, q in zip(row['p'], row['pop'])]; vr = [None if v is None or not q else v / q * 1000 for v, q in zip(row['v'], row['pop'])]
    f = lambda R: ' '.join('  - ' if v is None else f'{v:4.1f}' for v in R[::5] + R[-5:])
    print(f'{n:22}', 'V', f(vr), '| P', f(rate), '| pop', row['pop'][0], row['pop'][-1], sum(len(r) for r in rings) // 2)
json.dump({'years': Y, 'cities': out}, open(ROOT / 'sys/crime.json', 'w'), separators=(',', ':'))
# a year that jumps far from its neighbours is worth a look at the source before it is shown
for c in out:
    for k in ('v', 'p'):
        for i in range(1, len(Y) - 1):
            a, b, d = c[k][i - 1:i + 2]
            if None not in (a, b, d) and min(a, d) > 40 and not .55 < b / ((a + d) / 2) < 1.6: print('check', c['n'], k, Y[i], a, b, d)
