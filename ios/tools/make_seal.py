"""Data/seal.bin: one face of the opening seal, from the website's own coin (coin/core.js, coin/glyphs.js), with fewer triangles.
The app draws it twice, the second time turned round. python3 tools/make_seal.py   (needs numpy, fast-simplification)
Layout: uint32 vertices, uint32 indices; then per vertex float32 x y z, int8 nx ny nz 0, uint8 material 0 0 0; then uint32 indices.
Materials: 0 the gold field and its lips, 1 letters and stars, 2 beads and ropes, 3 the edge."""
import re, base64, json, struct, os, math, numpy as np, fast_simplification as fs
here = os.path.dirname(os.path.abspath(__file__)); t = open(here + '/../../coin/glyphs.js').read()
IDX = json.JSONDecoder().raw_decode(t[t.index('IDX = ') + 6:])[0]
b = base64.b64decode(re.search(r"DATA\s*=\s*['\"`]([A-Za-z0-9+/=]+)", t).group(1))
T, AR, QI = .11, .022, .766
G = {}; at = 0
def normals(P, F):
    n = np.zeros_like(P); c = np.cross(P[F[:, 1]] - P[F[:, 0]], P[F[:, 2]] - P[F[:, 0]])
    for k in range(3): np.add.at(n, F[:, k], c)
    return n / np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-12)
for g in IDX:
    p = np.frombuffer(b, '<i2', g['nv'] * 3, at).reshape(-1, 3) / 32767 * g['s']; at += g['nv'] * 6
    f = np.frombuffer(b, '<u2', g['ni'], at).reshape(-1, 3).astype(np.int64); at += g['ni'] * 2
    p, f = fs.simplify(p.astype(np.float32), f.astype(np.int32), target_reduction=.75); G[g['c']] = (p.astype(np.float64), f.astype(np.int64), g['cx'])
V, N, M, I = [], [], [], []; nv = 0
def add(p, n, f, m):
    global nv
    V.append(p); N.append(n); M.append(np.full(len(p), m)); I.append(f + nv); nv += len(p)
TOP = [['T', 130.65], ['H', 123.75], ['E', 116.73], ['S', 97.17], ['E', 92.16], ['A', 85.84], ['L', 79.73], ['O', 58.87], ['F', 52.05]]
BOT = [['C', -177.23], ['O', -170.45], ['N', -164.02], ['T', -157.62], ['R', -151.31], ['A', -144.23], ['C', -132.63], ['O', -125.52], ['S', -119.1], ['T', -113.67], ['A', -108.19],
       ['C', -97.83], ['O', -90.6], ['U', -84.31], ['N', -76.67], ['T', -70.1], ['Y', -63.91], ['C', -53], ['A', -46.11], ['L', -41.2], ['I', -36.38], ['F', -31.96], ['O', -25.94], ['R', -19.81], ['N', -12.71], ['I', -7.38], ['A', -2.13]]
STARS = [145.14, 157.79, 170.72, 38.25, 24.6, 11.2]
def put(ch, deg, rb, cap, flip):
    p, f, cx = G[ch]; a = math.radians(deg); ph = a + (math.pi / 2 if flip else -math.pi / 2); c, s = math.cos(ph), math.sin(ph)
    lx, ly = (p[:, 0] - cx) * cap, p[:, 1] * cap
    q = np.stack([rb * math.cos(a) + lx * c - ly * s, rb * math.sin(a) + lx * s + ly * c, T / 2 + p[:, 2] * cap], 1); add(q, normals(q, f), f, 1)
for c, d in TOP: put(c, d, .848, .086, False)
for c, d in BOT: put(c, d, .934, .086, True)
for d in STARS: put('*', d, .855, .066, False)
letters = sum(map(len, I))
def grid(nr, nc, flip=False):
    r, c = np.meshgrid(np.arange(nr - 1), np.arange(nc), indexing='ij'); a = r * nc + c; b_ = r * nc + (c + 1) % nc; e, d = a + nc, b_ + nc
    f = np.stack([a, d, b_, a, e, d], -1).reshape(-1, 3); return f[:, ::-1] if flip else f
