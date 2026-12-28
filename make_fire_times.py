#!/usr/bin/env python3
"""Count more fire stations in the drive times of the Systems tab's fire map.

    python3 make_fire_times.py F94            # the ids are in sys/safety3d.json; needs numpy and scipy

Updates sys/fire_streets.bin (minutes on every street), sys/city/*.bin (minutes on every building) and the building counts in
sys/safety3d.json. Run make_sizes.py afterwards. It only adds stations: a time changes where a new station is nearer, and every
other number stays as it is. A station with an `area` (outlines in map metres, x and z) counts only on streets and buildings inside it.

Minutes are 0.65 + 1.7 for each mile of road from the nearest station. The script that made the first version of these files is lost,
so the road network is read back from fire_streets.bin. Two street ends are taken as joined when they are within 10 m and their
minutes agree, which keeps a bridge apart from the road under it.
"""
import gzip, json, re, struct, sys
from pathlib import Path
import numpy as np
from scipy.sparse import csr_matrix
from scipy.sparse.csgraph import connected_components, dijkstra
from scipy.spatial import cKDTree

SYS, START, PER_M = Path(__file__).parent / 'sys', .65, 1.7 / 1609.344


def pack(path, data):
    path.write_bytes(gzip.compress(data, 9, mtime=0))


def graph(a, b, w, n):
    lo, hi = np.minimum(a, b), np.maximum(a, b)
    o = np.lexsort((w, hi, lo)); lo, hi, w = lo[o], hi[o], w[o]
    k = np.r_[True, (lo[1:] != lo[:-1]) | (hi[1:] != hi[:-1])]  # the shortest of parallel edges
    return csr_matrix((np.maximum(w[k], 1e-9), (lo[k], hi[k])), shape=(n, n))


def inside(pts, rings):
    x, z = pts.T; r = np.zeros(len(pts), bool)
    for ring in rings:
        c = np.array(ring, float)
        for (x0, z0), (x1, z1) in zip(c, np.roll(c, -1, 0)):
            if z0 != z1: r ^= ((z0 > z) != (z1 > z)) & (x < (x1 - x0) * (z - z0) / (z1 - z0) + x0)
    return r


