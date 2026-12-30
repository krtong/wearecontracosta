"""Shared by the make_*.py scripts for the Systems tab: map coordinates, ground heights, city outlines and the line file sys3d.js reads."""
import collections, glob, gzip, json, math, struct
from pathlib import Path
import numpy as np
from PIL import Image
from scipy.spatial import cKDTree
from shapely import unary_union
from shapely.geometry import Polygon

ROOT = Path(__file__).parent
CX, CY = 589000, 4196500  # the map's middle, UTM zone 10


def rings_to_shape(rings):
    """even-odd rings to one valid shape"""
    out = Polygon()
    for r in rings:
        if len(r) > 3: out = out.symmetric_difference(Polygon(r).buffer(0))
    return out


def esri(f, x=lambda p: (p[0] - CX, CY - p[1])):
    return rings_to_shape([[x(p) for p in r] for r in f['geometry']['rings']])


def cities(land=None):
    """today's limits of each city: { name: shape }, cut at the shore when `land` is given"""
    out = {}
    for p in json.loads((ROOT / 'bounds/places.json').read_text())['places']:
        if p['k'] != 'city': continue
        s = unary_union([rings_to_shape([list(zip(r[::2], r[1::2])) for r in poly]) for poly in p['v'][-1]['r']])
        out[p['n']] = s.intersection(land) if land is not None else s
    return out


def middles():
    """where bounds.js puts each city's name: a dot there makes the name step aside"""
    return {p['n']: [round(v) for v in p['c']] for p in json.loads((ROOT / 'bounds/places.json').read_text())['places'] if p.get('c')}


def buildings():
    """every building in sys/city: (square, place in the square, x, z, ground height)"""
    out = []
    for f in sorted(glob.glob(str(ROOT / 'sys/city/*_*.bin'))):
        k = Path(f).stem; sx, sz = map(int, k.split('_')); R = np.frombuffer(gzip.decompress(open(f, 'rb').read()), '<i2'); p = i = 0
        while p < len(R):  # a row = corners, height, floors, minutes, police, water, then the corners
            n = int(R[p]); q = R[p + 6:p + 6 + n * 2].reshape(-1, 2) * .05
            out.append((k, i, (sx + .5) * 1000 + q[:, 0].mean(), (sz + .5) * 1000 + q[:, 1].mean(), float(R[p + 1]) * .1)); p += 6 + n * 2; i += 1
    return out


def grid():
    m = json.loads((ROOT / 'lite/meta.json').read_text()); a = np.asarray(Image.open(ROOT / 'lite/height.png').convert('RGB')).astype(float)
    H = np.maximum(0, (a[:, :, 0] * 256 + a[:, :, 1]) / 50 - 60); hw, hh = (m['x1'] - m['x0']) / 2, (m['y1'] - m['y0']) / 2
    def at(P):
        P = np.asarray(P, float); c, r = (P[:, 0] + hw) / m['grid'], (P[:, 1] + hh) / m['grid']
        i, j = np.clip(c.astype(int), 0, H.shape[1] - 2), np.clip(r.astype(int), 0, H.shape[0] - 2); u, v = c - i, r - j
        return (H[j, i] * (1 - u) + H[j, i + 1] * u) * (1 - v) + (H[j + 1, i] * (1 - u) + H[j + 1, i + 1] * u) * v
    return at


def ground():
    """heights at points: the site's 60 m grid, corrected near the streets of the fire map, whose heights came from a finer model"""
    at = grid(); raw = gzip.decompress((ROOT / 'sys/fire_streets.bin').read_bytes()); h = 4 + struct.unpack('<I', raw[:4])[0]
    head = json.loads(raw[4:h]); R = np.frombuffer(raw[h:], '<i2').reshape(-1, 10); off = np.repeat([p['o'] for p in head], [p['n'] for p in head], axis=0)
    A = np.vstack([R[:, :3] * .5 + off, R[:, 3:6] * .5 + off]); d = A[:, 1] - at(A[:, [0, 2]]); K = cKDTree(A[:, [0, 2]])
    def fine(P):
        P = np.asarray(P, float); D, I = K.query(P, k=4); w = 1 / (D + 5)
        return at(P) + (d[I] * w).sum(1) / w.sum(1) * np.clip(1 - D[:, 0] / 150, 0, 1)
    return fine


def write_lines(path, lines, at, step=60):
    """lines: [(points, value at the start, value at the end, class, group)]; the value rises along the line in the way the light runs"""
    a, b, meta = [], [], []
    for p, v0, v1, c, g in lines:
        run, L = 0, sum(map(math.dist, p, p[1:])) or 1
        for q, r in zip(p, p[1:]):
            l = math.dist(q, r); k = max(1, math.ceil(l / step))
            for s in range(k):
                u, v = [(q[0] + (r[0] - q[0]) * t / k, q[1] + (r[1] - q[1]) * t / k) for t in (s, s + 1)]
                a.append(u); b.append(v); meta.append((v0 + (v1 - v0) * (run + l * s / k) / L, v0 + (v1 - v0) * (run + l * (s + 1) / k) / L, c, g))
            run += l
    a, b, meta = map(np.array, (a, b, meta)); ya, yb = at(a), at(b); O = np.round((a + b) / 8000).astype(int) * 4000
    head, rows = [], []
    for o in np.unique(O, axis=0):
        i = np.flatnonzero((O == o).all(1)); y = round(float(ya[i].mean())); head.append({'o': [int(o[0]), y, int(o[1])], 'n': len(i)})
        rows.append(np.c_[(a[i, 0] - o[0]) * 2, (ya[i] - y) * 2, (a[i, 1] - o[1]) * 2, (b[i, 0] - o[0]) * 2, (yb[i] - y) * 2, (b[i, 1] - o[1]) * 2, meta[i, 0] * 100, meta[i, 1] * 100, meta[i, 2:]])
    A = np.rint(np.vstack(rows)); assert abs(A).max() < 32768, abs(A).max(0)
    h = json.dumps(head, separators=(',', ':')).encode(); h += b' ' * (-(4 + len(h)) % 2)  # the rows must start on an even byte
    Path(path).write_bytes(gzip.compress(struct.pack('<I', len(h)) + h + A.astype('<i2').tobytes(), 9, mtime=0)); return len(A)
