#!/usr/bin/env python3
"""Flood zones, creeks, channels and levees for the Systems tab's Flooding map.

    python3 make_flood.py RAW_DIR ZONES.geojson.gz PANELS.geojson      # needs numpy, scipy, shapely 2.1, pyproj, pillow; then python3 make_sizes.py

ZONES, PANELS            FEMA National Flood Hazard Layer, layers 28 and 3   https://hazards.fema.gov/arcgis/rest/services/public/NFHL/MapServer
RAW_DIR/flood/nhd.json   USGS National Hydrography Dataset, high resolution flowlines (California copy by the Department of Fish and Wildlife)
RAW_DIR/flood/levees.json  California Department of Water Resources, i17 Delta Levees Centerlines 2017
RAW_DIR/storm/p*.json    City of San Ramon, Storm_Drain_Lines_2026 (its own storm drains, and buried creeks in the towns around it), outSR=26910
                         https://gis.sanramon.ca.gov/server/rest/services/Infrastructure/Storm_Drain_Lines_2026/MapServer/0
Writes sys/flood_zones.bin (the zones as a mesh laid on the ground), sys/flood_lines.bin (creeks, channels, levees, storm drains), sys/flood.json
(names, counts, map dates) and sys/flood_homes.json (the zone each building stands in). Creek lines are drawn as mapped; the light
on them runs the way the USGS says the water flows.
"""
import collections, glob, gzip, heapq, json, struct, sys, time
import numpy as np
import shapely
from pyproj import Transformer
from shapely import STRtree, box, unary_union
from shapely.geometry import LineString, Polygon, shape
from shapely.ops import transform
from sysgeo import CX, CY, ROOT, buildings, cities, esri, grid, ground, middles, rings_to_shape, write_lines

RAW, ZONES, PANELS = sys.argv[1:4]; T0 = time.time(); say = lambda *a: print(f'{time.time() - T0:5.1f}s', *a, flush=True)
KIND = ['Floodway', '100-year', '500-year', 'Behind a levee', 'Not studied']
tr = Transformer.from_crs(4326, 26910, always_xy=True)
def local(g): return transform(lambda x, y, z=None: (lambda e, n: (np.asarray(e) - CX, CY - np.asarray(n)))(*tr.transform(x, y)), g)
land = unary_union([rings_to_shape([list(zip(r[::2], r[1::2])) for r in t['a']]) for t in json.loads((ROOT / 'sys/tracts_2020.json').read_text())['tracts'].values()]).buffer(5).buffer(-5)


def kind(p):
    z, s = p['FLD_ZONE'], (p.get('ZONE_SUBTY') or '').upper()
    if 'FLOODWAY' in s and z == 'AE': return 0
    if z in ('AE', 'A', 'AO', 'AH', 'VE'): return 1
    if z == 'X' and '0.2 PCT' in s: return 2
    if z == 'X' and 'LEVEE' in s: return 3
    if z == 'D': return 4


# ---- zones
shapely.prepare(land); parts = collections.defaultdict(list); hide = collections.Counter()
for f in json.load(gzip.open(ZONES))['features']:
    k = kind(f['properties'])
    if k is None: hide[f['properties']['FLD_ZONE'], f['properties'].get('ZONE_SUBTY')] += 1; continue
    g = local(shape(f['geometry'])).buffer(0)
    if land.intersects(g): parts[k].append(g if land.contains(g) else g.intersection(land))
say('zones read', {KIND[k]: len(v) for k, v in parts.items()}, 'not drawn', dict(hide))
whole, seen = {}, None
for k in sorted(parts):  # where two sheets overlap, the stronger zone stands
    g = unary_union(parts[k]); whole[k] = g if seen is None else g.difference(seen); seen = g if seen is None else unary_union([seen, g])
polys, ks = [], []
for k, g in whole.items():
    for p in getattr(g, 'geoms', [g]):
        if p.geom_type == 'Polygon' and p.area > 60: polys.append(p); ks.append(k)
polys = shapely.simplify(np.array(polys), 2.5); ks = np.array(ks); ok = shapely.area(polys) > 40; polys, ks = shapely.make_valid(polys[ok]), ks[ok]
say(len(polys), 'polygons', int(shapely.get_num_coordinates(polys).sum()), 'corners', {KIND[k]: round(float(shapely.area(polys[ks == k]).sum()) / 2.59e6, 1) for k in whole}, 'square miles')