def main(ids):
    info = json.loads((SYS / 'safety3d.json').read_text()); fire = info['fire']; by = {f['id']: f for f in fire}
    for i in ids:
        if i not in by or by[i].get('grp') is not None: sys.exit(f'{i} is not a station that still has to be counted')
    raw = gzip.decompress((SYS / 'fire_streets.bin').read_bytes()); h = 4 + struct.unpack('<I', raw[:4])[0]
    head = json.loads(raw[4:h]); rows = np.frombuffer(raw[h:], '<i2').reshape(-1, 10).copy(); N = len(rows)
    off = np.repeat([p['o'] for p in head], [p['n'] for p in head], axis=0)
    A, B = rows[:, :3] * .5 + off, rows[:, 3:6] * .5 + off; val = rows[:, 6:8] / 100
    length = np.hypot(*(A - B)[:, [0, 2]].T)

    # street ends become nodes, joined where place and minutes agree
    node, inv = np.unique(np.c_[np.round(np.r_[A, B] * 2), rows[:, 6:8].T.ravel()].astype(int), axis=0, return_inverse=True)
    inv = inv.ravel(); a, b = inv[:N], inv[N:]; n = len(node); xz = node[:, [0, 2]] / 2; old = node[:, 3] / 100; tree = cKDTree(xz)
    p, q = tree.query_pairs(10, output_type='ndarray').T; d = np.hypot(*(xz[p] - xz[q]).T) * PER_M
    k = (np.abs(old[p] - old[q]) <= d + .035) & (np.abs(node[p, 1] - node[q, 1]) < 8)
    ea, eb, ew = np.r_[a, p[k]], np.r_[b, q[k]], np.r_[length * PER_M, d[k]]
    # a road that leaves the county and comes back is cut by the map's edge: bridge gaps up to 700 m, at no less than the time between the ends
    count, lab = connected_components(graph(ea, eb, ew, n), False); size = np.bincount(lab); la, lb, lw = [], [], []
    for s in {lab[tree.query(np.array(by[i]['at'])[[0, 2]])[1]] for i in ids} - {size.argmax()}:
        m = np.where(lab == s)[0]; near = np.unique(np.concatenate(tree.query_ball_point(xz[m], 700)).astype(int)); near = near[(lab[near] != s) & (size[lab[near]] >= 20)]
        for c in np.unique(lab[near]):
            t = near[lab[near] == c]; cost = np.maximum(np.hypot(*(xz[m][:, None] - xz[t][None]).transpose(2, 0, 1)) * PER_M, np.abs(old[m][:, None] - old[t][None]))
            i, j = np.unravel_index(cost.argmin(), cost.shape); la.append(m[i]); lb.append(t[j]); lw.append(cost[i, j])
    G = graph(np.r_[ea, la].astype(int), np.r_[eb, lb].astype(int), np.r_[ew, lw], n)

    # minutes from each new station, starting on the street nearest to it
    best, who = old.copy(), np.full(n, -1); D = (B - A)[:, [0, 2]]
    for i in ids:
        s = np.array(by[i]['at'])[[0, 2]]; t = np.clip(((s - A[:, [0, 2]]) * D).sum(1) / np.maximum((D ** 2).sum(1), 1e-9), 0, 1)
        j = np.hypot(*(A[:, [0, 2]] + D * t[:, None] - s).T).argmin(); T = np.full(n, np.inf)
        for e, w in ((a[j], t[j] * length[j]), (b[j], (1 - t[j]) * length[j])): T = np.minimum(T, START + w * PER_M + dijkstra(G, False, e))
        k = (T < best - .02) & (inside(xz, by[i]['area']) if 'area' in by[i] else True); best[k] = T[k]; who[k] = max((f.get('grp') if f.get('grp') is not None else -1) for f in fire) + 1; by[i]['grp'] = int(who[k][0])

    grp = np.zeros(n, int); grp[inv] = np.tile(rows[:, 9], 2); was = grp.copy(); grp[who >= 0] = who[who >= 0]
    gain = (old - best)[np.stack([a, b])]; lead = np.where(gain[0] >= gain[1], a, b); changed = gain.max(0) > 0
    rows[changed, 6] = np.round(best[a] * 100)[changed]; rows[changed, 7] = np.round(best[b] * 100)[changed]; rows[changed, 9] = grp[lead][changed]
    pack(SYS / 'fire_streets.bin', raw[:h] + rows.tobytes())

    # each building follows the street nearest to it
    moved = 0; total = np.zeros((2, grp.max() + 1), int); touched = set()
    for key in json.loads((SYS / 'city' / 'index.json').read_text()):
        f = SYS / 'city' / f'{key}.bin'; R = np.frombuffer(gzip.decompress(f.read_bytes()), '<i2').copy(); L = R.tolist(); X, Z = map(int, key.split('_')); at, mid, p = [], [], 0
        while p < len(L):
            c = L[p]; at.append(p); mid.append(((X + .5) * 1000 + sum(L[p + 6:p + 6 + 2 * c:2]) / c * .05, (Z + .5) * 1000 + sum(L[p + 7:p + 6 + 2 * c:2]) / c * .05)); p += 6 + 2 * c
        if not at: continue
        at = np.array(at) + 3; mid = np.array(mid); i = tree.query(mid)[1]; real = R[at] >= 0; won = who[i] >= 0
        for f_ in by.values():  # a building outside a station's area keeps its old time, even beside a street inside it
            if 'area' in f_ and f_.get('grp') is not None: won &= (who[i] != f_['grp']) | inside(mid, f_['area'])
        np.add.at(total[0], was[i[real]], 1); np.add.at(total[1], np.where(won, grp[i], was[i])[real], 1)
        new = np.round(best[i] * 10 + np.maximum(R[at] - old[i] * 10, 0)).astype(int); k = real & won & (new < R[at])  # the street's new time, plus what the building was beyond it
        moved += int((real & won).sum())
        if k.any(): R[at[k]] = new[k]; pack(f, R.tobytes()); touched.add(key)

    for f in fire:
        if f.get('grp') is None: continue
        c = int(total[1, f['grp']]); had = re.search(r'([\d,]+) buildings', f['s'])
        if had and total[0, f['grp']] == c: c = int(had[1].replace(',', ''))  # nothing moved: keep the published count
        c = round(c, -2) if c >= 100 else c
        s = re.sub(r' ?The nearest (staffed )?station for [\d,]+ buildings\.', '', f['s']); f['s'] = f'{s} The nearest station for {c:,} buildings.'.strip()
    (SYS / 'safety3d.json').write_text(json.dumps(info, ensure_ascii=False, separators=(',', ':')))
    print(f'{changed.sum()} street pieces ({length[changed].sum() / 1609.344:.0f} miles) and {moved} buildings are now nearer to', ', '.join(ids), f'- {len(touched)} building squares rewritten')


if __name__ == '__main__':
    if len(sys.argv) < 2: sys.exit(__doc__)
    main(sys.argv[1:])
