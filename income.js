// Median income by area and census, from sys/income.json (made by make_income.py). Every figure is a published one, drawn at the level it was
// published for: cities up to 1980, census tracts from 1990. A place that was not a city yet is a dot, and an area with no figure is grey.
// { base: year of the dollars shown, town: { lines: { tract: the city it is in } }, periods: [{ label, who: 'household'|'family', earned: year of the
//   published dollars, x: factor to base dollars, src, srcn, lines: which sys/tracts_<lines>.json, tracts: { tract: figure }, cities: { city: figure },
//   shapes: { city: { y: year of the limits, a: [ring, ...] } or { p: [x, z] } } }] }      figure = [dollars, margin of error or null, 1 = "or more"]
const BINS = [[50, '#0f4a96', 'Under $50,000'], [75, '#1b64be', '$50,000–$75,000'], [100, '#257de0', '$75,000–$100,000'], [150, '#519ced', '$100,000–$150,000'], [200, '#84b9f3', '$150,000–$200,000'], [Infinity, '#cce3fd', '$200,000 or more']], NONE = '#8b9096';
const colour = v => BINS.find(b => v < b[0] * 1000)[1], usd = v => '$' + v.toLocaleString('en-US'), round = v => Math.round(v / 100) * 100;
const get = async f => { const r = await fetch(f); if (!r.ok) throw Error(f + ' returned ' + r.status); return r.json(); };

export async function load() {
  const { base, town, periods } = await get('sys/income.json'), LINES = [...new Set(periods.map(p => p.lines).filter(Boolean))];
  const tracts = await Promise.all(LINES.map(l => get(`sys/tracts_${l}.json`)));
  const kinds = [['tract', 'Census tract', 'area'], ['city', 'City', 'area'], ['place', 'Community', 'dot']].map(([id, one, draw]) => ({ id, label: one, one, color: NONE, draw }));
  const feats = LINES.flatMap((l, i) => Object.entries(tracts[i].tracts).map(([t, { a }]) => { const city = town[l][t], no = +t.slice(0, 4) + (t.slice(4) === '00' ? '' : '.' + t.slice(4)); return { k: 'tract', set: l, tract: t, city, n: `Tract ${no}${city ? ', ' + city : ''}`, a }; }));
  for (const p of periods) for (const [city, s] of Object.entries(p.shapes || {})) feats.push({ set: p.label, city, n: city, ...(s.p ? { k: 'place', p: s.p, r: 9 } : { k: 'city', a: s.a, drawn: s.y }) });
  const real = (p, v) => round(v[0] * p.x), figure = (f, p) => f.k === 'tract' ? p.tracts[f.tract] : p.cities[f.city];
  // by year, for the periods that measure the same thing: the tract while its outline stays the same, and the city it is in.
  // An "or more" figure is a cap, not a median, so it is left blank: two caps adjusted for inflation would look like a rise or fall that was never measured
  const chart = (now, name, P, val) => { const pts = P.map(p => [p.label, val(p) && !val(p)[2] ? real(p, val(p)) : null]), capped = P.some(p => val(p)?.[2]); return pts.filter(q => q[1] != null).length > 1 ? [{ title: `${name}: median ${now.who} income, ${base} dollars${capped ? ' (blank: no figure, or only an “or more” one)' : ''}`, pts, at: P.indexOf(now) }] : []; };
  const out = { kinds, feats, years: periods.map(p => p.label), setYear(i) { const p = periods[i]; out.kinds = []; // nothing to turn off: one level at a time
      const shown = feats.filter(f => { f.hide = f.set === (p.lines || p.label) ? 0 : 1; return !f.hide; }), same = periods.filter(q => q.who === p.who);
      out.rows = [[`Median ${p.who} income, ${base} dollars`, 'transparent'], ...BINS.slice().reverse().map(b => [b[2], b[1]]), ...(shown.some(f => !figure(f, p)) ? [['No figure published', NONE]] : [])];
      for (const f of shown) { const v = figure(f, p); f.src = p.src; f.srcn = p.srcn; f.series = [...(f.k === 'tract' ? chart(p, 'This tract', same.filter(q => q.lines === p.lines), q => q.tracts[f.tract]) : []), ...(f.city ? chart(p, f.city, same, q => q.cities[f.city]) : [])];
        if (!v) { Object.assign(f, { col: NONE, o: .3, m: '', s: `No ${p.who} income was published here for ${p.label}.` }); continue; }
        const more = v[2] ? ' or more' : '', where = f.k === 'place' ? ' It was not a city yet, so its limits are not drawn.' : f.drawn && Math.abs(f.drawn - p.label) > 1 ? ` Drawn with its ${f.drawn} limits.` : '';
        Object.assign(f, { col: colour(real(p, v)), o: .74, m: `${usd(real(p, v))}${more} a year in ${base} dollars`,
          s: `Half of ${p.who === 'family' ? 'families' : 'households'} here had more than this and half had less. Published as ${usd(v[0])}${more} in ${p.earned} dollars${v[1] ? `, give or take ${usd(v[1])}` : ''}.${where}` }); } } };
  return out;
}