at = grid(); tree = STRtree(polys); cells = collections.defaultdict(list)
def split(x, z, s):
    b = box(x, z, x + s, z + s); hit = tree.query(b, 'intersects')
    if not len(hit): return
    if s > 50:
        u = np.linspace(0, 1, 5); U, V = map(np.ravel, np.meshgrid(u, u)); h = at(np.c_[x + U * s, z + V * s]); M = np.c_[U, V, np.ones(25)]
        if s > 800 or abs(h - M @ np.linalg.lstsq(M, h, rcond=None)[0]).max() > 1.5:
            for i in (0, 1):
                for j in (0, 1): split(x + i * s / 2, z + j * s / 2, s / 2)
            return
    for i in hit:
        g = polys[i] if b.contains(polys[i]) else shapely.intersection(polys[i], b)
        for p in getattr(g, 'geoms', [g]):
            if p.geom_type == 'Polygon' and p.area > 4: cells[int(np.round((x + s / 2) / 4000)) * 4000, int(np.round((z + s / 2) / 4000)) * 4000].append((ks[i], p))
x0, z0, x1, z1 = land.bounds
for x in np.arange(np.floor(x0 / 1600) * 1600, x1, 1600):
    for z in np.arange(np.floor(z0 / 1600) * 1600, z1, 1600): split(x, z, 1600)
say(sum(map(len, cells.values())), 'pieces')
head, V, I = [], [], []
for o, L in sorted(cells.items()):
    ids, v, ix = {}, [], []
    tris = shapely.constrained_delaunay_triangles(np.array([p for _, p in L]))
    for (k, _), t in zip(L, tris):
        for c in shapely.get_coordinates(shapely.get_parts(t)).reshape(-1, 4, 2)[:, :3]:
            q = [(round((a - o[0]) * 4), round((b - o[1]) * 4), int(k)) for a, b in c]
            if len(set(q)) < 3: continue
            for w in q: ids.setdefault(w, len(ids))
            ix += [ids[w] for w in q]
    v = np.array(list(ids)); y = at(v[:, :2] / 4 + o)
    if len(v) > 65535: raise SystemExit(f'square {o} has {len(v)} corners')
    head.append({'o': o, 'v': len(v), 'i': len(ix)}); V.append(np.c_[v[:, 0], np.rint(y * 10), v[:, 1], v[:, 2]]); I.append(np.array(ix, '<u2'))
