#!/usr/bin/env python3
"""Build sys/schools.json: Contra Costa County's public schools and districts, year by year, from published files.

    python3 make_schools.py RAW_DIR [--find-addresses]

RAW_DIR holds these files as downloaded:
  enr*.txt        CDE Enrollment by School, 1981-82 to 2022-23   https://www.cde.ca.gov/ds/ad/fileshistenr8122.asp
  cdenroll*.txt   CDE Census Day Enrollment, 2023-24 on          https://www.cde.ca.gov/ds/ad/filesenrcensus.asp
  pubschls.txt    CDE Public Schools and Districts               https://www.cde.ca.gov/ds/si/ds/pubschls.asp
  sb_ca*.zip      Smarter Balanced results for county 07         https://caaspp-elpac.ets.org/caaspp/ResearchFileListSB
  dist.json       district outlines in EPSG:26910                https://gis.cccounty.us (Hosted/Contra_Costa_Elections_Division_School_District_Areas)
  places.json     made by --find-addresses: the county's address locator, asked for schools the directory gives no coordinates for
Nothing is estimated. A year without a count is null, and a school that cannot be placed is printed, left off the map and still counted in its district.
"""
import collections, csv, glob, io, json, math, os, re, sys, urllib.parse, urllib.request, zipfile

RAW = sys.argv[1]
HERE = os.path.dirname(os.path.abspath(__file__))
CX, CY = 589000, 4196500  # the map's middle, UTM zone 10
LOCATOR = 'https://gis.cccounty.us/arcgis/rest/services/Address_Locators/EPL_CompositeLocator/GeocodeServer/findAddressCandidates'
COUNTY, LIVERMORE = '07', '0161200'  # the Livermore district is counted in Alameda County but reaches into this one
NOT_A_SITE = ('0000000', '0000001')  # "District Office" and "Nonpublic, Nonsectarian Schools" rows


def rows(name, delimiter='\t'):
    with open(name, encoding='latin-1', newline='') as f:
        yield from csv.DictReader(f, delimiter=delimiter)


def utm(lat, lon):
    a, f, k = 6378137.0, 1 / 298.257222101, .9996
    e2 = f * (2 - f); ep = e2 / (1 - e2); p = math.radians(lat); d = math.radians(lon + 123)
    n = a / math.sqrt(1 - e2 * math.sin(p) ** 2); t = math.tan(p) ** 2; c = ep * math.cos(p) ** 2; A = d * math.cos(p)
    m = a * ((1 - e2 / 4 - 3 * e2 ** 2 / 64 - 5 * e2 ** 3 / 256) * p - (3 * e2 / 8 + 3 * e2 ** 2 / 32 + 45 * e2 ** 3 / 1024) * math.sin(2 * p)
             + (15 * e2 ** 2 / 256 + 45 * e2 ** 3 / 1024) * math.sin(4 * p) - 35 * e2 ** 3 / 3072 * math.sin(6 * p))
    x = 500000 + k * n * (A + (1 - t + c) * A ** 3 / 6 + (5 - 18 * t + t * t + 72 * c - 58 * ep) * A ** 5 / 120)
    y = k * (m + n * math.tan(p) * (A * A / 2 + (5 - t + 9 * c + 4 * c * c) * A ** 4 / 24 + (61 - 58 * t + t * t + 600 * c - 330 * ep) * A ** 6 / 720))
    return [round(x - CX), round(CY - y)]


# ---- students per school and per district. Schools are told apart by the last 7 digits of the code: a charter keeps those when it changes district
students = collections.defaultdict(collections.Counter)
totals = collections.defaultdict(collections.Counter)
under = collections.defaultdict(dict)  # school -> { year: district code }
latest = {}  # school -> (year, full code, name)


def count(cds, year, n, name):
    totals[cds[2:7]][year] += n
    if cds.startswith(COUNTY) and cds[7:] not in NOT_A_SITE:
        students[cds[7:]][year] += n
        if n:
            under[cds[7:]][year] = cds[2:7]
        if (year, bool(name)) >= (latest.get(cds[7:], (0,))[0], False):
            latest[cds[7:]] = (year, cds, name or latest.get(cds[7:], (0, '', ''))[2])


for name in sorted(glob.glob(RAW + '/enr*.txt')):
    for r in rows(name):
        cds = r['CDS_CODE']
        if not cds.startswith((COUNTY, LIVERMORE)) or r.get('ENR_TYPE', 'P') != 'P':  # P = the school a student mainly attends; C counts some twice
            continue
        y = r['ACADEMIC_YEAR']
        count(cds, 1900 + int(y[:2]) if len(y) == 4 else int(y[:4]), int(r['ENR_TOTAL'] or 0), r.get('SCHOOL') or r.get('SCHOOL_NAME'))
