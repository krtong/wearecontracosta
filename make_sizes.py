#!/usr/bin/env python3
"""Build the loading progress and service worker manifests from site assets."""
import hashlib
import json
import os

ROOT = os.path.dirname(os.path.abspath(__file__))
EXT = ('.json', '.png', '.jpg', '.webp', '.avif', '.js', '.bin', '.gz')
out = {}
for d in ['', 'lite', 'tpk_naip', 'hist', 'bounds', 'lights', 'grown']:
    for f in sorted(os.listdir(os.path.join(ROOT, d) if d else ROOT)):
        p = os.path.join(d, f) if d else f
        if f.endswith(EXT) and os.path.isfile(os.path.join(ROOT, p)) and f not in ('sizes.json', 'hashes.json'):
            out[p] = os.path.getsize(os.path.join(ROOT, p))
json.dump(out, open(os.path.join(ROOT, 'sizes.json'), 'w'), separators=(',', ':'))
print(len(out), 'files', sum(out.values()) // 1e6, 'MB')

# Pages and manifests are network-first. Versioned tiles are cached by URL.
# The aerial manifest changes independently and needs a content fingerprint.
TILE = ('tpk_naip/', 'hist/')
hs = {}
for d, ds, fs in os.walk(ROOT):
    ds[:] = sorted(x for x in ds if not x.startswith('.'))
    for f in sorted(fs):
        p = os.path.relpath(os.path.join(d, f), ROOT).replace(os.sep, '/')
        if f.startswith('.') or p.endswith(('.html', '.py')):
            continue
        if p in ('sw.js', 'sizes.json', 'hashes.json', 'CNAME'):
            continue
        if p.startswith(TILE) and p != 'tpk_naip/manifest.json':
            continue
        with open(os.path.join(d, f), 'rb') as fh:
            hs[p] = hashlib.sha256(fh.read()).hexdigest()[:16]
json.dump(hs, open(os.path.join(ROOT, 'hashes.json'), 'w'), separators=(',', ':'))
print(len(hs), 'fingerprints in hashes.json')