V = np.vstack(V); assert abs(V).max() < 32768; h = json.dumps(head, separators=(',', ':')).encode(); h += b' ' * (-(4 + len(h)) % 2)
(ROOT / 'sys/flood_zones.bin').write_bytes(gzip.compress(struct.pack('<I', len(h)) + h + V.astype('<i2').tobytes() + np.concatenate(I).tobytes(), 9, mtime=0))
say(len(V), 'corners', sum(map(len, I)) // 3, 'triangles')

# ---- buildings
B = buildings(); P = shapely.points([(b[2], b[3]) for b in B]); a, b = tree.query(P, 'within'); at_zone = np.full(len(B), 9); np.minimum.at(at_zone, a, ks[b])
homes = collections.defaultdict(lambda: [[] for _ in KIND])
for (key, i, *_), k in zip(B, at_zone):
    if k < 9: homes[key][k].append(i)
json.dump(homes, open(ROOT / 'sys/flood_homes.json', 'w'), separators=(',', ':'))
town = cities(land); town['Unincorporated county'] = land.difference(unary_union(list(town.values()))); counts = []
for n, s in town.items():
    shapely.prepare(s); i = shapely.contains(s, P); c = [int((at_zone[i] == k).sum()) for k in range(5)]
    counts.append({'n': n, 'all': int(i.sum()), 'in': c, **({'p': middles()[n]} if n in middles() else {})})
    print('   ', n, int(i.sum()), c)
say('buildings', len(B), np.bincount(at_zone, minlength=10)[:5])

# ---- creeks, channels, rivers and levees
SKIP = ('Aqueduct', 'Contra Costa Canal', 'Delta-Mendota'); near = land.buffer(60); shapely.prepare(near); L, names = [], collections.defaultdict(list)
for f in json.load(open(RAW + '/flood/nhd.json')):
    p = f['attributes']; t = p['ftype']; n = p['gnis_name'] or ''
    if t not in (460, 336, 558) or any(s in n for s in SKIP) or p['fcode'] == 46007 and not n: continue  # unnamed gullies that only run after rain are left out
    for c in f['geometry']['paths']:
        g = LineString([(x - CX, CY - y) for x, y in c])
        if g.length > 5 and near.contains(g.interpolate(.5, normalized=True)): L.append((g, {460: 0, 336: 1, 558: 2}[t])); n and names[n].append(g)
say(len(L), 'pieces of water,', {k: round(sum(g.length for g, t in L if t == i) / 1609) for i, k in enumerate(['creek', 'channel or ditch', 'river'])}, 'miles')
end = lambda q: (round(q[0]), round(q[1])); into = collections.defaultdict(list); starts = set()
for i, (g, _) in enumerate(L): into[end(g.coords[-1])].append(i); starts.add(end(g.coords[0]))
far = {q: 0 for q in into if q not in starts}; todo = [(0, q) for q in far]; heapq.heapify(todo)  # metres of water still to run to the last point downstream
def run():
    while todo:
        d, q = heapq.heappop(todo)
        if d > far[q]: continue
        for i in into[q]:
            s, e = end(L[i][0].coords[0]), d + L[i][0].length
            if e < far.get(s, 1e12): far[s] = e; heapq.heappush(todo, (e, s))
run()
for g, _ in L:
    q = end(g.coords[-1])
    if q not in far: far[q] = 0; todo.append((0, q)); run()
EVERY = 5; lines = []
for g, k in L:
    v = -(far[end(g.coords[-1])] + g.length) / 50 % EVERY; n = max(1, int(g.length // 8000) + 1)
    lines.append((list(g.simplify(1.5).coords), v, v + g.length / 50, 2 if k != 1 else 1, k))
lev = 0
for f in json.load(open(RAW + '/flood/levees.json'))['features']:
    for c in f['geometry']['paths']:
        g = LineString([(x - CX, CY - y) for x, y in c]).intersection(near)
        for g in getattr(g, 'geoms', [g]):
            if g.length > 5: lines.append((list(g.simplify(2).coords), 0, 0, 2, 3)); lev += g.length
storm = [f for p in sorted(glob.glob(RAW + '/storm/p*.json')) for f in json.load(open(p))['features']]; assert len(storm) > 6000, 'storm drains missing'; sd = collections.Counter()
for f in storm:
    t = f['attributes']['PIPETYPE']
    if t == 'Creek' or not f.get('geometry'): continue  # open creeks are already drawn from the USGS lines
    for c in f['geometry']['paths']:
        g = LineString([(q[0] - CX, CY - q[1]) for q in c]) if len(c) > 1 else LineString()
        if g.length > 2 and near.contains(g.interpolate(.5, normalized=True)): lines.append((list(g.simplify(1).coords), 0, 0, 0, 4)); sd['buried creek' if t == 'Underground Creek' else 'drain'] += g.length
say('storm drains', {k: round(v / 1609, 1) for k, v in sd.items()}, 'miles')
print('   ', write_lines(ROOT / 'sys/flood_lines.bin', lines, ground()), 'line pieces, levees', round(lev / 1609), 'miles')
W = []
for n, gs in names.items():
    s = sum(g.length for g in gs)
    if s < 2500: continue
    g = shapely.line_merge(unary_union(gs)); g = max(getattr(g, 'geoms', [g]), key=lambda q: q.length); p = g.interpolate(.5, normalized=True); W.append([n, round(p.x), round(p.y), round(s / 1609.344, 1)])
dates = []
for f in json.load(open(PANELS))['features']:
    p = f['properties']; g = local(shape(f['geometry']))
    if not land.intersects(g): continue
    d = p.get('EFF_DATE'); d = time.strftime('%Y-%m-%d', time.gmtime(d / 1000)) if isinstance(d, (int, float)) else str(d or '')[:10]
    if d and d[:4] != '9999': dates.append([p.get('FIRM_PAN') or '', d, *[round(v) for v in g.bounds]])
json.dump({'cities': counts, 'water': sorted(W, key=lambda w: -w[3]), 'panels': dates}, open(ROOT / 'sys/flood.json', 'w'), separators=(',', ':'))
say(len(W), 'names', len(dates), 'panels', collections.Counter(d[1] for d in dates).most_common(5))
