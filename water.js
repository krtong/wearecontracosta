// Drinking water, flat on the map photo. systems.js calls open() when Water is pressed; same shape as safety.js: { labels, pick, select, key, kind }.
// Pipes, canals and street mains with the water moving, and every building coloured by who supplies it. Places are in sys/water3d.json;
// its tanks ('store', a dot in the water works' red) and supplier cards ('sup') come from make_water_places.py.
const SUPPLY = [0x8b9096, 0xffa62e, 0xff5fa8, 0xa35bff, 0xff7a2e, 0xa0764f, 0xff3d3d, 0x1e8fe0, 0x3f7dff, 0xb7e35f, 0x00c9a7, 0xffe23e, 0x2fd5ff, 0xd9b8ff]; // in the order of the supplier numbers in code/homes2.py
const NAMES = [['Water works', 6], ['EBMUD', 8], ['CCWD', 9], ['Antioch', 3], ['Pittsburg', 11], ['Martinez', 10], ['Brentwood', 2], ['Oakley', 1], ['Dublin San Ramon', 13], ['Bay Point', 12], ['Discovery Bay', 4], ['Small systems', 5], ['No public system', 0]];
// the moving lines and their group numbers in the files
const RIVER = 0x2f6bff, CANAL = 0x19d8ff, AQUA = 0xffffff, MAINS = 0x5dffa0;
const LINES = [['Aqueduct', AQUA, 2], ['Canal', CANAL, 1], ['River pipe', RIVER, 0], ['Street mains, where published', MAINS, 3]];
const hex = c => '#' + c.toString(16).padStart(6, '0');
export async function open(id, g) {
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches, pulse = still ? null : { speed: 1.4, every: 5, tail: 1.1, gain: 1.7 };
  const W = { spots: 1, groups: [RIVER, CANAL, AQUA, MAINS], pulse, width: [.8, .9, 1.2, 1.5, 2, 2.8, 3.4], metres: [.5, .6, .8, .8, 1.4, 2, 2.4] };
  const [places, ...L] = await Promise.all([fetch('sys/water3d.json').then(r => { if (!r.ok) throw Error('sys/water3d.json returned ' + r.status); return r.json(); }),
    g.lines('sys/water_mains.bin', { ...W, base: .95 }),
    g.lines('sys/water_sanramon.bin', { ...W, base: .95 }), // from make_water_mains.py
    g.lines('sys/water_pipes.bin', { ...W, base: .95 }),
    g.lines('sys/water_both.bin', { ...W, pulse: pulse && { ...pulse, both: true }, base: .95 }),
    g.city('sys/city', { value: r => SUPPLY[r.water] })]);
  for (const f of places) f.at[1] += 4 - window.ccDrop(f.at[0], f.at[2]);
  const kinds = { plant: 'Treatment plant', res: 'Reservoir', pump: 'Pumping station', tank: 'Water tanks', edge: 'In and out of the county', store: 'Water storage', sup: 'Water supplier' };
  for (const k in kinds) kinds[k] = { label: kinds[k], color: k === 'edge' ? hex(AQUA) : k === 'store' ? hex(SUPPLY[6]) : hex(RIVER), dot: k === 'store' };
  for (const f of places) if (f.sup) f.c = hex(SUPPLY[f.sup]); else if (f.k === 'store') f.r = 3;
  return { kinds, labels: places.map(f => ({ at: f.at, t: f.t || f.n, f })), pick: () => null, select: () => {}, key: [...LINES.map(([l, c, k]) => { const at = L.slice(0, 4).flatMap(x => x.spots(k)); return [l, hex(c), s => s.sees(at)]; }), ...NAMES.map(([l, i]) => [l, hex(SUPPLY[i]), s => s.tints.has(SUPPLY[i]) || i === 6 && s.near('store')])] };
}
