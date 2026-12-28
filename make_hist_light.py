"""Writes hist_light.jpg: how much light each 20 m of ground gets on the old maps (History), from the ground's shape alone.

Light and formula are the ones in tiles.js (HSUN, HSUNC, HSKYC): a sun 51 degrees high from 232 degrees (2 pm in mid April)
plus skylight, which hills and gully walls partly hide. Level open ground is 1.0. Gray value = light / 1.5 x 255.
Ground: the 20 m heights of today's map (tpk_naip/h_3_*_6.webp). Needs numpy and Pillow. Run: python3 make_hist_light.py
"""
import glob, json, os, re
import numpy as np
from PIL import Image

ROOT = os.path.dirname(os.path.abspath(__file__))
SUN = np.array([-0.4959, 0.3874, 0.7771])  # east, south, up
SUN_SHARE, SKY_SHARE = 0.798, 0.202  # of the light on level ground (the green values in tiles.js)
STEP, N = 20.0, 4096

man = json.load(open(f'{ROOT}/tpk_naip/manifest.json'))
meta = json.load(open(f'{ROOT}/lite/meta.json'))
h = np.full((N + 1, N + 1), np.nan, np.float32)
for f in glob.glob(f'{ROOT}/tpk_naip/h_3_*_6.webp'):
    X, Y = map(int, re.search(r'h_3_(\d+)_(\d+)_6', f).groups())
    im = np.asarray(Image.open(f).convert('RGB')).astype(np.float32)
    for j in range(8):
        for i in range(8):
            x, y = X * 8 + i, Y * 8 + j
            if f'6/{x}/{y}' in man['tiles']:
                t = im[j * 65:j * 65 + 65, i * 65:i * 65 + 65]
                h[y * 64:y * 64 + 65, x * 64:x * 64 + 65] = (t[..., 0] * 256 + t[..., 1]) / 50 - 60
rows = int(round((meta['y1'] - meta['y0']) / STEP))
cols = int(round((meta['x1'] - meta['x0']) / STEP))
h = h[:rows + 1, :cols + 1]
h = np.where(np.isnan(h), 0, h)  # outside the county: never drawn

gy, gx = np.gradient(h, STEP)
up = 1 / np.sqrt(1 + gx**2 + gy**2)
sun = np.maximum(0, (-gx * SUN[0] - gy * SUN[1] + SUN[2]) * up) / SUN[2]
# a sun this high throws no shadow across the ground at 20 m: that takes a slope over 51 degrees
# share of the sky left open: the horizon in 16 directions, out to 640 m
sky = np.zeros_like(h)
for a in np.arange(16) * np.pi / 8:
    t = np.zeros_like(h)
    for d in (1, 2, 3, 5, 8, 12, 20, 32):
        dc, dr = int(round(np.cos(a) * d)), int(round(np.sin(a) * d))
        p = np.pad(h, 32, mode='edge')[32 + dr:32 + dr + h.shape[0], 32 + dc:32 + dc + h.shape[1]]
        t = np.maximum(t, (p - h) / (np.hypot(dc, dr) * STEP))
    sky += 1 / (1 + t**2) / 16
light = SUN_SHARE * sun + SKY_SHARE * sky
light = (light[:-1, :-1] + light[1:, :-1] + light[:-1, 1:] + light[1:, 1:]) / 4  # to the middle of each cell
Image.fromarray(np.clip(light / 1.5 * 255 + .5, 0, 255).astype(np.uint8)).save(f'{ROOT}/hist_light.jpg', quality=88)
print(light.shape, np.percentile(light, [0, 1, 10, 50, 90, 99, 100]).round(3), os.path.getsize(f'{ROOT}/hist_light.jpg'))
