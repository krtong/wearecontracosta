"""Makes coin/glyphs_lite.js, the opening seal's letters and stars for phones, from the full ones in coin/glyphs.js.
Each letter keeps its shape with about a tenth of the triangles; points on a sharp fold are doubled, so the ridge down each
stroke stays crisp. Needs numpy and fast-simplification. Run it again if glyphs.js changes."""
import base64, json, re
import numpy as np
import fast_simplification

TARGET, FOLD = 340, np.cos(np.radians(28))
src = open('coin/glyphs.js').read()
index = json.loads(re.search(r'IDX = (\[.*?\]);', src, re.S).group(1))
data = base64.b64decode(re.search(r'DATA = ["\'`]([^"\'`]+)', src).group(1))
out_index, out, at = [], b'', 0
for g in index:
    p = np.frombuffer(data, '<i2', g['nv'] * 3, at).reshape(-1, 3).astype(np.float32); at += g['nv'] * 6
    f = np.frombuffer(data, '<u2', g['ni'], at).reshape(-1, 3).astype(np.int32); at += g['ni'] * 2
    p, back = np.unique(p, axis=0, return_inverse=True); f = back.reshape(-1)[f]
    p, f = fast_simplification.simplify(p / 32767, f.astype(np.int32), target_count=min(TARGET, len(f)), agg=8); p = p * 32767
    a, b, c = p[f[:, 0]], p[f[:, 1]], p[f[:, 2]]
    n = np.cross(b - a, c - a); size = np.linalg.norm(n, axis=1); keep = size > 0; f, n = f[keep], n[keep] / size[keep, None]
    # one copy of a point for each group of its triangles that faces the same way
    pts, tri, groups = [], np.zeros_like(f), {}
    for t, (corner, normal) in enumerate(zip(f, n)):
        for k, v in enumerate(corner):
            for m, i in groups.setdefault(int(v), []):
                if m @ normal > FOLD: break
            else:
                i = len(pts); pts.append(p[v]); groups[int(v)].append((normal, i))
            tri[t, k] = i
    q = np.clip(np.round(pts), -32767, 32767).astype('<i2')
    out_index.append({'c': g['c'], 'cx': g['cx'], 's': g['s'], 'nv': len(q), 'ni': tri.size})
    out += q.tobytes() + tri.astype('<u2').tobytes()
    print(g['c'], g['ni'] // 3, '->', len(tri), len(q))
with open('coin/glyphs_lite.js', 'w') as o:
    o.write('// the lettering and star meshes of glyphs.js with fewer triangles, for phones (made by make_glyphs_lite.py)\n')
    o.write('export const IDX = ' + json.dumps(out_index) + ';\nexport const DATA = "' + base64.b64encode(out).decode() + '";\n')