official = {}
for name in sorted(glob.glob(RAW + '/cdenroll*.txt')):
    for r in rows(name):
        cds = r['CountyCode'] + r['DistrictCode'] + r['SchoolCode']
        if r['ReportingCategory'] != 'TA' or not cds.startswith((COUNTY, LIVERMORE)):
            continue
        if r['AggregateLevel'] == 'D' and r['Charter'].upper() == 'ALL':
            official[r['DistrictCode'], int(r['AcademicYear'][:4])] = int(r['TOTAL_ENR'])
        if r['AggregateLevel'] == 'S' and r['TOTAL_ENR'] != '*':
            count(cds, int(r['AcademicYear'][:4]), int(r['TOTAL_ENR']), r['SchoolName'])
for (d, y), n in official.items():
    if totals[d][y] != n:
        print('district total differs from the published one:', d, y, totals[d][y], n)
YEARS = list(range(min(min(c) for c in students.values()), max(max(c) for c in students.values()) + 1))

# ---- the directory: names, kinds and places
known = lambda v: v and v != 'No Data'
directory = {}
for r in rows(RAW + '/pubschls.txt'):
    if r['CDSCode'].startswith(COUNTY) and r['CDSCode'][7:] not in NOT_A_SITE:
        s = r['CDSCode'][7:]
        if s not in directory or r['CDSCode'] == latest.get(s, (0, ''))[1]:  # the entry under the code it was last counted with
            directory[s] = r
same = {}  # street address -> coordinates of another school at that address
for r in directory.values():
    if known(r['Latitude']):
        same[re.sub(r'\W', '', r['StreetAbr'] + r['City']).lower()] = [float(r['Latitude']), float(r['Longitude'])]
shown = [s for s in students if max(students[s].values()) > 0]
if '--find-addresses' in sys.argv:
    found = {}
    for s in shown:
        r = directory.get(s)
        if not r or known(r['Latitude']) or not known(r['StreetAbr']):
            continue
        q = dict(SingleLine=f"{r['StreetAbr']}, {r['City']}, CA {r['Zip'][:5]}", outFields='*', outSR=4326, maxLocations=3, f='json')
        got = json.load(urllib.request.urlopen(LOCATOR + '?' + urllib.parse.urlencode(q), timeout=60)).get('candidates', [])
        found[s] = [r['School'], q['SingleLine']] + [[c['score'], c['address'], c['location']['y'], c['location']['x'], c['attributes'].get('Addr_type')] for c in got]
        print(s, found[s])
    json.dump(found, open(RAW + '/places.json', 'w'), indent=1)
places = json.load(open(RAW + '/places.json')) if os.path.exists(RAW + '/places.json') else {}


def place(s):
    r = directory.get(s)
    if r and known(r['Latitude']):
        return utm(float(r['Latitude']), float(r['Longitude']))
    for score, address, lat, lon, *_ in places.get(s, [])[2:]:
        want, have = (re.match(r'\s*(?:\d{9}, )?(\d+)', a) for a in (places[s][1], address))  # a parcel's address starts with its 9-digit number
        if score >= 90 and want and have and want[1] == have[1]:
            return utm(lat, lon)
    at = r and same.get(re.sub(r'\W', '', r['StreetAbr'] + r['City']).lower())
    return utm(*at) if at else None


def kind(r):
    t = r['SOCType'] if r else ''
    return 'elem' if t.startswith('Elem') else 'mid' if t.startswith('Interm') else 'high' if t.startswith('High') else 'other'


# ---- test results: all students, all grades together, the share at or above the state standard
tests = collections.defaultdict(dict)
test_years = []
for name in sorted(glob.glob(RAW + '/sb_ca*.zip')):
    z = zipfile.ZipFile(name)
    text = io.TextIOWrapper(z.open(next(n for n in z.namelist() if '_all_' in n)), 'latin-1', newline='')
    head = text.readline(); mark = '^' if '^' in head else ','
    keys = next(csv.reader([head], delimiter=mark))
    pick = lambda *names: next(keys.index(n) for n in names if n in keys)
    group, grade, test, school = pick('Subgroup ID', 'Student Group ID'), pick('Grade'), pick('Test Id', 'Test ID'), pick('School Code')
    passed = pick('Percentage Standard Met and Above', 'Percentage Proficient and Above')
    enrolled, tested = pick('CAASPP Reported Enrollment', 'Students Enrolled', 'Total Students Enrolled'), pick('Students Tested', 'Total Students Tested')
    year = int(re.search(r'ca(\d{4})', os.path.basename(name))[1]) - 1  # spring 2015 belongs to 2014-15
    test_years.append(year)
    for r in csv.reader(text, delimiter=mark):
        if int(r[group]) == 1 and int(r[grade]) == 13 and int(r[test]) in (1, 2) and r[school].zfill(7) in students:
            try:
                share = round(float(r[passed]))
            except ValueError:
                continue  # hidden by the state: too few students
            t = tests[r[school].zfill(7)].setdefault(year, [None, None, None])
            t[int(r[test]) - 1] = share
            part = round(100 * float(r[tested]) / float(r[enrolled])) if float(r[enrolled] or 0) else None
            if part is not None:
                t[2] = min(part, 100 if t[2] is None else t[2])

