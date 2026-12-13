#!/usr/bin/env python3
"""Write sizes.json: the byte size of every file the loading screen may download, so its bar can show real progress
(index.html, Kevin 2026-12-11: the bar must represent what is actually being loaded). Run after changing any of these files;
a size that is out of date only makes the bar a little uneven (the page corrects it once the file has arrived)."""
import json, os
ROOT = os.path.dirname(os.path.abspath(__file__))
EXT = ('.json', '.png', '.jpg', '.webp', '.js', '.bin')
out = {}
for d in ['', 'lite', 'tpk_naip', 'hist', 'bounds', 'lights']:
    for f in sorted(os.listdir(os.path.join(ROOT, d) if d else ROOT)):
        p = os.path.join(d, f) if d else f
        if f.endswith(EXT) and os.path.isfile(os.path.join(ROOT, p)) and f != 'sizes.json':
            out[p] = os.path.getsize(os.path.join(ROOT, p))
json.dump(out, open(os.path.join(ROOT, 'sizes.json'), 'w'), separators=(',', ':'))
print(len(out), 'files', sum(out.values()) // 1e6, 'MB')
