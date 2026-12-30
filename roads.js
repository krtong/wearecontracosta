// Pavement condition, street by street. systems.js calls open() when Roads is pressed; same shape as safety.js.
// Every section is coloured by the rating the Metropolitan Transportation Commission publishes for it (make_roads.py). Each city's dot is its
// average score for 2024. Street names are fetched after the lines, for taps.
const CLASS = [['Excellent', 0x1fb8ff], ['Very good', 0x2fe39b], ['Good', 0xb4e04c], ['Fair', 0xf7d13d], ['At risk', 0xff9a2e], ['Poor', 0xff4d3a], ['Failed', 0xc2188f]];
const FLOOR = [90, 80, 70, 60, 50, 25, 0]; // the lowest score of each class
const hex = c => '#' + c.toString(16).padStart(6, '0'), of = v => CLASS[FLOOR.findIndex(f => v >= f)], SRC = 'https://vitalsigns.mtc.ca.gov/indicators/street-pavement-condition', MTC = 'Metropolitan Transportation Commission';
const get = async f => { const r = await fetch(f); if (!r.ok) throw Error(f + ' returned ' + r.status); return r.json(); };
const MONTH = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

// the line nearest to a tap: rows = [{ l: [[x, z, ...], ...] }], within `reach` page pixels; heights come from the site's ground
export function nearestLine(cc, ground, rows, x, y, reach, most = 9000) {
  const { camera, THREE } = cc, p = camera.position, m = new THREE.Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse).elements, w = innerWidth, h = innerHeight; let best = null, bd = reach;
  const at = (a, b) => { const c = ground(a, b) + 2, k = m[3] * a + m[7] * c + m[11] * b + m[15]; return k <= 0 ? null : [((m[0] * a + m[4] * c + m[8] * b + m[12]) / k + 1) / 2 * w, (1 - (m[1] * a + m[5] * c + m[9] * b + m[13]) / k) / 2 * h]; };
  for (const r of rows) for (const l of r.l) { if (Math.hypot(l[0] - p.x, l[1] - p.z) > most) continue; let u = at(l[0], l[1]);
    for (let i = 2; i < l.length; i += 2) { const v = at(l[i], l[i + 1]); if (u && v) { const dx = v[0] - u[0], dy = v[1] - u[1], t = Math.max(0, Math.min(1, ((x - u[0]) * dx + (y - u[1]) * dy) / (dx * dx + dy * dy || 1))), d = Math.hypot(u[0] + dx * t - x, u[1] + dy * t - y); if (d < bd) { bd = d; best = r; } } u = v; } }
  return best;
}
export async function open(id, g) {
  const [{ years, cities }, { ground }] = await Promise.all([get('sys/roads.json'), import('./terrain.js'), g.lines('sys/roads.bin', { groups: CLASS.map(c => c[1]), base: 1, far: .75, width: [.8, .8, 1.1], metres: [3, 3, 7] })]);
  let rows = []; get('sys/road_names.json').then(({ words, towns, rows: R }) => { if (!g.dead()) rows = R.map(([n, a, b, c, d, t, l]) => ({ n: words[n], a: words[a], b: words[b], c, d, t: towns[t] || 'Unincorporated county', l })); }).catch(e => console.error(e));
  const last = years.length - 1, card = c => { const v = c.v[last], all = c.mi.reduce((s, m) => s + m, 0), bad = (c.mi[5] + c.mi[6]) / all * 100;
    return { id: 'c' + c.n, k: 'city', n: c.n, c: hex(of(v)[1]), g: String(v), r: 10, close: 0, m: `Average score ${v} of 100 in ${years[last]}: ${of(v)[0].toLowerCase()}`,
      s: `${Math.round(bad)}% of its rated streets are poor or failed. The average covers three years, for ${Math.round(c.lane).toLocaleString('en-US')} lane miles.`, series: [{ title: 'Average pavement score', pts: years.map((y, i) => [String(y), c.v[i]]), at: last }], src: SRC, srcn: MTC }; };
  const F = cities.filter(c => c.p).map(c => ({ f: card(c), at: [c.p[0], ground(c.p[0], c.p[1]) + 6, c.p[1]] })), street = { id: 'street', k: 'street', n: '' };
  return { kinds: { city: { label: 'City average', color: '#ffffff', dot: true }, street: { label: 'Street', color: '#ffffff' } }, select: () => {},
    labels: [...F.map(({ f, at }) => ({ at, t: ' ', f })), { at: [1e7, 0, 1e7], t: ' ', f: street }], // the street card has no place of its own
    pick: (x, y, coarse) => { const r = nearestLine(window.cc, ground, rows, x, y, coarse ? 16 : 9); if (!r) return null; const [label, c] = CLASS[r.c];
      return { id: 'street', card: { n: r.n, col: hex(c), m: `${label} pavement · ${r.t}`, s: `${r.a && r.b ? `From ${r.a} to ${r.b}. ` : ''}${r.d ? `Rated in ${MONTH[r.d % 100 - 1]} ${Math.floor(r.d / 100)}.` : ''}`, src: SRC, srcn: MTC } }; },
    key: CLASS.map(([l, c]) => [l, hex(c)]) };
}