# ---- districts
CODES = {'Walnut Creek School': '61812', 'Orinda Union School': '61770', 'Oakley Union Elementary School': '61762', 'Moraga School': '61747', 'Lafayette School': '61713', 'Knightsen Elementary School': '61705',
         'Canyon Elementary School': '61671', 'Byron Union School': '61663', 'Brentwood Union School': '61655', 'West Contra Costa Unified School': '61796', 'San Ramon Valley Unified School': '61804',
         'Pittsburg Unified School': '61788', 'Mt. Diablo Unified School': '61754', 'Martinez Unified School': '61739', 'Livermore Valley Joint Unified School': '61200', 'Liberty Union High School': '61721',
         'John Swett Unified School': '61697', 'Antioch Unified School': '61648', 'Acalanes Union High School': '61630'}


def inside(x, z, ring):
    hit = False
    for (ax, az), (bx, bz) in zip(ring, ring[1:] + ring[:1]):
        if (az > z) != (bz > z) and x < (bx - ax) * (z - az) / (bz - az) + ax:
            hit = not hit
    return hit


def middle(rings):
    """The point furthest from the outline: where a name fits best."""
    ring = max(rings, key=len); xs, zs = zip(*ring); best = (-1, None)
    for i in range(1, 40):
        for j in range(1, 40):
            x, z = min(xs) + (max(xs) - min(xs)) * i / 40, min(zs) + (max(zs) - min(zs)) * j / 40
            if abs(x) > 40000 or abs(z) > 21500 or not inside(x, z, ring):
                continue
            d = min(math.hypot(x - ax - (bx - ax) * u, z - az - (bz - az) * u) for (ax, az), (bx, bz) in zip(ring, ring[1:])
                    for u in [max(0, min(1, ((x - ax) * (bx - ax) + (z - az) * (bz - az)) / ((bx - ax) ** 2 + (bz - az) ** 2 or 1)))])
            best = max(best, (d, [round(x), round(z)]))
    return best[1]


districts, number = [], {}
for f in json.load(open(RAW + '/dist.json'))['features']:
    full = f['attributes']['district_name'].replace(' District', ''); code = CODES[full]
    rings = [[[round(x - CX), round(CY - y)] for x, y in ring] for ring in f['geometry']['rings']]
    number[code] = len(districts)
    districts.append({'n': re.sub(r' School$', '', full), 'a': [[v for p in r for v in p] for r in rings], 'lp': middle(rings), 'e': [totals[code].get(y) for y in YEARS]})
    if 'High' in full:
        districts[-1]['high'] = 1

# ---- schools
schools, lost = [], []
taken = collections.Counter()
for s in sorted(shown):
    r, p = directory.get(s), place(s)
    if p and not any(inside(*p, list(zip(a[::2], a[1::2]))) for d in districts for a in d['a']):
        p = None  # its office is outside the county
    year, cds, name = latest[s]
    e = [students[s].get(y) or None for y in YEARS]
    if not p:
        lost.append((name or (r and r['School']), r and r['StreetAbr'], r and r['City'], max(students[s].values()), YEARS[next(i for i, v in enumerate(e) if v)], year)); continue
    taken[tuple(p)] += 1; p = [p[0] + 40 * (taken[tuple(p)] - 1), p[1]]  # schools sharing one address stand side by side, 40 m apart
    who = []  # [first year, district number, or the name of who oversees it instead], one entry per change
    for y, d in sorted(under[s].items()):
        d = number.get(d, 'County Office of Education' if d == '10074' else 'State Board of Education')
        if not who or who[-1][1] != d:
            who.append([y, d])
    o = {'n': r['School'] if r else name, 'k': kind(r), 'd': who, 'p': p, 'e': e}
    if tests.get(s):
        o['t'] = {str(y): t for y, t in sorted(tests[s].items())}
    if e[-1] is None:
        o['gone'] = 1
    schools.append(o)
out = {'years': YEARS, 'testYears': sorted(test_years), 'districts': districts, 'schools': schools}
json.dump(out, open(os.path.join(HERE, 'sys/schools.json'), 'w'), separators=(',', ':'), ensure_ascii=False)
print(len(schools), 'schools on the map,', sum('gone' in s for s in schools), 'of them no longer counted;', YEARS[0], 'to', YEARS[-1])
print(len(lost), 'not placed:'); [print('  ', l) for l in lost]
