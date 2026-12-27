#!/usr/bin/env python3
"""Adds the county's water tanks and a card for each water supplier to sys/water3d.json. Safe to run again: it replaces its own entries.

    pip install pillow pyarrow shapely pyproj scipy numpy
    python3 make_water_places.py            # then python3 make_sizes.py

Tanks and covered reservoirs come from Overture Maps (mostly OpenStreetMap). A tank is kept when it is tagged as holding water, is at
least 100 square metres, and the site's own building files (sys/city) put a public supplier's customers or water works around it.
Supplier figures are typed in below with the page each one came from.
"""
import collections, glob, gzip, json, math, re, urllib.request
import numpy as np, pyarrow.dataset as ds, pyarrow.fs as fs, shapely
from PIL import Image
from pyproj import Transformer
from scipy.spatial import cKDTree

CX, CY = 589000, 4196500  # middle of the map, UTM zone 10 (lite/meta.json)
FILE = 'sys/water3d.json'
NAMES = {1: 'Diablo Water District', 2: 'Brentwood', 3: 'Antioch', 4: 'Discovery Bay', 8: 'EBMUD', 9: 'Contra Costa Water District', 10: 'Martinez',
         11: 'Pittsburg', 12: 'Golden State Water', 13: 'Dublin San Ramon Services District'}
NO_MAP = 'We found no public map of its street pipes, so they aren’t drawn.'
SUPPLIERS = {
    8: ('EBMUD', '4,200 miles of pipe, 170 reservoirs and tanks, 133 pumping plants', 'Counts cover its whole area, including Oakland and Berkeley. Sierra snowmelt from the Mokelumne River supplies most of it. The green lines around San Ramon are its street mains, published by that city. We found no public map of the rest.',
        'https://www.ebmud.com/download_file/force/58536/735', 'EBMUD 2025 water plan'),
    9: ('CCWD', '778 miles of pipe, 40 reservoirs and tanks, 31 pump stations', 'Contra Costa Water District pumps from the Delta. It serves Concord, Clayton, Clyde, Pacheco, Port Costa and parts of Martinez, Pleasant Hill and Walnut Creek, and sells water to other suppliers. ' + NO_MAP,
        'https://contracostasda.specialdistrict.org/contra-costa-water-district', 'Contra Costa Special Districts Association'),
    3: ('Antioch', '339 miles of mains, 31,274 connections', 'Uses its own river intake and canal water. ' + NO_MAP, 'https://www.antiochca.gov/584/Water-Distribution', 'City of Antioch'),
    11: ('Pittsburg', 'Over 256 miles of pipe, 8 reservoirs, 7 pump stations', NO_MAP, 'https://www.pittsburgca.gov/services/pittsburg-water/distribution-system', 'City of Pittsburg'),
    10: ('Martinez', 'About 100 miles of mains, 11 reservoirs, 6 pump stations in 2008', 'Treats canal water in its own plant. ' + NO_MAP,
         'https://www.contracostalafco.org/municipal_service_reviews/central_county_water_wastewater/3.0%20Martinez%20Water%20Wastewater%20Final.pdf', 'Contra Costa LAFCO, 2008'),
    2: ('Brentwood', '6 tanks holding 18.8 million gallons, 5 wells, 6 booster stations', 'Over 21,000 connections. ' + NO_MAP, 'https://www.brentwoodca.gov/home/showpublisheddocument/12485', 'City of Brentwood, 2025'),
    1: ('Diablo Water District', 'More than 175 miles of mains', 'Serves Oakley and nearby communities. The green lines are its street mains.', 'https://www.diablowater.gov/water-distribution-system', 'Diablo Water District'),
    4: ('Discovery Bay', '5 wells and 2 treatment plants', 'The town runs on groundwater. The green lines are its street mains.', 'https://todb.ca.gov/files/687ad0064/FINAL+2025+CCR.pdf', 'Town of Discovery Bay, 2025'),
    12: ('Golden State Water', '5,138 connections and about 24,000 people', 'A private company serving Bay Point. In 2025 about nine-tenths of its water was bought from CCWD and the rest was groundwater. ' + NO_MAP,
         'https://www.gswater.com/sites/main/files/file-attachments/2025_uwmp_baypoint_2026-06-01.pdf', 'Golden State Water 2025 water plan'),
    13: ('Dublin San Ramon', 'Serves Dougherty Valley', 'The Dublin San Ramon Services District brings water from Zone 7 in Alameda County. ' + NO_MAP,
         'https://contracostasda.specialdistrict.org/dublin-san-ramon-services-district', 'Contra Costa Special Districts Association'),
}


def buildings():
    """middle x, middle z, ground height and supplier number of every building in sys/city"""
    out = []
    for f in glob.glob('sys/city/*_*.bin'):
        X, Z = map(int, re.search(r'(-?\d+)_(-?\d+)\.bin', f).groups())
        r = np.frombuffer(gzip.open(f).read(), '<i2').tolist(); p = 0
        while p < len(r):
            n = r[p]; pts = r[p + 6:p + 6 + n * 2]
            out.append(((X + .5) * 1000 + sum(pts[::2]) / n * .05, (Z + .5) * 1000 + sum(pts[1::2]) / n * .05, r[p + 1] * .1, r[p + 5])); p += 6 + n * 2
    return np.array(out)