def ball(nr, nc):  # upper half only: the lower half is inside the gold
    ph = np.linspace(0, math.pi / 2, nr); th = np.arange(nc) / nc * 2 * math.pi
    return np.stack([np.outer(np.sin(ph), np.cos(th)), np.outer(np.sin(ph), np.sin(th)), np.outer(np.cos(ph), np.ones(nc))], -1).reshape(-1, 3), grid(nr, nc, True)
def balls(r, n, z, scale, turn, nr, nc):
    p, f = ball(nr, nc)
    for i in range(n):
        a = i / n * 2 * math.pi; w = a + turn; R = np.array([[math.cos(w), -math.sin(w), 0], [math.sin(w), math.cos(w), 0], [0, 0, 1]])
        q = p * scale @ R.T + [r * math.cos(a), r * math.sin(a), z]; m = p / scale; m = m / np.linalg.norm(m, axis=1, keepdims=True) @ R.T; add(q, m, f, 2)
balls(.826, 220, T / 2, np.array([.0065] * 3), 0, 4, 10)
for r, n in ((.806, 560), (.956, 660)): balls(r, n, T / 2 + .0012, np.array([.0062, .0026, .0034]), math.pi / 2 + .85, 4, 8)
def prof(q):
    o = 0
    x = (q - .785) / .019; o += AR * math.sqrt(1 - x * x) if abs(x) < 1 else 0
    x = (q - .979) / .021; return o + ((AR * 1.25 * math.sqrt(1 - x * x) if abs(x) < 1 else 0) if x < 0 else AR * 1.25 * math.sqrt(max(0, 1 - .6 * x * x)))
SEG = 256; lip = lambda c, w: [c - w * math.cos(k / 14 * math.pi) for k in range(15)]
rows = sorted(set([round(x, 6) for x in [QI] + lip(.785, .019) + [.85, .9] + [x for x in lip(.979, .021)] if QI <= x <= 1]))
th = np.arange(SEG) / SEG * 2 * math.pi; P, Q = [], []
for q in rows:
    e = 4e-4; s = (prof(min(1, q + e)) - prof(max(QI, q - e))) / (min(1, q + e) - max(QI, q - e)); L = math.hypot(s, 1)
    P.append(np.stack([q * np.cos(th), q * np.sin(th), np.full(SEG, T / 2 + prof(q))], 1)); Q.append(np.stack([-s / L * np.cos(th), -s / L * np.sin(th), np.full(SEG, 1 / L)], 1))
add(np.concatenate(P), np.concatenate(Q), grid(len(rows), SEG, True), 0)
top = T / 2 + prof(1); e = np.stack([np.cos(th), np.sin(th), np.zeros(SEG)], 1)
add(np.concatenate([e + [0, 0, top], e]), np.concatenate([e, e]), grid(2, SEG, True), 3)  # half the edge: the other face brings the other half
V, N, M, I = np.concatenate(V), np.concatenate(N), np.concatenate(M), np.concatenate(I)
# every triangle faces the way its normals do
fn = np.cross(V[I[:, 1]] - V[I[:, 0]], V[I[:, 2]] - V[I[:, 0]]); bad = (fn * N[I].sum(1)).sum(1) < 0; print('turned round', bad.sum(), 'of', len(I)); I[bad] = I[bad][:, ::-1]
v = np.zeros(len(V), dtype=[('p', '<f4', 3), ('n', 'i1', 4), ('m', 'u1', 4)]); v['p'] = V; v['n'][:, :3] = np.round(N * 127); v['m'][:, 0] = M
open(here + '/../Data/seal.bin', 'wb').write(struct.pack('<II', len(V), I.size) + v.tobytes() + I.astype('<u4').tobytes())
print(len(V), 'vertices', len(I), 'triangles, of them letters', letters, os.path.getsize(here + '/../Data/seal.bin'), 'bytes')
