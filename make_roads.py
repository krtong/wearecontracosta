#!/usr/bin/env python3
"""Pavement condition for the Systems tab's Roads map: every street section rated for the Metropolitan Transportation Commission.

    python3 make_roads.py RAW_DIR       # needs numpy, scipy, shapely, pillow; then python3 make_sizes.py

RAW_DIR/mtc/p*.json      MTC Vital Signs, streets and roads   https://data.bayareametro.gov/resource/s7d2-ex4k
RAW_DIR/mtc/cities.json  the same, averages by city and year  https://data.bayareametro.gov/resource/cxt7-wwcq
RAW_DIR/flood/county.json  the county line                    https://gis.cccounty.us (County_Boundary_Contra_Costa_County)
Writes sys/roads.bin (the lines), sys/road_names.json (what a tap shows) and sys/roads.json (cities). Nothing is estimated: a street with no rating is left out.
"""
import collections, glob, json, re, sys
from pyproj import Transformer
from shapely import LineString, prepare
from sysgeo import CX, CY, ROOT, cities, esri, middles, ground, write_lines

RAW = sys.argv[1]; CLASS = ['Excellent', 'Very Good', 'Good', 'Fair', 'At Risk', 'Poor', 'Failed']
tr = Transformer.from_crs(4326, 26910, always_xy=True)
county = esri(json.load(open(RAW + '/flood/county.json'))['features'][0]); near = county.buffer(30); prepare(near)
town = cities(); [prepare(s) for s in town.values()]; names = list(town)
rows = [r for f in sorted(glob.glob(RAW + '/mtc/p*.json')) for r in json.load(open(f))]


def title(s):
    s = re.sub(r'\s+', ' ', s or '').strip()
    s = re.sub(r'\s\d{3,4}[A-Za-z]$', '', s)  # the county's road log numbers
    return re.sub(r"[A-Za-z0-9']+", lambda m: m[0].upper() if m[0].upper() in ('NB', 'SB', 'EB', 'WB', 'II', 'III') else m[0].capitalize(), s)


lines, tap, words, miles, out = [], [], {}, collections.defaultdict(lambda: [0] * 7), collections.Counter()
word = lambda s: words.setdefault(s, len(words))
for r in rows:
    if r.get('pci_info') not in CLASS or not r.get('geometry'): out['no rating or place'] += 1; continue
    c, parts = CLASS.index(r['pci_info']), r['geometry']['coordinates']
    if r['geometry']['type'] == 'LineString': parts = [parts]
    got = []
    for p in parts:
        x, y = tr.transform(*zip(*[q[:2] for q in p])); l = LineString([(a - CX, CY - b) for a, b in zip(x, y)])
        if l.length < 1: continue
        if not near.contains(l.interpolate(.5, normalized=True)): out['outside the county'] += 1; continue
        got.append(l.simplify(.7))
    if not got: continue
    mid = max(got, key=lambda l: l.length).interpolate(.5, normalized=True); where = next((i for i, n in enumerate(names) if town[n].contains(mid)), -1)
    for l in got: lines.append((list(l.coords), 0, 0, 2, c)); miles[where][c] += l.length / 1609.344
    d = (r.get('pci_date') or '')[:7]
    tap.append([word(title(r['road_name'])), word(title(r.get('start_location'))), word(title(r.get('end_location'))), c, int(d.replace('-', '')) if d else 0, where, [[round(v) for q in l.simplify(3).coords for v in q] for l in got]])
n = write_lines(ROOT / 'sys/roads.bin', lines, ground())
json.dump({'words': list(words), 'towns': names, 'rows': tap}, open(ROOT / 'sys/road_names.json', 'w'), separators=(',', ':'))

avg = {r['jurisdiction']: r for r in json.load(open(RAW + '/mtc/cities.json'))}; Y = list(range(2014, 2025)); C = []
for i, name in [*enumerate(names), (-1, 'Unincorporated Contra Costa')]:
    a = avg[name]; m = miles[i]; p = middles()[name] if i >= 0 else None
    C.append({'n': name if i >= 0 else 'Unincorporated county', **({'p': p} if p else {}), 'lane': float(a['total_lane_miles']), 'v': [int(a[f'pci_3yr_{y}']) if a.get(f'pci_3yr_{y}') else None for y in Y], 'mi': [round(v, 1) for v in m]})
json.dump({'years': Y, 'cities': C}, open(ROOT / 'sys/roads.json', 'w'), separators=(',', ':'))
print(len(rows), 'rows', dict(out), len(tap), 'sections kept', n, 'pieces', round(sum(sum(m) for m in miles.values())), 'miles')
for c in C: print(c['n'], c['v'][-1], [round(v) for v in c['mi']])
