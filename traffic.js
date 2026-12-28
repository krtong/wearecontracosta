// Traffic on the state highways by year, for the Systems tab (see BYYEAR in systems.js).
// sys/traffic.json: { years, roads: [{ n: road, a, b: where the stretch starts and ends, mi, l: [line], v: vehicles a day for each year from 1993 on }],
//   july: [{ n, p: [x, z], all: 1 = a 24-hour count, x: note, r: [[leg, Sunday 1931, Monday 1931, Sunday 1932, Monday 1932]] }] }
// A figure in v is one number, or [at the a end, at the b end] where Caltrans gives two that differ, or 0 where it gives none.
const CLASSES = [[10e3, '#fff3c4', 2.6], [25e3, '#ffd977', 3.2], [50e3, '#ffb347', 4], [100e3, '#f98436', 5], [150e3, '#e8502f', 6], [200e3, '#c4203a', 7], [Infinity, '#8f0f4a', 8]];
const cls = v => CLASSES.find(c => v < c[0]), num = v => v.toLocaleString('en-US'), mean = v => Array.isArray(v) ? (v[0] + v[1]) / 2 : v;
const CENSUS = 'https://dot.ca.gov/programs/traffic-operations/census', MAGAZINE = 'https://libraryarchives.metro.net/DPGTL/Californiahighways/chpw_1932_aug.pdf';

export async function load() {
  const r = await fetch('sys/traffic.json'); if (!r.ok) throw Error('sys/traffic.json returned ' + r.status);
  const { years, roads, july } = await r.json(), first = years.indexOf(1993), span = Array.from({ length: years.at(-1) - 1992 }, (_, i) => 1993 + i);
  const lines = roads.map(d => ({ k: 'road', n: d.n, l: d.l, src: CENSUS, srcn: 'Caltrans traffic counts', d, pts: span.map(y => [String(y), Math.round(mean(d.v[years.indexOf(y) - first] || 0)) || null]) }));
  const dots = july.map(d => ({ k: 'july', n: d.n, p: d.p, r: 7, src: MAGAZINE, srcn: 'California Highways and Public Works, August 1932', d }));
  const rows = CLASSES.map(([top, c], i) => [(i ? top === Infinity ? '200,000 or more' : num(CLASSES[i - 1][0]) + ' to ' + num(top) : 'Under ' + num(top)) + (i ? '' : ' a day'), c]);
  return {
    kinds: [{ id: 'road', label: 'State highways', one: 'Vehicles a day', color: '#f98436', draw: 'line' }, { id: 'july', label: 'July counts, 1931 and 1932', one: 'July count', color: '#ffd977', draw: 'dot' }],
    rows: [...rows, ['Other streets: no yearly counts', 'transparent']], feats: [...lines, ...dots], years: years.map(y => (y < 1993 ? 'July ' : '') + y),
    setYear(i) {
      const y = years[i];
      for (const f of lines) { const d = f.d, v = i >= first && d.v[i - first]; if (!v) { f.hide = 1; continue; }
        const m = mean(v), c = cls(m); f.hide = 0; f.col = c[1]; f.w = c[2]; f.m = `${Array.isArray(v) ? 'About ' : ''}${num(Math.round(m))} vehicles a day in ${y}`;
        f.s = `From ${d.a} to ${d.b}. This is Caltrans' yearly average for both directions together.` + (Array.isArray(v) ? ` Caltrans gives ${num(v[0])} at the first end and ${num(v[1])} at the other, and the map uses the middle.` : '');
        f.series = [{ title: 'Vehicles a day, 1993 to 2024', pts: f.pts, at: y - 1993 }]; }
      for (const f of dots) { const d = f.d, o = (y - 1931) * 2 + 1, has = y < 1993 && d.r.some(q => q[o]); if (!has) { f.hide = 1; continue; }
        const top = Math.max(...d.r.map(q => q[o + 1])); f.hide = 0; f.col = cls(top)[1]; f.m = `${num(top)} vehicles on a Monday in July ${y}`;
        f.s = d.r.map(q => `${q[0]}: ${num(q[o + 1])} on Monday, ${num(q[o])} on Sunday.`).join(' ') + ` Counted on one Sunday and one Monday, ${d.all ? 'for 24 hours' : 'from 6 a.m. to 10 p.m.'}, so it is not a yearly average.` + (d.x ? ' ' + d.x : ''); }
    } };
}
