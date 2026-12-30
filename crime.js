// Reported crime by city and year, for the Systems tab (see BYYEAR in systems.js). sys/crime.json is made by make_crime.py:
// { years, cities: [{ n, a: [ring, ...], lp, pop: [people on January 1 or null], v, hom, rob, ass, rape: violent crimes, p, bur, car, lar: property crimes, each a count per year or null }] }
const KIND = {
  v: { label: 'Violent crime', unit: 'violent crimes', bins: [[1, '#ffe9b8'], [2, '#ffc46b'], [4, '#ff9440'], [8, '#ee5a34'], [16, '#c0263f'], [Infinity, '#7a0f45']], parts: [['hom', 'homicide', 'homicides'], ['rape', 'rape', 'rapes'], ['rob', 'robbery', 'robberies'], ['ass', 'aggravated assault', 'aggravated assaults']] },
  p: { label: 'Property crime', unit: 'property crimes', bins: [[10, '#e4f0ff'], [20, '#a9d0fb'], [30, '#64a8f0'], [45, '#3a7bd8'], [60, '#3b4fb8'], [Infinity, '#3a2380']], parts: [['bur', 'burglary', 'burglaries'], ['car', 'vehicle theft', 'vehicle thefts'], ['lar', 'other theft', 'other thefts']] } };
const NONE = '#8b9096', SRC = 'https://openjustice.doj.ca.gov/data', POP = 'https://dof.ca.gov/forecasting/demographics/estimates/', num = v => v.toLocaleString('en-US');
export async function load() {
  const r = await fetch('sys/crime.json'); if (!r.ok) throw Error('sys/crime.json returned ' + r.status); const { years, cities } = await r.json();
  const rate = (c, k, i) => c[k][i] == null || !c.pop[i] ? null : c[k][i] / c.pop[i] * 1000, one = v => v < 10 ? v.toFixed(1) : String(Math.round(v));
  const kinds = Object.entries(KIND).map(([id, k]) => ({ id, label: k.label, one: k.label, color: k.bins[3][1], draw: 'area', alt: 'crime', off: id === 'v' ? 0 : 1 }));
  const feats = Object.keys(KIND).flatMap(k => cities.map(c => ({ k, n: c.n, a: c.a, lp: c.lp, d: c, src: SRC, srcn: 'California Department of Justice', links: [['Population', POP]] })));
  const rows = Object.entries(KIND).flatMap(([id, k]) => { const on = s => s.on(id); return [['Per 1,000 people', 'transparent', on], ...k.bins.map(([top, c], i) => [i === 0 ? `Under ${top}` : top === Infinity ? `${k.bins[i - 1][0]} or more` : `${k.bins[i - 1][0]} to ${top}`, c, on])]; });
  const out = { kinds, feats, rows, shares: [], years: years.map(String), setYear(i) {
    for (const f of feats) { const c = f.d, K = KIND[f.k], v = rate(c, f.k, i); f.series = [{ title: `${K.label} per 1,000 people`, pts: years.map((y, j) => { const q = rate(c, f.k, j); return [String(y), q == null ? null : Math.round(q * 10) / 10]; }), at: i }];
      if (v == null) { Object.assign(f, { col: NONE, o: .3, m: `No figure for ${years[i]}`, s: 'It was not a city with its own count yet.' }); continue; }
      const bits = K.parts.map(([id, a, b]) => `${num(c[id][i])} ${c[id][i] === 1 ? a : b}`);
      Object.assign(f, { col: K.bins.find(b => v < b[0])[1], o: .72, m: `${one(v)} per 1,000 people in ${years[i]}`, s: `${num(c[f.k][i])} ${K.unit} reported: ${bits.slice(0, -1).join(', ')} and ${bits.at(-1)}.${f.n[0] === 'U' ? ' The Sheriff and Kensington police together.' : ''}${f.k === 'v' && years[i] >= 2014 ? ' The state widened its definition of rape in 2014.' : ''}` }); } } };
  return out;
}