def overture():
    xml = urllib.request.urlopen('https://overturemaps-us-west-2.s3.amazonaws.com/?list-type=2&prefix=release/&delimiter=/').read().decode()
    rel = sorted(re.findall(r'<Prefix>(release/[^<]+)</Prefix>', xml))[-1]; print(rel)
    s3, F = fs.S3FileSystem(anonymous=True, region='us-west-2'), ds.field
    def read(kind, cols, more=None):
        q = (F('bbox', 'xmin') > -122.6) & (F('bbox', 'xmax') < -121.4) & (F('bbox', 'ymin') > 37.6) & (F('bbox', 'ymax') < 38.2)
        return ds.dataset('overturemaps-us-west-2/' + rel + kind, filesystem=s3).to_table(columns=cols, filter=q if more is None else q & more).to_pylist()
    county = [r for r in read('theme=divisions/type=division_area/', ['subtype', 'names', 'geometry'], F('subtype') == 'county') if r['names']['primary'].startswith('Contra Costa')]
    return county[0]['geometry'], read('theme=base/type=infrastructure/', ['id', 'class', 'names', 'source_tags', 'geometry'], F('class').isin(['storage_tank', 'reservoir_covered', 'water_tower']))


def terrain(x, z):
    """ground height from the site's own 60 m grid, stored as terrain.js describes"""
    m = json.load(open('lite/meta.json')); im = Image.open('lite/height.png').convert('RGB')
    r, g, _ = im.getpixel((round((x + (m['x1'] - m['x0']) / 2) / m['grid']), round((z + (m['y1'] - m['y0']) / 2) / m['grid']))); return max(0, (r * 256 + g) / 50 - 60)


def main():
    places = [p for p in json.load(open(FILE)) if p['k'] not in ('store', 'sup')]
    B = buildings(); near = cKDTree(B[:, :2]); tr = Transformer.from_crs(4326, 26910, always_xy=True)
    flat = lambda g: shapely.transform(shapely.from_wkb(g), lambda a: np.column_stack(tr.transform(a[:, 0], a[:, 1])))
    edge, rows = overture(); county = flat(edge); shapely.prepare(county); tanks = []
    for r in rows:
        t = dict(r['source_tags'] or []); name = (r['names'] or {}).get('primary') or ''; g = flat(r['geometry']); c = g.representative_point()
        if g.area < 100 or not county.contains(c) or 'Filter' in name or 'Pumping Plant' in name: continue
        if r['class'] == 'storage_tank' and 'water' not in json.dumps(t).lower(): continue
        x, z = c.x - CX, CY - c.y; d, i = near.query([x, z], k=15); near15 = collections.Counter(int(v) for v in B[i, 3])
        if B[i[0], 2] < 20: continue  # at sea level: not storage for the town above it
        works = any(B[j, 3] == 6 and q < 30 for q, j in zip(d, i)); home = [(n, s) for s, n in near15.items() if s in NAMES]
        if not home or (near15[0] > 7 and not works): continue  # a ranch's or a factory's own tank
        if any(p['k'] in ('plant', 'tank') and math.hypot(p['at'][0] - x, p['at'][2] - z) < 300 for p in places): continue  # part of a plant that has its own card
        tanks.append([g.area, x, z, B[i[0], 2], max(home)[1], name, r['class'], r['id']])
    tanks.sort(reverse=True); kept = []
    for t in tanks:  # tanks side by side share one dot
        same = next((k for k in kept if math.hypot(k[1] - t[1], k[2] - t[2]) < 80), None)
        if same: same[8] += same[6] == t[6] == 'storage_tank'; same[5] = same[5] or t[5]
        else: kept.append(t + [1])
    for area, x, z, y, s, name, cls, oid, n in kept:
        name = re.sub(r'\s*#\d+$', '', name).replace('EBMUD ', '').replace('Mullholland', 'Mulholland'); plain = name in ('', 'Water Tank')
        covered = cls == 'reservoir_covered'; wide = round(math.sqrt(area * 4 / math.pi) * 3.281 / 5) * 5
        size = f'About {area / 4046.9:.1f} acres' if covered else f'About {wide} feet across' if n == 1 else f'{n} side by side, the largest about {wide} feet across'
        label = ('Covered reservoir' if covered else 'Water tank' if n == 1 else f'{n} water tanks') if plain else name
        places.append({'id': 'w' + oid.replace('-', '')[-10:], 'k': 'store', 'n': label, 'm': f'{size}. In {NAMES[s]}’s area',
                       's': 'Water is stored on high ground so gravity keeps the pressure up in the pipes below.', 'src': 'https://www.openstreetmap.org/copyright', 'srcn': 'OpenStreetMap contributors',
                       'at': [round(x), round(y), round(z)], 'close': 1})
    for s, (name, m, text, src, srcn) in SUPPLIERS.items():
        b = B[B[:, 3] == s]; cell = collections.Counter(map(tuple, np.floor(b[:, :2] / 1500).astype(int))).most_common(1)[0][0]
        q = b[(np.floor(b[:, :2] / 1500).astype(int) == cell).all(1)]; x, z = np.median(q[:, 0]), np.median(q[:, 1])
        y = float(np.median(q[:, 2]))
        if s == 8: x, z = -15500, -4200; y = terrain(x, z)  # its busiest streets are in Richmond, under three town names: the open hills north of Briones read better
        places.append({'id': f'sup{s}', 'k': 'sup', 'n': name, 't': name if 'Water' in name or s in (8, 9) else name + ' water', 'm': m, 's': text, 'src': src, 'srcn': srcn, 'sup': s, 'at': [round(x), round(y), round(z)]})
    json.dump(places, open(FILE, 'w'), ensure_ascii=False, separators=(',', ':'))
    print(len(kept), 'tank sites', sum(k[8] for k in kept), 'tanks', collections.Counter(NAMES[k[4]] for k in kept))


if __name__ == '__main__': main()
