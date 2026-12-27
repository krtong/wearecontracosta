#!/usr/bin/env python3
"""Makes sys/water_sanramon.bin: the EBMUD street mains that the City of San Ramon publishes, in the format sys3d.js lines() reads.

    pip install pillow shapely scipy numpy
    python3 make_water_mains.py             # then python3 make_sizes.py

Only the mains are taken, not valves, hydrants or house connections. The city doesn't publish which way the water runs, so the moving
light is a model: it runs outward along the pipes from the large mains (24 inches and up).
"""
import gzip, heapq, json, math, struct, urllib.parse, urllib.request, collections
import numpy as np
from PIL import Image
from scipy.spatial import cKDTree
from shapely import LineString
from make_water_places import CX, CY, buildings

URL = 'https://gis.sanramon.ca.gov/server/rest/services/Infrastructure/EBMUD_Potable_Water/MapServer/5/query?'
OUT, BIG, STEP, MAINS = 'sys/water_sanramon.bin', 24, 60, 3  # inches; metres between heights; colour group in water.js


def download():
    out = []
    while True:
        q = dict(where='1=1', outFields='NOMINALDIA', outSR=26910, geometryPrecision=2, orderByFields='OBJECTID', resultOffset=len(out), resultRecordCount=1000, f='json')
        d = json.load(urllib.request.urlopen(URL + urllib.parse.urlencode(q), timeout=60))
        if 'error' in d: raise SystemExit(d['error'])
        out += d['features']
        if not d['features'] or not d.get('exceededTransferLimit'): return out


def ground():
    """height at a point: the site's 60 m ground grid, corrected by the ground heights stored with the buildings nearby"""
    m = json.load(open('lite/meta.json')); a = np.asarray(Image.open('lite/height.png').convert('RGB')).astype(float)
    H = np.maximum(0, (a[:, :, 0] * 256 + a[:, :, 1]) / 50 - 60); hw, hh = (m['x1'] - m['x0']) / 2, (m['y1'] - m['y0']) / 2
    def grid(x, z):
        c, r = (x + hw) / m['grid'], (z + hh) / m['grid']; i, j = int(c), int(r); u, v = c - i, r - j
        return (H[j, i] * (1 - u) + H[j, i + 1] * u) * (1 - v) + (H[j + 1, i] * (1 - u) + H[j + 1, i + 1] * u) * v
    B = buildings(); B = B[(B[:, 0] > -5000) & (B[:, 0] < 12000) & (B[:, 1] > 8000)]
    off = np.array([b[2] - grid(b[0], b[1]) for b in B]); print('buildings against grid, metres:', np.percentile(off, [5, 50, 95]).round(1)); K = cKDTree(B[:, :2])
    def at(x, z):
        d, i = K.query([x, z], k=4); w = 1 / (d + 5); return grid(x, z) + float((off[i] * w).sum() / w.sum()) * max(0, 1 - d[0] / 150)
    return at


def main():
    at, pipes, links = ground(), [], collections.defaultdict(list)
    key = lambda p: (round(p[0] * 2), round(p[1] * 2))
    for f in download():
        dia = f['attributes']['NOMINALDIA'] or 0
        for path in f['geometry']['paths']:
            p = [(x - CX, CY - y) for x, y in path]; n = sum(map(math.dist, p, p[1:]))
            if n < .5: continue
            p = list(LineString(p).simplify(.4).coords)  # the city's curves have a point every metre or so
            i = len(pipes); pipes.append((p, dia, n)); links[key(p[0])].append(i); links[key(p[-1])].append(i)
    far, todo = {}, []  # metres along the pipes from the nearest large main
    for p, dia, n in pipes:
        if dia >= BIG:
            for e in (p[0], p[-1]): far[key(e)] = 0; todo.append((0, key(e)))
    def spread():
        while todo:
            d, k = heapq.heappop(todo)
            if d > far[k]: continue
            for i in links[k]:
                p, dia, n = pipes[i]; e = key(p[-1]) if key(p[0]) == k else key(p[0])
                if d + n < far.get(e, 1e9): far[e] = d + n; heapq.heappush(todo, (d + n, e))
    heapq.heapify(todo); spread(); loose = 0
    for p, dia, n in sorted(pipes, key=lambda q: -q[1]):  # pieces that don't join a large main start at their own widest pipe
        if key(p[0]) not in far: loose += 1; far[key(p[0])] = 0; todo.append((0, key(p[0]))); spread()
    tiles, miles = collections.defaultdict(list), 0
    for p, dia, n in pipes:
        a, b = far[key(p[0])], far[key(p[-1])]
        if a > b: p, a, b = p[::-1], b, a
        run, miles = 0, miles + n / 1609.34
        for q, r in zip(p, p[1:]):
            L = math.dist(q, r); k = max(1, math.ceil(L / STEP))
            for s in range(k):
                u, v = [(q[0] + (r[0] - q[0]) * t / k, q[1] + (r[1] - q[1]) * t / k) for t in (s, s + 1)]; va, vb = a + run + L * s / k, a + run + L * (s + 1) / k
                o = (round((u[0] + v[0]) / 8000) * 4000, round((u[1] + v[1]) / 8000) * 4000)
                tiles[o].append((u[0], at(*u), u[1], v[0], at(*v), v[1], va, vb, 4 if dia >= 16 else 3, MAINS))
            run += L
    head, rows = [], []
    for o, R in sorted(tiles.items()):
        y = round(np.mean([r[1] for r in R])); head.append({'o': [o[0], y, o[1]], 'n': len(R)})
        rows.append(np.array([[*(np.array(r[:6]) - [o[0], y, o[1]] * 2) * 2, *r[6:]] for r in R]))
    A = np.rint(np.vstack(rows)); assert abs(A).max() < 32768; h = json.dumps(head, separators=(',', ':')).encode()
    h += b' ' * (-(4 + len(h)) % 2)  # the rows must start on an even byte
    open(OUT, 'wb').write(gzip.compress(struct.pack('<I', len(h)) + h + A.astype('<i2').tobytes(), 9, mtime=0))
    print(len(pipes), 'pipes', round(miles), 'miles', len(A), 'pieces', loose, 'separate parts', 'longest run', round(A[:, 7].max()), 'm')


main()
