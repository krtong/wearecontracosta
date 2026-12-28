// Cost of living: the middle rent and home value of each area, by year. systems.js calls load() when it is picked.
// sys/cost.json keeps every figure in the dollars of its own year; sys/cpi.json turns them into dollars of its base year here.
// Each year shows the smallest areas that have published figures: cities in the older years, census tracts later. Nothing is filled in between.
const RAMP = ['#173b6c', '#1f56a0', '#2f74cf', '#4f95ea', '#82b6f5', '#b5d5fb', '#e6f1fe'], NONE = '#8d9299';
const KINDS = [{ id: 'rent', label: 'Rent', at: 0, steps: [500, 1000, 1500, 2000, 2500, 3000] }, { id: 'value', label: 'Home value', at: 1, steps: [150e3, 300e3, 500e3, 750e3, 1e6, 1.5e6] }];
const sig = (v, n = 3) => { const p = 10 ** Math.max(0, Math.floor(Math.log10(v)) + 1 - n); return Math.round(v / p) * p; }; // the figures are not known to the dollar
const usd = v => '$' + Math.round(v).toLocaleString('en-US'), short = v => v >= 1e6 ? '$' + +(v / 1e6).toFixed(1) + 'M' : v >= 1e4 ? '$' + Math.round(v / 1e3) + 'K' : usd(v);
const get = async f => { const r = await fetch('sys/' + f); if (!r.ok) throw Error('sys/' + f + ' returned ' + r.status); return r.json(); };
const inside = (rings, x, z) => { let c = false; for (const r of rings) for (let i = 0, j = r.length - 2; i < r.length; j = i, i += 2) if ((r[i + 1] > z) !== (r[j + 1] > z) && x < (r[j] - r[i]) * (z - r[i + 1]) / (r[j + 1] - r[i + 1]) + r[i]) c = !c; return c; };

export async function load() {
  const [D, C, P, ...T] = await Promise.all([get('cost.json'), get('cpi.json'), window.cc.loadJSON('bounds/places.json'), get('tracts_2010.json'), get('tracts_2020.json')]);
  const lines = { 2010: T[0].tracts, 2020: T[1].tracts }, name = Y => Y.label || String(Y.y);
  // a figure: { v: dollars of the base year, raw: dollars then, more: the survey only says "more than this" }
  const fig = (v, y) => { if (v == null) return null; const more = typeof v === 'string', raw = parseFloat(v); return { raw, more, v: sig(raw * C.cpi[C.base] / C.cpi[y]) }; };
  const say = f => (f.more ? 'more than ' : '') + usd(f.v), step = (k, v) => { const i = k.steps.findIndex(s => v < s); return i < 0 ? RAMP.length - 1 : i; };
  const limits = (p, at) => { let v = null; for (const k of p.v) if (k.y <= at) v = k; return v && v.r ? v.r.flat() : null; };
  const cityAt = (x, z) => { for (const p of P.places) { const r = limits(p, 2025); if (p.k === 'city' && r && inside(r, x, z)) return p.n; } return null; };
  const chart = (k, who, of, i) => ({ title: `${k.label}, ${who}, in ${C.base} dollars`, at: i, pts: D.years.map(Y => { const f = fig(of[Y.y]?.[k.at], Y.y); return [name(Y), f && f.v]; }) });
  const feats = [];
  const add = (k, Y, i, a, lp, n, where, f, o) => { const co = fig(D.county[Y.y][k.at], Y.y), per = k.id === 'rent' ? ' a month' : '', metro = D.metro[Y.y];
    feats.push({ k: k.id, i, a, lp, n, t: f ? short(f.v) + (f.more ? '+' : '') : ' ', c: f ? RAMP[step(k, f.v)] : NONE, o: f ? .62 : .2, hide: 1,
      m: f ? `${say(f)}${per} in ${C.base} dollars (${f.more ? 'more than ' : ''}${usd(f.raw)} then)` : 'No reliable figure',
      s: `${f ? k.id === 'rent' ? 'Half of renters paid more than this and half paid less, utilities included.' : `Half of ${Y.by === 'city' ? 'one-family houses lived in by their owners' : 'homes lived in by their owners, condos included,'} were worth more than this and half less, by the owners' own estimate.` : 'Too few homes were surveyed here to give a figure.'}${o.moe && f ? ` The survey could be off by ${usd(sig(o.moe * f.v / f.raw, 2))} either way.` : ''}${where} Whole county: ${say(co)}${per}.${metro ? ` Prices of everything together were ${Math.round(metro - 100)}% above the U.S. average across the San Francisco-Oakland area; that is not measured for smaller places.` : ''}`,
      series: o.series, src: o.src[0], srcn: o.src[1] }); };
  D.years.forEach((Y, i) => { for (const k of KINDS) {
    if (Y.by === 'city') for (const [n, by] of Object.entries(D.cities)) { const p = P.places.find(p => p.n === n), f = fig(by[Y.y]?.[k.at], Y.y), a = p && limits(p, Y.at); if (!f) continue;
      const o = { series: [chart(k, n, by, i)], src: D.src[Y.y] || D.src.city };
      if (a) add(k, Y, i, a, p.c, n, '', f, o); else if (p) { add(k, Y, i, null, null, n, p.inc && +p.inc.slice(0, 4) > Y.y ? ' It was not a city yet, so it is shown as a dot.' : ' Its city limits that year are not mapped, so it is shown as a dot.', f, o); const e = feats[feats.length - 1]; delete e.a; delete e.lp; e.p = p.c; e.r = 7; e.lab = 1; } }
    else for (const [id, g] of Object.entries(lines[Y.lines])) { const r = D.tracts[Y.y][id] || [], moe = r[k.at * 2 + 1], f0 = fig(r[k.at * 2], Y.y), f = f0 && moe > f0.raw / 2 ? null : f0, no = +id / 100, city = cityAt(...g.lp);
      add(k, Y, i, g.a, g.lp, `${city ? city + ', c' : 'C'}ensus tract ${no}`, '', f, { moe, series: [city && D.cities[city] ? chart(k, city, D.cities[city], i) : chart(k, 'whole county', D.county, i)], src: D.src[Y.y] }); } } });
  const [R, V] = KINDS, label = i => i === 0 ? `Under ${short(R.steps[0])} · ${short(V.steps[0])}` : i === R.steps.length ? `${short(R.steps[i - 1])} · ${short(V.steps[i - 1])} or more` : `${short(R.steps[i - 1])}-${short(R.steps[i]).slice(1)} · ${short(V.steps[i - 1])}-${short(V.steps[i]).slice(1)}`;
  const out = { label: 'Cost of living', kinds: KINDS.map((k, i) => ({ id: k.id, label: k.label, one: k.label, color: RAMP[3], draw: 'area', alt: 'cost', off: i })), feats, years: D.years.map(name),
    setYear(i) { const Y = D.years[i]; for (const f of feats) f.hide = f.i === i ? 0 : 1; out.rows = [[`${C.base} dollars, by ${Y.by === 'city' ? 'city' : 'census tract'}`, 'none'], ['Rent a month · home value', 'none'], ...RAMP.map((c, j) => [label(j), c]), ...(Y.by === 'tract' ? [['No reliable figure', NONE]] : [])]; } };
  return out; }
