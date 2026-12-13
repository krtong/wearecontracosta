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

# hashes.json: a short fingerprint of the contents of every site file that sw.js keeps on the visitor's device between visits.
# GitHub Pages gives every file a new version tag on each update, even unchanged ones, so the browser's own cache downloaded
# everything again after each update (21 updates in one day, 2026-12-13). sw.js compares these fingerprints instead: a repeat
# visit downloads only the files whose contents changed. Written by the deploy workflow (.github/workflows/pages.yml) at every
# deploy, so it always matches what is online; it is not kept in the repository (a stale copy would only make sw.js skip files).
# Left out: pages (always fetched fresh), sw.js, sizes.json/hashes.json themselves, and the map pieces sw.js already keeps by link
# (the photo map's manifest.json is listed: it is kept by contents like the rest).
import hashlib
TILE = ('tpk_naip/', 'hist/')
hs = {}
for d, ds, fs in os.walk(ROOT):
    ds[:] = sorted(x for x in ds if not x.startswith('.'))
    for f in sorted(fs):
        p = os.path.relpath(os.path.join(d, f), ROOT).replace(os.sep, '/')
        if f.startswith('.') or p.endswith('.html') or p in ('sw.js', 'sizes.json', 'hashes.json', 'CNAME', 'make_sizes.py') or (p.startswith(TILE) and p != 'tpk_naip/manifest.json'):
            continue
        with open(os.path.join(d, f), 'rb') as fh:
            hs[p] = hashlib.sha256(fh.read()).hexdigest()[:16]
json.dump(hs, open(os.path.join(ROOT, 'hashes.json'), 'w'), separators=(',', ':'))
print(len(hs), 'fingerprints in hashes.json')
