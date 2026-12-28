"""Data/wall.astc: the rock on the county block's sides, as the website draws it from afar (walls.js), stored ready for the graphics chip.
node tools/bake_wall.cjs DIR   draws it in 16 strips; then   python3 tools/make_wall.py DIR   (needs pillow, numpy, astc-encoder-py)
Layout: every size from 16384 x 1024 down to 1 x 1, one after another, ASTC 6x6 blocks. Colors are display (sRGB) values."""
import sys, json, os, numpy as np
from concurrent.futures import ThreadPoolExecutor
from PIL import Image
import astc_encoder as A
here = os.path.dirname(os.path.abspath(__file__)); d = sys.argv[1]
a = np.concatenate([np.asarray(Image.open(f'{d}/s{k}.png').convert('RGB')) for k in range(16)], 1).copy()
h = json.load(open(here + '/../../lite/ringz.json'))['h']; H, W, _ = a.shape
for x in range(W):  # above the ground there is no rock: carry the top rock up, so smaller sizes don't pick up the background
    i = int(x / W * len(h)); lo = min(h[max(0, i - 1):i + 2]); y = min(H - 1, int((1200 - lo) / 11200 * H) + 2); a[:y, x] = a[y, x]
im = Image.fromarray(a).convert('RGBA'); out = []; w, hh = W, H
cfg = A.ASTCConfig(A.ASTCProfile.LDR, 6, 6, 1, 60)
def enc(p):
    c = A.ASTCContext(cfg); i = A.ASTCImage(A.ASTCType.U8, p.width, p.height, 1, p.tobytes()); return c.compress(i, A.ASTCSwizzle.from_str('RGBA'))
while True:
    out.append(im.resize((w, hh), Image.BOX) if (w, hh) != (W, H) else im)
    if w == hh == 1: break
    w, hh = max(1, w // 2), max(1, hh // 2)
with ThreadPoolExecutor(4) as ex: data = list(ex.map(enc, out))
for p, b in zip(out, data): assert len(b) == ((p.width + 5) // 6) * ((p.height + 5) // 6) * 16, (p.size, len(b))
open(here + '/../Data/wall.astc', 'wb').write(b''.join(data)); print(len(out), 'sizes', sum(map(len, data)), 'bytes')
